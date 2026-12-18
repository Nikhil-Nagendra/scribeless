// Admin page (/admin). A teacher or invigilator chooses the paper, the language and the voices.
// The choices are saved on this device. The student page (/) then needs only the name and roll number.
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { SAMPLE_EXAMS } from '../exam/sample';
import { parseExam, type Exam } from '../exam/types';
import { allowedMinutes, examTime, ruleText } from '../exam/time';
import { LANGS, langInfo, type Lang } from '../lib/i18n';
import { BROWSER_NAMES, OS_NAMES, deviceAdvice, deviceReport, probeGpu, type Advice, type DeviceReport } from '../lib/device';
import { modelsFor } from '../voice/types';
import { KOKORO_VOICES, hasWebGpu, sttModelFor, type Settings } from '../voice/instance';
import { TTS_ENGINES } from '../voice/engines';
import { piperHint } from '../voice/piper-voices';
import { checkSarvamKey, SARVAM_SPEAKERS, type KeyCheck, type SarvamSpeaker } from '../voice/sarvam';
import type { Progress } from '../voice/engine';
import { LoadCard } from './LoadCard';
import { MicPanel } from './MicPanel';
import { SpeakerTest } from './SpeakerTest';
import { SaveFolderCard, ScheduleCard } from './AdminExam';
import { usePreload } from './usePreload';

interface Props {
  settings: Settings;
  onSettings: (s: Settings) => void;
  exam: Exam;
  onExam: (e: Exam) => void;
}

const cap = (v: string) => v[0].toUpperCase() + v.slice(1);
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

const LEVEL_LABEL: Record<Advice['level'], string> = { ok: 'OK', warn: 'Needs attention', info: 'Note' };

