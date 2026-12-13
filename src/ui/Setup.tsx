// Helper page. A teacher or invigilator picks the paper and the language, then presses Start once.
// After that the student needs no keys: the app talks them through everything.
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { SAMPLE_EXAMS } from '../exam/sample';
import { parseExam, type Exam } from '../exam/types';
import { LANGS, langInfo, t, type Lang } from '../lib/i18n';
import { modelsFor } from '../voice/types';
import { KOKORO_VOICES, getStt, hasWebGpu, live, recorder, speaker, sttModelFor, type Settings } from '../voice/instance';
import { preload } from '../voice/loader';
import { TTS_ENGINES } from '../voice/engines';
import { piperHint } from '../voice/piper-voices';
import { checkSarvamKey, SARVAM_SPEAKERS, type KeyCheck, type SarvamSpeaker } from '../voice/sarvam';
import type { Progress } from '../voice/engine';
import { LoadCard } from './LoadCard';
import { MicPanel } from './MicPanel';
import { enterExamLock } from './fullscreen';

interface Props {
  settings: Settings;
  onSettings: (s: Settings) => void;
  onStart: (exam: Exam, student: { name: string; candidate: string }) => void;
  announce: (msg: string, speak?: boolean) => Promise<void>;
  /** A saved exam exists. Then Enter resumes it, so Start does not take the focus. */
  hasSaved?: boolean;
}

const pct = (p: Progress | null) => (p && p.total ? Math.min(100, Math.round((p.loaded / p.total) * 100)) : 0);
const mb = (n: number) => `${(n / 1e6).toFixed(0)} MB`;

