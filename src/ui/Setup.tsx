// Helper page. A teacher or invigilator picks the paper and the language, then presses Start once.
// After that the student needs no keys: the app talks them through everything.
import { useEffect, useState } from 'react';
import { SAMPLE_EXAMS } from '../exam/sample';
import { parseExam, type Exam } from '../exam/types';
import { LANGS, langInfo, type Lang } from '../lib/i18n';
import { modelsFor } from '../voice/types';
import { KOKORO_VOICES, getStt, hasWebGpu, live, recorder, speaker, sttModelFor, type Settings } from '../voice/instance';
import { preload } from '../voice/loader';
import type { Progress } from '../voice/engine';

interface Props {
  settings: Settings;
  onSettings: (s: Settings) => void;
  onStart: (exam: Exam, student: { name: string; candidate: string }) => void;
  announce: (msg: string, speak?: boolean) => Promise<void>;
}

const pct = (p: Progress | null) => (p && p.total ? Math.min(100, Math.round((p.loaded / p.total) * 100)) : 0);
const mb = (n: number) => `${(n / 1e6).toFixed(0)} MB`;

export function Setup({ settings, onSettings, onStart, announce }: Props) {
  const [name, setName] = useState('');
  const [candidate, setCandidate] = useState('');
  const [exam, setExam] = useState<Exam>(SAMPLE_EXAMS.find((e) => e.id === 'quick-demo') ?? SAMPLE_EXAMS[0]);
  const [examError, setExamError] = useState('');
  const [prog, setProg] = useState<Progress | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [error, setError] = useState('');
  const gpu = hasWebGpu();
  // Start downloading the models for this language now, while the helper reads the page.
  useEffect(() => {
    const t = setTimeout(() => {
      getStt().onProgress = setProg;
      preload(settings);
    }, 400);
    return () => clearTimeout(t);
  }, [settings.lang, settings.preferGpu, settings.ttsEngine, settings.sttModels]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onSettings({ ...settings, [k]: v });

  const pickExam = (e: Exam) => {
    setExam(e);
    // The paper's language is the best first guess. The student can change it by voice.
    if (e.lang && e.lang !== settings.lang) set('lang', e.lang);
  };

  async function start() {
    setState('loading');
    setError('');
    live.settings = settings;
    speaker.lang = settings.lang;
    try {
      // Only the microphone must be ready. The conversation starts now; models finish loading while it speaks.
      try {
        await recorder.init();
      } catch {
        throw new Error('The microphone is not available. Allow microphone access for this page, then try again.');
      }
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

  return (
    <main className="setup" aria-labelledby="setup-title">
      <h1 id="setup-title">Scribeless</h1>
      <p className="lead">
        An exam scribe you talk to. The app reads each question aloud. The student answers by speaking — in English, Hindi, Kannada, Tamil or
        Telugu. The app writes the exact words, reads them back, and turns spoken maths into LaTeX by fixed rules. No keyboard needed.
      </p>

      <section aria-labelledby="go">
        <h2 id="go">Start</h2>
        <p>
          <strong>{exam.title}</strong> · {exam.questions.length} questions · {exam.durationMinutes} min · language: {langInfo(settings.lang).native}
        </p>
        <button className="primary big" autoFocus onClick={start} disabled={state === 'loading'}>
          {state === 'loading' ? 'Starting…' : 'Start (Enter) — then just talk'}
        </button>
        {prog?.total && pct(prog) < 100 && (
          <label className="progress">
            Downloading the speech model: {mb(prog.loaded)} of {mb(prog.total)}. Only the first time; after that it loads from this device. You can press Start now.
            <progress max={100} value={pct(prog)} />
          </label>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </section>

      <section aria-labelledby="ex">
        <h2 id="ex">1. Paper</h2>
        <label>
          Demo paper
          <select value={SAMPLE_EXAMS.includes(exam) ? exam.id : ''} onChange={(e) => pickExam(SAMPLE_EXAMS.find((x) => x.id === e.target.value) ?? exam)}>
            {!SAMPLE_EXAMS.includes(exam) && <option value="">{exam.title} (from file)</option>}
            {SAMPLE_EXAMS.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title} — {e.questions.length} questions
              </option>
            ))}
          </select>
        </label>
        <label className="file">
          Or load the teacher's exam file (JSON)
          <input type="file" accept="application/json,.json" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <p className="hint">
          Question types: written (with spoken maths), multiple choice, true/false. See the <a href={`${import.meta.env.BASE_URL}sample-exam.json`}>example file</a>.
        </p>
        {examError && (
          <p role="alert" className="error">
            {examError}
          </p>
        )}
      </section>

      <section aria-labelledby="lang">
        <h2 id="lang">2. Language</h2>
        <div className="row">
          <label>
            Student's language (questions are read in it; answers are written in it)
            <select value={settings.lang} onChange={(e) => set('lang', e.target.value as Lang)}>
              {LANGS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.native} — {l.name}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={settings.askLanguage} onChange={(e) => set('askLanguage', e.target.checked)} />
            Also ask the student to choose the language by voice
          </label>
        </div>
      </section>

      <section aria-labelledby="who">
        <h2 id="who">3. Candidate (optional)</h2>
        <p className="hint">If you type these, the app only asks the student to confirm them. If empty, the app asks by voice.</p>
        <div className="row">
          <label>
            Name
            <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </label>
          <label>
            Roll number
            <input value={candidate} maxLength={40} onChange={(e) => setCandidate(e.target.value)} autoComplete="off" />
          </label>
        </div>
      </section>

      <details className="setup-adv">
        <summary>
          <h2>4. Voice and speech models</h2>
        </summary>
        <div className="grid">
          <label>
            Speech-to-text model for {langInfo(settings.lang).name}
            <select value={model} onChange={(e) => set('sttModels', { ...settings.sttModels, [settings.lang]: e.target.value })}>
              {models.map((m) => (
                <option key={m.id} value={m.id} disabled={m.gpuOnly && !(gpu && settings.preferGpu)}>
                  {m.label} — {m.size}
                  {m.gpuOnly && !gpu ? ' (needs a graphics card)' : ''}
                </option>
              ))}
            </select>
            {info && <span className="hint">Source: {info.source}. Runs in this browser; audio stays on this device.</span>}
          </label>
          <label className="check">
            <input type="checkbox" checked={settings.preferGpu} onChange={(e) => set('preferGpu', e.target.checked)} />
            Use the graphics card (WebGPU) {gpu ? '— found' : '— not found'}
          </label>
          <label>
            English voice
            <select value={settings.ttsEngine} onChange={(e) => set('ttsEngine', e.target.value as Settings['ttsEngine'])}>
              <option value="kokoro">Kokoro natural voice (open source)</option>
              <option value="system">System voice (can be Indian English; no download)</option>
            </select>
          </label>
          {settings.ttsEngine === 'kokoro' && (
            <label>
              Kokoro voice
              <select value={settings.voice} onChange={(e) => set('voice', e.target.value)}>
                {KOKORO_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Hindi / Kannada / Tamil / Telugu voice
            <select value={settings.indicVoice} onChange={(e) => set('indicVoice', e.target.value as Settings['indicVoice'])}>
              <option value="auto">Auto: the device's Indian voice if it has one, else MMS-TTS</option>
              <option value="mms">MMS-TTS (Meta, open weights, in the browser; slower on old devices)</option>
              <option value="system">System voice</option>
              <option value="sarvam" disabled={!settings.sarvamKey}>
                Sarvam Bulbul (cloud, needs key)
              </option>
            </select>
          </label>
          <label>
            Pause that ends an answer: {(settings.pauseMs / 1000).toFixed(1)} s
            <input type="range" min={1000} max={4000} step={250} value={settings.pauseMs} onChange={(e) => set('pauseMs', Number(e.target.value))} />
          </label>
          <label>
            Speech rate: {settings.rate.toFixed(1)}
            <input type="range" min={0.6} max={1.8} step={0.1} value={settings.rate} onChange={(e) => set('rate', Number(e.target.value))} />
          </label>
          <label className="check">
            <input type="checkbox" checked={settings.bargeIn} onChange={(e) => set('bargeIn', e.target.checked)} />
            Stop the voice when the student talks over it (best with a headset)
          </label>
          <label className="check">
            <input type="checkbox" checked={settings.readBackEach} onChange={(e) => set('readBackEach', e.target.checked)} />
            Read back each part
          </label>
          <label className="check">
            <input type="checkbox" checked={settings.largeText} onChange={(e) => set('largeText', e.target.checked)} />
            Large text
          </label>
        </div>
        <h3>Optional: Sarvam AI cloud speech</h3>
        <p className="hint">
          Sarvam's models are trained on Indian speech. They need an API key (sign-up gives free credits). <strong>When on, the student's audio is sent
          to Sarvam's servers.</strong> Off by default. The key is kept only in this browser. The local open-source model stays loaded as the backup.
        </p>
        <div className="grid">
          <label>
            Sarvam API key
            <input type="password" value={settings.sarvamKey} autoComplete="off" onChange={(e) => set('sarvamKey', e.target.value.trim())} />
          </label>
          <label className="check">
            <input
              type="checkbox"
              disabled={!settings.sarvamKey}
              checked={settings.sttEngine === 'sarvam'}
              onChange={(e) => set('sttEngine', e.target.checked ? 'sarvam' : 'local')}
            />
            Use Sarvam Saaras v4 for speech-to-text
          </label>
        </div>
      </details>
    </main>
  );
}
