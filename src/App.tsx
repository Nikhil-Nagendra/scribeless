import { useCallback, useEffect, useRef, useState } from 'react';
import { Setup } from './ui/Setup';
import { ExamScreen } from './ui/ExamScreen';
import { Finish } from './ui/Finish';
import { RulesHelp } from './ui/RulesHelp';
import { Guide } from './ui/Guide';
import { loadSettings, saveSettings, speaker, getStt, type Settings } from './voice/instance';
import { clearAudio, loadSession, newSession, saveSession, type Session } from './store/session';
import type { Exam } from './exam/types';

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [session, setSession] = useState<Session | null>(loadSession);
  const [phase, setPhase] = useState<'setup' | 'guide' | 'exam' | 'finish'>('setup');
  const [pending, setPending] = useState<{ exam: Exam; student: Session['student'] } | null>(null);
  const [live, setLive] = useState('');
  const [showRules, setShowRules] = useState(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveSession(session), [session]);
  useEffect(() => {
    document.documentElement.classList.toggle('large', settings.largeText);
    speaker.engine = settings.ttsEngine;
    speaker.voice = settings.voice;
    speaker.rate = settings.rate;
  }, [settings]);

  // Say a message with the app voice, and put it in the live region for screen readers.
  const announce = useCallback((msg: string, speak = true): Promise<void> => {
    setLive('');
    requestAnimationFrame(() => setLive(msg));
    return speak ? speaker.say(msg) : Promise.resolve();
  }, []);

  const update = useCallback((fn: (s: Session) => Session) => setSession((s) => (s ? fn(s) : s)), []);

  // Sign-in is done. Show the guide. The exam (and its timer) starts after the guide.
  const start = (exam: Exam, student: Session['student']) => {
    setPending({ exam, student });
    setPhase('guide');
  };

  const beginExam = () => {
    if (!pending) return;
    setSession(newSession(pending.exam, pending.student));
    setPending(null);
    setPhase('exam');
  };

  const resume = () => {
    if (!getStt().model) {
      void announce('Load the voice models first, then resume.', true);
      return;
    }
    setPhase(session?.finishedAt ? 'finish' : 'exam');
  };

  const clear = async () => {
    if (!window.confirm('Delete this exam session and its audio from this device? This cannot be undone.')) return;
    await clearAudio();
    setSession(null);
    setPhase('setup');
  };

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <div id="live" className="sr-only" aria-live="polite" aria-atomic="true">
        {live}
      </div>
      <div id="main">
        {phase === 'setup' && (
          <>
            {session && (
              <div className="resume" role="region" aria-label="Saved session">
                <p>
                  A saved session exists: <strong>{session.exam.title}</strong>
                  {session.student.name && ` for ${session.student.name}`}.
                </p>
                <button onClick={resume}>Resume saved session</button>
                <button className="danger" onClick={clear}>
                  Delete saved session
                </button>
              </div>
            )}
            <Setup settings={settings} onSettings={setSettings} onStart={start} announce={announce} />
            <p className="center">
              <button className="link" onClick={() => setShowRules((v) => !v)} aria-expanded={showRules}>
                {showRules ? 'Hide' : 'Show'} the spoken maths rules
              </button>
            </p>
            {showRules && <RulesHelp />}
          </>
        )}
        {phase === 'guide' && pending && <Guide exam={pending.exam} announce={announce} onStart={beginExam} />}
        {phase === 'exam' && session && (
          <ExamScreen
            session={session}
            settings={settings}
            update={update}
            announce={announce}
            onFinish={() => {
              update((s) => ({ ...s, finishedAt: Date.now(), log: [...s.log, { t: Date.now(), action: 'finish' }] }));
              setPhase('finish');
            }}
          />
        )}
        {phase === 'finish' && session && (
          <Finish
            session={session}
            announce={announce}
            onBack={() => {
              update((s) => ({ ...s, finishedAt: undefined, log: [...s.log, { t: Date.now(), action: 'reopen' }] }));
              setPhase('exam');
            }}
            onNew={clear}
          />
        )}
      </div>
      <footer className="foot">
        Scribeless · open-source Whisper speech-to-text and Kokoro voice, running in your browser · audio stays on this device ·{' '}
        <a href="https://github.com/Nikhil-Nagendra/scribeless">source code</a>
      </footer>
    </>
  );
}