/** One switch row: label on the left, switch on the right, one short hint below. */
function Toggle({ label, hint, checked, disabled, onChange }: { label: string; hint?: ReactNode; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className={`toggle${disabled ? ' off' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        aria-describedby={hint ? `${id}-h` : undefined}
        onChange={(e) => onChange(e.target.checked)}
      />
      {hint && (
        <p className="hint" id={`${id}-h`}>
          {hint}
        </p>
      )}
    </div>
  );
}

/** A slider with its label and value on one line. */
function Slider(p: { label: string; value: number; show: string; spoken: string; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className="field slider" style={{ '--p': `${((p.value - p.min) / (p.max - p.min)) * 100}%` } as CSSProperties}>
      <div className="field-head">
        <label htmlFor={id}>{p.label}</label>
        <output htmlFor={id}>{p.show}</output>
      </div>
      <input id={id} type="range" min={p.min} max={p.max} step={p.step} value={p.value} aria-valuetext={p.spoken} onChange={(e) => p.onChange(Number(e.target.value))} />
    </div>
  );
}

export function Setup({ settings, onSettings, onStart, announce, hasSaved }: Props) {
  const [name, setName] = useState('');
  const [candidate, setCandidate] = useState('');
  const [missing, setMissing] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const rollRef = useRef<HTMLInputElement>(null);
  const [exam, setExam] = useState<Exam>(SAMPLE_EXAMS.find((e) => e.id === 'quick-demo') ?? SAMPLE_EXAMS[0]);
  const [examError, setExamError] = useState('');
  const [prog, setProg] = useState<Progress | null>(null);
  const [voiceProg, setVoiceProg] = useState<Progress | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [error, setError] = useState('');
  const gpu = hasWebGpu();
  const [keyState, setKeyState] = useState<KeyCheck | 'checking' | null>(null);
  const sarvam = settings.provider === 'sarvam';
  // Check the Sarvam key a moment after it is pasted or typed. A working key opens the voice choices.
  useEffect(() => {
    if (!sarvam || !settings.sarvamKey) return;
    const ac = new AbortController();
    const t = setTimeout(() => {
      setKeyState('checking');
      checkSarvamKey(settings.sarvamKey, ac.signal).then(setKeyState, () => undefined);
    }, 500);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [sarvam, settings.sarvamKey]);
  const keyOk = sarvam && !!settings.sarvamKey && keyState === 'ok';
  // Start downloading the models for this language now, while the helper reads the page.
  useEffect(() => {
    const t = setTimeout(() => {
      getStt().onProgress = setProg;
      speaker.onProgress = setVoiceProg;
      setVoiceProg(null);
      preload(settings);
    }, 400);
    return () => clearTimeout(t);
  }, [settings.lang, settings.preferGpu, settings.ttsEngine, settings.indicVoice, settings.sttModels, settings.provider]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onSettings({ ...settings, [k]: v });

  const pickExam = (e: Exam) => {
    setExam(e);
    // The paper's language is the first guess. The helper can change it below.
    if (e.lang && e.lang !== settings.lang) set('lang', e.lang);
  };

  async function start(ev?: FormEvent) {
    ev?.preventDefault();
    // Name and roll number are needed before the exam. The app reads them out to the student; it does not ask.
    if (!name.trim() || !candidate.trim()) {
      setMissing(true);
      (name.trim() ? rollRef : nameRef).current?.focus();
      void announce(`Type the candidate's ${name.trim() ? 'roll number' : 'name'} first.`, true);
      return;
    }
    // Full screen needs this click, so ask now, before any wait.
    void enterExamLock();
    setState('loading');
    setError('');
    live.settings = settings;
    speaker.lang = settings.lang;
    try {
      // Do not wait for anything. Ask for the microphone now (inside the click), and go to the conversation at once.
      // A Bluetooth headset can take seconds to open. That happens while the welcome plays.
      // If the microphone fails, the conversation screen says so.
      recorder.init().catch(() => undefined);
      onStart(exam, { name: name.trim(), candidate: candidate.trim() });
    } catch (e) {
      setState('error');
      const msg = (e as Error).message || String(e);
      setError(msg);
      void announce(`Error. ${msg}`, true);
    }
  }

  async function onFile(f: File | undefined) {
    setExamError('');
    if (!f) return;
    if (f.size > 1_000_000) return setExamError('The file is too large. The maximum is 1 MB.');
    try {
      pickExam(parseExam(JSON.parse(await f.text())));
    } catch (e) {
      setExamError((e as Error).message);
    }
  }

  const model = sttModelFor(settings, settings.lang);
  const models = modelsFor(settings.lang);
  const info = models.find((m) => m.id === model);
  const langName = langInfo(settings.lang).name;
  const keyText: Record<KeyCheck | 'checking', string> = {
    checking: 'Checking the key…',
    ok: 'The key works.',
    bad: 'Sarvam did not accept this key. Check it and paste it again.',
    credits: 'This key has no credits left. Add credits in the Sarvam dashboard.',
    offline: 'Could not reach Sarvam. Check the internet connection.',
  };

  return (
    <main className="setup" aria-labelledby="setup-title">
      <header className="hero">
        <div className="brand">
          <span className="logo" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          <h1 id="setup-title">Scribeless</h1>
          <span className="team">
            <span className="team-k">Team Name</span>
            <span aria-hidden="true"> : </span>
            <span className="sr-only">: </span>
            <span className="team-v">lion-chan</span>
          </span>
        </div>
        <p className="lead">
          An exam scribe you talk to. The app reads each question aloud. The student answers by speaking in English, Hindi, Kannada, Tamil or
          Telugu. The app writes the exact words, reads them back, and turns spoken maths into LaTeX by fixed rules. No keyboard needed.
        </p>
      </header>

      <form className="setup-flow" onSubmit={start} noValidate>
        <section aria-labelledby="ex" className="card">
          <h2 id="ex">
            <span className="num" aria-hidden="true">1</span>
            <span className="sr-only">1. </span>Exam and candidate
          </h2>
          <div className="row">
            <label className="field">
              <span className="flabel">Paper</span>
              <select value={SAMPLE_EXAMS.includes(exam) ? exam.id : ''} onChange={(e) => pickExam(SAMPLE_EXAMS.find((x) => x.id === e.target.value) ?? exam)}>
                {!SAMPLE_EXAMS.includes(exam) && <option value="">{exam.title} (from file)</option>}
                {SAMPLE_EXAMS.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title} · {e.questions.length} questions
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="flabel">Student's language</span>
              <select value={settings.lang} onChange={(e) => set('lang', e.target.value as Lang)}>
                {LANGS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.native === l.name ? l.name : `${l.native} (${l.name})`}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="row">
            <label className="field">
              <span className="flabel">Candidate name</span>
              <input
                ref={nameRef}
                value={name}
                maxLength={80}
                required
                autoFocus={!hasSaved}
                aria-invalid={missing && !name.trim()}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
              />
              {missing && !name.trim() && <span className="error">Type the candidate's name.</span>}
            </label>
            <label className="field">
              <span className="flabel">Roll number</span>
              <input
                ref={rollRef}
                value={candidate}
                maxLength={40}
                required
                aria-invalid={missing && !candidate.trim()}
                onChange={(e) => setCandidate(e.target.value)}
                autoComplete="off"
              />
              {missing && !candidate.trim() && <span className="error">Type the roll number.</span>}
            </label>
          </div>
          <details className="info more">
            <summary>Load a teacher's exam file instead</summary>
            <label className="field file">
              <span className="flabel">Exam file (JSON)</span>
              <input type="file" accept="application/json,.json" onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
            <p className="hint">
              Question types: written (with spoken maths), multiple choice, true/false. See the <a href={`${import.meta.env.BASE_URL}sample-exam.json`}>example file</a>.
            </p>
          </details>
          {examError && (
            <p role="alert" className="error">
              {examError}
            </p>
          )}
        </section>

        <section aria-labelledby="prov" className="card">
          <h2 id="prov">
            <span className="num" aria-hidden="true">2</span>
            <span className="sr-only">2. </span>Speech provider
          </h2>
          <div className="choice" role="radiogroup" aria-labelledby="prov">
            <label className={`choice-opt${!sarvam ? ' on' : ''}`}>
              <input type="radio" name="provider" checked={!sarvam} onChange={() => set('provider', 'scribeless')} />
              <span className="choice-t">Scribeless</span>
              <span className="choice-d">On this device. Free. Audio stays here.</span>
            </label>
            <label className={`choice-opt${sarvam ? ' on' : ''}`}>
              <input type="radio" name="provider" checked={sarvam} onChange={() => set('provider', 'sarvam')} />
              <span className="choice-t">Sarvam</span>
              <span className="choice-d">Sarvam AI cloud. Needs an API key. Audio goes to Sarvam.</span>
            </label>
          </div>

          {sarvam && (
            <>
              <label className="field">
                <span className="flabel">Sarvam API key</span>
                <input
                  type="password"
                  value={settings.sarvamKey}
                  autoComplete="off"
                  autoFocus={!settings.sarvamKey}
                  onChange={(e) => set('sarvamKey', e.target.value.trim())}
                  aria-describedby="key-h"
                  aria-invalid={keyState === 'bad'}
                />
              </label>
              <p className={`hint${keyState && keyState !== 'ok' && keyState !== 'checking' ? ' error' : ''}`} id="key-h" aria-live="polite">
                {settings.sarvamKey && keyState ? keyText[keyState] : 'Paste the key. It stays only in this browser.'}
              </p>
              {keyOk && (
                <>
                  <div className="row">
                    <label className="field">
                      <span className="flabel">Sarvam voice</span>
                      <select value={settings.sarvamSpeaker} onChange={(e) => set('sarvamSpeaker', e.target.value as SarvamSpeaker)}>
                        {SARVAM_SPEAKERS.map((v) => (
                          <option key={v} value={v}>
                            {v[0].toUpperCase() + v.slice(1)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="field">
                      <span className="flabel" aria-hidden="true">
                        &nbsp;
                      </span>
                      <button type="button" onClick={() => void speaker.say(t(settings.lang, 'welcome'))}>
                        Play a sample
                      </button>
                    </div>
                  </div>
                  <p className="hint">Sarvam listens and speaks in the student's language. If Sarvam fails, the app uses its own models.</p>
                </>
              )}
            </>
          )}

          {!sarvam && (
            <details className="info more">
              <summary>Change the models and voices</summary>
              <label className="field">
                <span className="flabel">Listening model for {langName}</span>
                <select value={model} onChange={(e) => set('sttModels', { ...settings.sttModels, [settings.lang]: e.target.value })} aria-describedby="stt-h">
                  {models.map((m) => (
                    <option key={m.id} value={m.id} disabled={m.gpuOnly && !(gpu && settings.preferGpu)}>
                      {m.label} · {m.size}
                      {m.gpuOnly && !gpu ? ' (needs a graphics card)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <p className="hint" id="stt-h">
                {info ? `${info.source}. ` : ''}Runs in this browser.
              </p>
              <div className="row">
                <label className="field">
                  <span className="flabel">English voice</span>
                  <select value={settings.ttsEngine} onChange={(e) => set('ttsEngine', e.target.value as Settings['ttsEngine'])} aria-describedby="tts-h">
                    {TTS_ENGINES.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                {settings.ttsEngine === 'kokoro' && (
                  <label className="field">
                    <span className="flabel">Kokoro voice</span>
                    <select value={settings.voice} onChange={(e) => set('voice', e.target.value)}>
                      {KOKORO_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <p className="hint" id="tts-h">
                {TTS_ENGINES.find((o) => o.id === settings.ttsEngine)?.hint}
              </p>
              <label className="field">
                <span className="flabel">Indian-language voice</span>
                <select value={settings.indicVoice} onChange={(e) => set('indicVoice', e.target.value as Settings['indicVoice'])} aria-describedby="indic-h">
                  <option value="auto">Auto: device voice, else MMS-TTS</option>
                  <option value="mms">MMS-TTS (in the browser)</option>
                  <option value="piper">Piper (open-source, female voice)</option>
                  <option value="system">System voice</option>
                </select>
              </label>
              <p className="hint" id="indic-h">
                For Hindi, Kannada, Tamil and Telugu.{settings.indicVoice === 'piper' && ` ${piperHint(settings.lang)}`}
              </p>
              <div className="toggles">
                <Toggle
                  label="Use the graphics card (WebGPU)"
                  hint={gpu ? 'Found on this device.' : 'Not found on this device.'}
                  checked={settings.preferGpu}
                  onChange={(v) => set('preferGpu', v)}
                />
              </div>
            </details>
          )}
        </section>

        <details className="card setup-adv">
          <summary>
            <h2>More settings</h2>
            <span className="chev" aria-hidden="true" />
          </summary>
          <Slider
            label="Speech rate"
            value={settings.rate}
            show={`${settings.rate.toFixed(1)}×`}
            spoken={settings.rate.toFixed(1)}
            min={0.6}
            max={1.8}
            step={0.1}
            onChange={(v) => set('rate', v)}
          />
          <Slider
            label="Pause that ends an answer"
            value={settings.pauseMs}
            show={`${(settings.pauseMs / 1000).toFixed(1)} s`}
            spoken={`${(settings.pauseMs / 1000).toFixed(1)} seconds`}
            min={1000}
            max={4000}
            step={250}
            onChange={(v) => set('pauseMs', v)}
          />
          <div className="toggles">
            <Toggle label="Read back each part" checked={settings.readBackEach} onChange={(v) => set('readBackEach', v)} />
            <Toggle label="Large text" checked={settings.largeText} onChange={(v) => set('largeText', v)} />
          </div>
          <MicPanel micId={settings.micId} onMic={(v) => set('micId', v)} />
        </details>

        <section aria-labelledby="go" className="card start">
          <h2 id="go" className="sr-only">
            Start
          </h2>
          <p className="summary">
            <strong>{exam.title}</strong>
            <span className="chips">
              <span className="chip">{exam.questions.length} questions</span>
              <span className="chip">{exam.durationMinutes} min</span>
              <span className="chip">{langInfo(settings.lang).native}</span>
              <span className="chip">{sarvam ? 'Sarvam' : 'Scribeless'}</span>
            </span>
          </p>
          {sarvam && !keyOk && <p className="hint">Sarvam is not ready, so the app uses its own models on this device.</p>}
          <button type="submit" className="primary big" disabled={state === 'loading'}>
            {state === 'loading' ? 'Starting…' : hasSaved ? 'Start a new exam, then just talk' : 'Start (Enter), then just talk'}
          </button>
          {prog?.total && pct(prog) < 100 && (
            <LoadCard
              title="Getting the speech model ready"
              percent={pct(prog)}
              model={info?.label}
              size={`${mb(prog.loaded)} of ${mb(prog.total)}`}
              status="Only the first time. Next time, it loads from this device. You can press Start now."
            />
          )}
          {voiceProg?.total && pct(voiceProg) < 100 && settings.ttsEngine !== 'system' && (
            <LoadCard
              title="Getting the English voice ready"
              percent={pct(voiceProg)}
              model={TTS_ENGINES.find((o) => o.id === settings.ttsEngine)?.label}
              size={`${mb(voiceProg.loaded)} of ${mb(voiceProg.total)}`}
              status="Only the first time. Next time, it loads from this device."
            />
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </section>
      </form>
    </main>
  );
}
