// Helper page. A teacher or invigilator picks the paper and the language, then presses Start once.
// After that the student needs no keys: the app talks them through everything.
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { SAMPLE_EXAMS } from '../exam/sample';
import { parseExam, type Exam } from '../exam/types';
import { LANGS, langInfo, type Lang } from '../lib/i18n';
import { modelsFor } from '../voice/types';
import { KOKORO_VOICES, getStt, hasWebGpu, live, recorder, speaker, sttModelFor, type Settings } from '../voice/instance';
import { preload } from '../voice/loader';
import { TTS_ENGINES } from '../voice/engines';
import { piperHint } from '../voice/piper-voices';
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
  // On wide screens the voice settings show next to the main steps, so open them at the start.
  const [advOpen, setAdvOpen] = useState(() => typeof matchMedia === 'function' && matchMedia('(min-width: 1100px)').matches);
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
  // Start downloading the models for this language now, while the helper reads the page.
  useEffect(() => {
    const t = setTimeout(() => {
      getStt().onProgress = setProg;
      speaker.onProgress = setVoiceProg;
      setVoiceProg(null);
      preload(settings);
    }, 400);
    return () => clearTimeout(t);
  }, [settings.lang, settings.preferGpu, settings.ttsEngine, settings.indicVoice, settings.sttModels]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onSettings({ ...settings, [k]: v });

  const pickExam = (e: Exam) => {
    setExam(e);
    // The paper's language is the first guess. The helper can change it below.
    if (e.lang && e.lang !== settings.lang) set('lang', e.lang);
  };

  async function start() {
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

      <div className="setup-cols">
      <div className="col-main">
      <section aria-labelledby="go" className="card start">
        <h2 id="go">Start</h2>
        <p className="summary">
          <strong>{exam.title}</strong>
          <span className="chips">
            <span className="chip">{exam.questions.length} questions</span>
            <span className="chip">{exam.durationMinutes} min</span>
            <span className="chip">{langInfo(settings.lang).native}</span>
          </span>
        </p>
        <button className="primary big" autoFocus={!hasSaved} onClick={start} disabled={state === 'loading'}>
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

      <section aria-labelledby="ex" className="card">
        <h2 id="ex">
          <span className="num" aria-hidden="true">1</span>
          <span className="sr-only">1. </span>Paper
        </h2>
        <div className="row">
          <label className="field">
            <span className="flabel">Demo paper</span>
            <select value={SAMPLE_EXAMS.includes(exam) ? exam.id : ''} onChange={(e) => pickExam(SAMPLE_EXAMS.find((x) => x.id === e.target.value) ?? exam)}>
              {!SAMPLE_EXAMS.includes(exam) && <option value="">{exam.title} (from file)</option>}
              {SAMPLE_EXAMS.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title} · {e.questions.length} questions
                </option>
              ))}
            </select>
          </label>
          <label className="field file">
            <span className="flabel">Or load the teacher's exam file (JSON)</span>
            <input type="file" accept="application/json,.json" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
        </div>
        <p className="hint">
          Question types: written (with spoken maths), multiple choice, true/false. See the <a href={`${import.meta.env.BASE_URL}sample-exam.json`}>example file</a>.
        </p>
        {examError && (
          <p role="alert" className="error">
            {examError}
          </p>
        )}
      </section>

      <section aria-labelledby="lang" className="card">
        <h2 id="lang">
          <span className="num" aria-hidden="true">2</span>
          <span className="sr-only">2. </span>Language
        </h2>
        <label className="field">
          <span className="flabel">Student's language</span>
          <select value={settings.lang} onChange={(e) => set('lang', e.target.value as Lang)} aria-describedby="lang-h">
            {LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                {l.native === l.name ? l.name : `${l.native} (${l.name})`}
              </option>
            ))}
          </select>
        </label>
        <p className="hint" id="lang-h">
          The app reads the questions and writes the answers in this language.
        </p>
      </section>

      <section aria-labelledby="who" className="card">
        <h2 id="who">
          <span className="num" aria-hidden="true">3</span>
          <span className="sr-only">3. </span>Candidate <span className="opt">(required)</span>
        </h2>
        <p className="hint" id="who-h">Needed before the exam starts. The app reads them out to the student at the start.</p>
        <div className="row">
          <label className="field">
            <span className="flabel">Name</span>
            <input
              ref={nameRef}
              value={name}
              maxLength={80}
              required
              aria-describedby="who-h"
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
              aria-describedby="who-h"
              aria-invalid={missing && !candidate.trim()}
              onChange={(e) => setCandidate(e.target.value)}
              autoComplete="off"
            />
            {missing && !candidate.trim() && <span className="error">Type the roll number.</span>}
          </label>
        </div>
      </section>

      <MicPanel micId={settings.micId} onMic={(v) => set('micId', v)} />
      </div>

      <div className="col-side">
      <details
        className="setup-adv card"
        open={advOpen}
        onToggle={(e) => setAdvOpen((e.currentTarget as HTMLDetailsElement).open)}
      >
        <summary>
          <h2>
            <span className="num" aria-hidden="true">5</span>
            <span className="sr-only">5. </span>Voice and speech models
          </h2>
          <span className="chev" aria-hidden="true" />
        </summary>

        <div className="group">
          <h3>Listening (speech-to-text)</h3>
          <label className="field">
            <span className="flabel">Model for {langName}</span>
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
            Runs in this browser. Audio stays on this device.
          </p>
          {info && (
            <details className="info">
              <summary>
                <span aria-hidden="true">ⓘ</span> Model source
              </summary>
              <p>{info.source}.</p>
            </details>
          )}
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
            <Toggle
              label="Use the graphics card (WebGPU)"
              hint={gpu ? 'Found on this device.' : 'Not found on this device.'}
              checked={settings.preferGpu}
              onChange={(v) => set('preferGpu', v)}
            />
          </div>
        </div>

        <div className="group">
          <h3>Speaking (voice)</h3>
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
            <label className="field">
              <span className="flabel">Indian-language voice</span>
              <select value={settings.indicVoice} onChange={(e) => set('indicVoice', e.target.value as Settings['indicVoice'])} aria-describedby="indic-h">
                <option value="auto">Auto: device voice, else MMS-TTS</option>
                <option value="mms">MMS-TTS (in the browser)</option>
                <option value="piper">Piper (open-source, female voice)</option>
                <option value="system">System voice</option>
                <option value="sarvam" disabled={!settings.sarvamKey}>
                  Sarvam Bulbul (cloud, needs key)
                </option>
              </select>
            </label>
          </div>
          <p className="hint" id="tts-h">
            {TTS_ENGINES.find((o) => o.id === settings.ttsEngine)?.hint}
          </p>
          <p className="hint" id="indic-h">
            The Indian-language voice is for Hindi, Kannada, Tamil and Telugu. MMS-TTS is from Meta (open weights). It can be slow on old devices.
            {settings.indicVoice === 'piper' && ` ${piperHint(settings.lang)}`}
          </p>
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
        </div>

        <div className="group">
          <h3>Conversation</h3>
          <div className="toggles">
            <Toggle label="Stop the voice when the student talks" hint="Best with a headset." checked={settings.bargeIn} onChange={(v) => set('bargeIn', v)} />
            <Toggle label="Read back each part" checked={settings.readBackEach} onChange={(v) => set('readBackEach', v)} />
            <Toggle label="Large text" checked={settings.largeText} onChange={(v) => set('largeText', v)} />
          </div>
        </div>

        <div className="group">
          <h3>Optional cloud (Sarvam)</h3>
          <p className="warn" id="sarvam-w">
            <span aria-hidden="true">⚠</span> When on, the student's audio goes to Sarvam's servers. Off by default.
          </p>
          <label className="field">
            <span className="flabel">Sarvam API key</span>
            <input type="password" value={settings.sarvamKey} autoComplete="off" onChange={(e) => set('sarvamKey', e.target.value.trim())} aria-describedby="key-h" />
          </label>
          <p className="hint" id="key-h">
            The key stays only in this browser.
          </p>
          <div className="toggles">
            <Toggle
              label="Use Sarvam Saaras v4 for speech-to-text"
              hint={settings.sarvamKey ? 'The local model stays loaded as the backup.' : 'Type a key first.'}
              disabled={!settings.sarvamKey}
              checked={settings.sttEngine === 'sarvam'}
              onChange={(v) => set('sttEngine', v ? 'sarvam' : 'local')}
            />
          </div>
          <details className="info">
            <summary>
              <span aria-hidden="true">ⓘ</span> About Sarvam
            </summary>
            <p>Sarvam's models are trained on Indian speech. They need an API key. Sign-up gives free credits.</p>
          </details>
        </div>
      </details>
      </div>
      </div>
    </main>
  );
}
