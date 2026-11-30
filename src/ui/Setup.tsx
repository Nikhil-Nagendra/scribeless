import { useEffect, useRef, useState } from 'react';
import { SAMPLE_EXAM } from '../exam/sample';
import { parseExam, type Exam } from '../exam/types';
import { STT_MODELS, type SttModelId } from '../voice/types';
import { KOKORO_VOICES, getStt, hasWebGpu, recorder, speaker, type Settings } from '../voice/instance';
import type { Progress } from '../voice/engine';
import { VoiceForm } from './VoiceForm';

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
  const [exam, setExam] = useState<Exam>(SAMPLE_EXAM);
  const [examError, setExamError] = useState('');
  const [sttP, setSttP] = useState<Progress | null>(null);
  const [ttsP, setTtsP] = useState<Progress | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [error, setError] = useState('');
  const [micOk, setMicOk] = useState<boolean | null>(null);
  const lastSpoken = useRef(0);
  const gpu = hasWebGpu();

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onSettings({ ...settings, [k]: v });

  useEffect(() => {
    speaker.engine = settings.ttsEngine;
    speaker.voice = settings.voice;
    speaker.rate = settings.rate;
  }, [settings]);

  async function loadAll() {
    setState('loading');
    setError('');
    void announce('Loading the voice models. This can take a minute the first time. After that, they load from this device.', true);
    try {
      try {
        await recorder.init();
        setMicOk(true);
      } catch {
        setMicOk(false);
        throw new Error('The microphone is not available. Allow microphone access for this page, then try again.');
      }
      const stt = getStt();
      stt.onProgress = (p) => {
        setSttP(p);
        const now = Date.now();
        if (now - lastSpoken.current > 20000 && p.total) {
          lastSpoken.current = now;
          void announce(`Loading. ${pct(p)} percent.`, true);
        }
      };
      speaker.onProgress = setTtsP;
      const tasks: Promise<unknown>[] = [stt.load(settings.sttModel, settings.preferGpu)];
      if (settings.ttsEngine === 'kokoro') {
        // Kokoro is not required. If it fails, the system voice is used.
        tasks.push(
          speaker.loadKokoro(settings.preferGpu).catch(() => {
            speaker.engine = 'system';
            void announce('The natural voice did not load. The app uses the system voice.', false);
          }),
        );
      }
      await Promise.all(tasks);
      setState('ready');
      void announce(`The voice is ready. Speech model runs on ${stt.device === 'webgpu' ? 'the graphics card' : 'the processor'}.`, false);
    } catch (e) {
      setState('error');
      const msg = (e as Error).message || String(e);
      setError(msg);
      void announce(`Error. ${msg} Press Enter to try again.`, true);
    }
  }

  async function onFile(f: File | undefined) {
    setExamError('');
    if (!f) return;
    if (f.size > 1_000_000) {
      setExamError('The file is too large. The maximum is 1 MB.');
      return;
    }
    try {
      const ex = parseExam(JSON.parse(await f.text()));
      setExam(ex);
      void announce(`Exam loaded: ${ex.title}. ${ex.questions.length} questions.`, true);
    } catch (e) {
      setExamError((e as Error).message);
    }
  }

  const modelInfo = STT_MODELS.find((m) => m.id === settings.sttModel);

  return (
    <main className="setup" aria-labelledby="setup-title">
      <h1 id="setup-title">Scribeless</h1>
      <p className="lead">
        Write your exam by voice. You speak. The app writes your exact words and reads them back. Spoken maths becomes LaTeX by fixed rules.
        Your audio stays on this device.
      </p>
      <p className="lead">
        <strong>Student:</strong> press <kbd>Enter</kbd>. The app then talks you through sign-in and a short guide. <strong>Helper:</strong> you can
        change the options below first.
      </p>

      <section aria-labelledby="who">
        <h2 id="who">1. Candidate</h2>
        <div className="row">
          <label>
            Name
            <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </label>
          <label>
            Candidate number
            <input value={candidate} maxLength={40} onChange={(e) => setCandidate(e.target.value)} autoComplete="off" />
          </label>
        </div>
      </section>

      <section aria-labelledby="ex">
        <h2 id="ex">2. Exam</h2>
        <p>
          <strong>{exam.title}</strong> — {exam.questions.length} questions, {exam.durationMinutes} minutes.
        </p>
        <label className="file">
          Load an exam file (JSON) from the teacher
          <input type="file" accept="application/json,.json" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <p className="hint">
          See the <a href={`${import.meta.env.BASE_URL}sample-exam.json`}>example exam file</a>.
        </p>
        {examError && (
          <p role="alert" className="error">
            {examError}
          </p>
        )}
      </section>

      <section aria-labelledby="voice">
        <h2 id="voice">3. Voice</h2>
        <div className="grid">
          <label>
            Speech-to-text model
            <select value={settings.sttModel} disabled={state === 'loading'} onChange={(e) => set('sttModel', e.target.value as SttModelId)}>
              {STT_MODELS.map((m) => (
                <option key={m.id} value={m.id} disabled={m.gpuOnly && !gpu}>
                  {m.label} — {m.size}
                  {m.gpuOnly && !gpu ? ' (no GPU found)' : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={settings.preferGpu} onChange={(e) => set('preferGpu', e.target.checked)} />
            Use the graphics card (WebGPU) {gpu ? '— found' : '— not found, uses processor'}
          </label>
          <label>
            Read-back voice
            <select value={settings.ttsEngine} onChange={(e) => set('ttsEngine', e.target.value as Settings['ttsEngine'])}>
              <option value="kokoro">Kokoro natural voice (open source; about 330 MB with GPU, 90 MB without)</option>
              <option value="system">System voice (fast, no download)</option>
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
            Speech rate: {settings.rate.toFixed(1)}
            <input type="range" min={0.6} max={1.8} step={0.1} value={settings.rate} onChange={(e) => set('rate', Number(e.target.value))} />
          </label>
          <label className="check">
            <input type="checkbox" checked={settings.readBackEach} onChange={(e) => set('readBackEach', e.target.checked)} />
            Read back each part after I speak
          </label>
          <label className="check">
            <input type="checkbox" checked={settings.largeText} onChange={(e) => set('largeText', e.target.checked)} />
            Large text
          </label>
        </div>
        {modelInfo && <p className="hint">The first load downloads {modelInfo.size} from Hugging Face. The browser keeps it for next time.</p>}
      </section>

      <section aria-labelledby="go">
        <h2 id="go">4. Start and voice sign-in</h2>
        {state !== 'ready' && (
          <button className="primary big" autoFocus onClick={loadAll} disabled={state === 'loading'}>
            {state === 'loading' ? 'Loading…' : 'Start: press Enter to load the voice'}
          </button>
        )}
        {state === 'loading' && (
          <div className="progress">
            <label>
              Speech-to-text: {pct(sttP)}% {sttP?.total ? `(${mb(sttP.loaded)} of ${mb(sttP.total)})` : ''}
              <progress max={100} value={pct(sttP)} />
            </label>
            {settings.ttsEngine === 'kokoro' && (
              <label>
                Voice: {pct(ttsP)}%
                <progress max={100} value={pct(ttsP)} />
              </label>
            )}
          </div>
        )}
        {micOk === false && <p className="error">Microphone access is blocked.</p>}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {state === 'ready' && (
          <VoiceForm
            name={name}
            candidate={candidate}
            setName={setName}
            setCandidate={setCandidate}
            examTitle={exam.title}
            announce={announce}
            onDone={() => onStart(exam, { name: name.trim(), candidate: candidate.trim() })}
          />
        )}
      </section>
    </main>
  );
}