/** The facts about this computer and browser, with the exact fix for each problem. */
function DeviceCard() {
  const [report, setReport] = useState<DeviceReport | null>(null);
  const [copied, setCopied] = useState('');
  useEffect(() => {
    let live = true;
    deviceReport().then((r) => live && setReport(r), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  const copy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(id);
        setTimeout(() => setCopied(''), 1500);
      },
      () => undefined,
    );
  };
  return (
    <section aria-labelledby="dev" className="card">
      <h2 id="dev">This device</h2>
      {!report ? (
        <p className="hint" aria-live="polite">
          Checking this device…
        </p>
      ) : (
        <>
          <p className="chips">
            <span className="chip">{OS_NAMES[report.os]}</span>
            <span className="chip">{BROWSER_NAMES[report.browser]}</span>
          </p>
          <ul className="advice">
            {deviceAdvice(report).map((a) => (
              <li key={a.id} className={`advice-${a.level}`}>
                <p>
                  <strong>{LEVEL_LABEL[a.level]}:</strong> {a.title}
                </p>
                {a.fix && <p className="hint">{a.fix}</p>}
                {a.command && (
                  <div className="cmd">
                    <code>{a.command}</code>
                    <button type="button" onClick={() => copy(a.id, a.command!)}>
                      {copied === a.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function Admin({ settings, onSettings, exam, onExam }: Props) {
  const [examError, setExamError] = useState('');
  const { prog, voiceProg } = usePreload(settings);
  // hasWebGpu() gives the real answer after the early probe. Draw again when the probe is done.
  const [, probed] = useState(false);
  useEffect(() => {
    void probeGpu().then(() => probed(true));
  }, []);
  const gpu = hasWebGpu();
  const [keyState, setKeyState] = useState<KeyCheck | 'checking' | null>(null);
  const sarvam = settings.provider === 'sarvam';
  // Compensatory time for the chosen paper, worked out as the student page will.
  const comp = examTime(exam, settings.compensatoryTime);
  const compRule = comp.extraMinutes
    ? `${ruleText(comp)}, so ${comp.durationMinutes} min + ${comp.extraMinutes} min extra = ${allowedMinutes(comp)} min`
    : `no extra time (${comp.durationMinutes} min)`;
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
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onSettings({ ...settings, [k]: v });

  const pickExam = (e: Exam) => {
    onExam(e);
    // The paper's language is the first guess. The helper can change it below.
    if (e.lang && e.lang !== settings.lang) set('lang', e.lang);
  };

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
  const INDIC_NAME: Record<Settings['indicVoice'], string> = { auto: 'the automatic voice', mms: 'MMS-TTS', piper: 'Piper', system: 'the system voice' };
  const voiceName = keyOk
    ? `the Sarvam voice ${cap(settings.sarvamSpeaker)}`
    : settings.lang === 'en'
      ? (TTS_ENGINES.find((o) => o.id === settings.ttsEngine)?.label ?? 'the English voice')
      : INDIC_NAME[settings.indicVoice];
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
        <p className="lead">Admin. Choose the paper, the language and the voices. They are saved on this device. Then open the student page.</p>
      </header>

      <div className="setup-flow">
        <DeviceCard />

        <section aria-labelledby="ex" className="card">
          <h2 id="ex">
            <span className="num" aria-hidden="true">1</span>
            <span className="sr-only">1. </span>Paper and language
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
          <label className="field file">
            <span className="flabel">Or load a teacher's exam file (JSON)</span>
            <input type="file" accept="application/json,.json" onChange={(e) => onFile(e.target.files?.[0])} aria-describedby="file-h" />
          </label>
          <p className="hint" id="file-h">
            Question types: written (with spoken maths), multiple choice, true/false. See the <a href={`${import.meta.env.BASE_URL}sample-exam.json`}>example file</a>.
          </p>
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
          <label className="field">
            <span className="flabel">Provider</span>
            <select value={settings.provider} onChange={(e) => set('provider', e.target.value as Settings['provider'])} aria-describedby="prov-h">
              <option value="scribeless">Scribeless: on this device, free</option>
              <option value="sarvam">Sarvam: cloud, needs an API key</option>
            </select>
          </label>
          <p className="hint" id="prov-h">
            {sarvam ? "The student's audio goes to Sarvam's servers." : 'Audio stays on this device.'}
          </p>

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
                  <label className="field">
                    <span className="flabel">Sarvam voice</span>
                    <select value={settings.sarvamSpeaker} onChange={(e) => set('sarvamSpeaker', e.target.value as SarvamSpeaker)}>
                      {SARVAM_SPEAKERS.map((v) => (
                        <option key={v} value={v}>
                          {cap(v)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="hint">Sarvam listens and speaks in the student's language. If Sarvam fails, the app uses its own models.</p>
                </>
              )}
            </>
          )}

          {!sarvam && (
            <div className="group" role="group" aria-labelledby="models-h">
              <h3 id="models-h">Models and voices</h3>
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
                  hint={gpu ? 'Found on this device.' : 'Not found on this device. The processor is used, which is slower.'}
                  checked={settings.preferGpu}
                  onChange={(v) => set('preferGpu', v)}
                />
              </div>
            </div>
          )}
        </section>

        <section aria-labelledby="io" className="card">
          <h2 id="io">
            <span className="num" aria-hidden="true">3</span>
            <span className="sr-only">3. </span>Microphone and speaker
          </h2>
          <MicPanel micId={settings.micId} onMic={(v) => set('micId', v)} />
          <SpeakerTest lang={settings.lang} voiceName={voiceName} />
        </section>

        <section aria-labelledby="conv" className="card">
          <h2 id="conv">
            <span className="num" aria-hidden="true">4</span>
            <span className="sr-only">4. </span>Conversation
          </h2>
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
            <Toggle
              label="Use the Ctrl key for commands"
              hint="Holding Ctrl stops the voice at once and listens for a command; the student lets go when done. Good for interrupting. Spoken commands without Ctrl still work as before."
              checked={settings.ctrlCommands}
              onChange={(v) => set('ctrlCommands', v)}
            />
            <Toggle
              label="Compensatory time"
              hint={`Extra time for scribe users (Government of India guidelines: at least 20 minutes for every hour). This paper: ${compRule}. Applies to exams that start after the change.`}
              checked={settings.compensatoryTime}
              onChange={(v) => set('compensatoryTime', v)}
            />
            <Toggle label="Large text" checked={settings.largeText} onChange={(v) => set('largeText', v)} />
          </div>
        </section>

        <ScheduleCard n={5} />
        <SaveFolderCard n={6} />

        <section aria-labelledby="go" className="card start">
          <h2 id="go" className="sr-only">
            Student page
          </h2>
          <p className="summary">
            <strong>{exam.title}</strong>
            <span className="chips">
              <span className="chip">{exam.questions.length} questions</span>
              <span className="chip">{exam.durationMinutes} min{comp.extraMinutes ? ` + ${comp.extraMinutes} extra` : ''}</span>
              <span className="chip">{langInfo(settings.lang).native}</span>
              <span className="chip">{sarvam ? 'Sarvam' : 'Scribeless'}</span>
            </span>
          </p>
          {sarvam && !keyOk && <p className="hint">Sarvam is not ready, so the app uses its own models on this device.</p>}
          <a className="button primary big" href={import.meta.env.BASE_URL}>
            Open the student page
          </a>
          <p className="hint">Changes are saved as you make them.</p>
          {!sarvam && prog?.total && pct(prog) < 100 && (
            <LoadCard
              title="Getting the speech model ready"
              percent={pct(prog)}
              model={info?.label}
              size={`${mb(prog.loaded)} of ${mb(prog.total)}`}
              status="Only the first time. Next time, it loads from this device."
            />
          )}
          {!sarvam && voiceProg?.total && pct(voiceProg) < 100 && settings.ttsEngine !== 'system' && (
            <LoadCard
              title="Getting the English voice ready"
              percent={pct(voiceProg)}
              model={TTS_ENGINES.find((o) => o.id === settings.ttsEngine)?.label}
              size={`${mb(voiceProg.loaded)} of ${mb(voiceProg.total)}`}
              status="Only the first time. Next time, it loads from this device."
            />
          )}
        </section>
      </div>
    </main>
  );
}
