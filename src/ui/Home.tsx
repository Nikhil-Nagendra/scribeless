// Student page. Only the name and the roll number. Enter starts: the next screen says the exam details,
// then the exam begins. The paper, the language and the voices are chosen on the admin page (/admin).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Exam } from '../exam/types';
import { live, recorder, speaker, type Settings } from '../voice/instance';
import { enterExamLock, isFullscreen } from './fullscreen';
import { usePreload } from './usePreload';
import { t } from '../lib/i18n';
import { fmtWhen, loadSchedule, scheduleState } from '../exam/schedule';

interface Props {
  settings: Settings;
  exam: Exam;
  onStart: (exam: Exam, student: { name: string; candidate: string }) => void;
  /** A saved exam exists. Then Enter resumes it, so this page does not take the focus. */
  hasSaved?: boolean;
}

export function Home({ settings, exam, onStart, hasSaved }: Props) {
  const [name, setName] = useState('');
  const [candidate, setCandidate] = useState('');
  const [missing, setMissing] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const rollRef = useRef<HTMLInputElement>(null);
  usePreload(settings);
  // Ask for the microphone as soon as the page opens. Chrome leaves full screen to show its
  // microphone prompt, so the prompt must come before Start, not after it.
  useEffect(() => {
    navigator.mediaDevices
      ?.getUserMedia({ audio: true })
      .then((st) => st.getTracks().forEach((tr) => tr.stop()))
      .catch(() => undefined);
  }, []);
  const [closed, setClosed] = useState('');

  /** The admin's schedule. Outside it, say why and do not start. */
  function notOpenMessage(): string {
    const st = scheduleState(loadSchedule(), Date.now());
    if (st.open) return '';
    return st.why === 'before' ? t(settings.lang, 'examNotStarted', { when: fmtWhen(st.start, settings.lang) }) : t(settings.lang, 'examClosed', { when: fmtWhen(st.end, settings.lang) });
  }

  function start(ev: FormEvent) {
    ev.preventDefault();
    const msg = notOpenMessage();
    setClosed(msg);
    if (msg) {
      speaker.lang = settings.lang;
      void Promise.resolve(speaker.say(msg)).catch(() => undefined);
      return;
    }
    if (!name.trim() || !candidate.trim()) {
      setMissing(true);
      (name.trim() ? rollRef : nameRef).current?.focus();
      return;
    }
    // Full screen and the microphone need this key press or click, so ask now, before any wait.
    void enterExamLock();
    live.settings = settings;
    speaker.lang = settings.lang;
    // If a prompt still pushed the page out of full screen, try again while the key press still counts.
    recorder
      .init()
      .then(() => {
        if (!isFullscreen()) void enterExamLock();
      })
      .catch(() => undefined);
    onStart(exam, { name: name.trim(), candidate: candidate.trim() });
  }

  return (
    <main className="setup home" aria-labelledby="home-title">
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
          <h1 id="home-title">Scribeless</h1>
        </div>
        <p className="lead" id="home-lead">Type your name and roll number, then press Enter. After that, you only speak.</p>
      </header>
      <form className="card" onSubmit={start} noValidate aria-labelledby="home-title" aria-describedby="home-lead">
        <label className="field">
          <span className="flabel">Name</span>
          <input
            ref={nameRef}
            value={name}
            maxLength={80}
            required
            autoFocus={!hasSaved}
            autoComplete="off"
            aria-invalid={missing && !name.trim()}
            aria-describedby={missing && !name.trim() ? 'name-err' : undefined}
            onChange={(e) => setName(e.target.value)}
          />
          {missing && !name.trim() && (
            <span className="error" id="name-err">
              Type your name.
            </span>
          )}
        </label>
        <label className="field">
          <span className="flabel">Roll number</span>
          <input
            ref={rollRef}
            value={candidate}
            maxLength={40}
            required
            autoComplete="off"
            aria-invalid={missing && !candidate.trim()}
            aria-describedby={missing && !candidate.trim() ? 'roll-err' : undefined}
            onChange={(e) => setCandidate(e.target.value)}
          />
          {missing && !candidate.trim() && (
            <span className="error" id="roll-err">
              Type your roll number.
            </span>
          )}
        </label>
        {closed && (
          <p role="alert" className="error">
            {closed}
          </p>
        )}
        <button type="submit" className="primary big">
          Start (Enter)
        </button>
      </form>
    </main>
  );
}
