// Microphone choice and test, for the helper on the setup page.
// The student never sees this. Results are text in a live region, so a screen reader reads them too.
import { useEffect, useId, useRef, useState } from 'react';
import { recorder } from '../voice/instance';
import { micProblem } from '../voice/recorder';
import { saveTestRun } from '../store/exam-folder';
import { MicCheck, PROBLEM_TEXT, VERDICT_TEXT, micChoices, micLabel, type MicVerdict } from '../voice/miccheck';
import './mic.css';

const TEST_MS = 5000;

interface Props {
  micId: string;
  onMic: (id: string) => void;
}

export function MicPanel({ micId, onMic }: Props) {
  const id = useId();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [level, setLevel] = useState(0);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState('');
  const [verdict, setVerdict] = useState<MicVerdict | 'error' | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  const refresh = async () => {
    try {
      setDevices(micChoices(await navigator.mediaDevices.enumerateDevices()));
    } catch {
      setDevices([]);
    }
  };

  useEffect(() => {
    const md = navigator.mediaDevices;
    if (!md?.enumerateDevices) return;
    void refresh();
    md.addEventListener?.('devicechange', refresh);
    return () => {
      md.removeEventListener?.('devicechange', refresh);
      stopRef.current?.();
    };
  }, []);

  const choose = (v: string) => {
    onMic(v);
    recorder.setDevice(v);
    setVerdict(null);
    setStatus('');
  };

  async function test() {
    stopRef.current?.();
    setTesting(true);
    setVerdict(null);
    setStatus('Opening the microphone…');
    try {
      await recorder.init();
    } catch (e) {
      setTesting(false);
      setVerdict('error');
      setStatus(PROBLEM_TEXT[micProblem(e)]);
      return;
    }
    void refresh(); // Names show once the microphone is allowed.
    const using = recorder.usingFallback ? ' The chosen microphone is not plugged in, so the system default is used.' : '';
    setStatus(`Say something now, for example a full sentence. Listening for ${TEST_MS / 1000} seconds.${using}`);
    const check = new MicCheck();
    // Record the test too, so it is kept with the test log.
    await recorder.start().catch(() => undefined);
    let shown = 0;
    const untap = recorder.tap((rms, peak) => {
      check.push(rms, peak);
      // Update the bar about 15 times a second, not on every frame.
      const now = performance.now();
      if (now - shown > 66) {
        shown = now;
        setLevel(Math.min(1, Math.sqrt(rms) * 2.2));
      }
    });
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, TEST_MS);
      stopRef.current = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    stopRef.current = null;
    untap();
    const rec = await recorder.stop().catch(() => null);
    setLevel(0);
    setTesting(false);
    const v = check.verdict();
    setVerdict(v);
    const text = `${VERDICT_TEXT[v]}${recorder.label ? ` Microphone: ${recorder.label}.` : ''}${using}`;
    setStatus(text);
    const saved = await saveTestRun('microphone', { result: v, message: text, microphone: recorder.label || null, fallback: recorder.usingFallback, seconds: rec?.seconds ?? 0 }, rec?.wav);
    if (saved) setStatus(`${text} Saved in "${saved}".`);
  }

  const known = !micId || devices.some((d) => d.deviceId === micId);

  return (
    <section aria-labelledby={`${id}-h`} className="group mic-card">
      <h3 id={`${id}-h`}>Microphone</h3>
      <label className="field">
        <span className="flabel">Microphone</span>
        <select value={known ? micId : ''} onChange={(e) => choose(e.target.value)} aria-describedby={`${id}-hint`}>
          <option value="">System default</option>
          {devices.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {micLabel(d, i)}
            </option>
          ))}
        </select>
      </label>
      <p className="hint" id={`${id}-hint`}>
        {micId && !known
          ? 'The chosen microphone is not plugged in. The system default is used until it is back.'
          : 'A headset microphone is best in a noisy room. Names show after the first test.'}
      </p>
      <div className="mic-test">
        <button type="button" onClick={() => void test()} disabled={testing}>
          {testing ? 'Testing…' : 'Test microphone'}
        </button>
        <div className={`mic-meter${testing ? ' on' : ''}`} aria-hidden="true">
          <span style={{ width: `${Math.round(level * 100)}%` }} />
        </div>
      </div>
      <p className={`mic-status${verdict && verdict !== 'ok' ? ' bad' : verdict === 'ok' ? ' good' : ''}`} role="status" aria-live="polite">
        {status}
      </p>
    </section>
  );
}
