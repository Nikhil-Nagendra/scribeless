import { enterExamLock } from './ui/fullscreen';
import { useCallback, useEffect, useState } from 'react';
import { Admin } from './ui/Admin';
import { Home } from './ui/Home';
import { loadSelectedExam, saveSelectedExam } from './exam/selected';
import { ExamScreen } from './ui/ExamScreen';
import { Finish } from './ui/Finish';
import { RulesHelp } from './ui/RulesHelp';
import { ui } from './lib/ui-text';
import { OfflineStatus } from './ui/OfflineStatus';
import { Talk } from './ui/Talk';
import { loadVoices } from './voice/loader';
import { live as voiceLive, loadSettings, saveSettings, speaker, getStt, sttModelFor, usesSarvam, type Settings } from './voice/instance';
import { clearAudio, loadSession, newSession, saveSession, type Session } from './store/session';
import type { Exam } from './exam/types';
import { UPDATE_EVENT } from './pwa/offline';
import { t } from './lib/i18n';

/** /admin holds the settings. Every other path is the student page. */
const IS_ADMIN = typeof location !== 'undefined' && /\/admin\/?(index\.html)?$/.test(location.pathname);

export default function App() {
  const [exam, setExam] = useState<Exam>(loadSelectedExam);
  const chooseExam = (e: Exam) => {
    setExam(e);
    saveSelectedExam(e);
  };
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [session, setSession] = useState<Session | null>(loadSession);
  const [phase, setPhase] = useState<'setup' | 'talk' | 'exam' | 'finish'>('setup');
  const [pending, setPending] = useState<{ exam: Exam; student: Session['student'] } | null>(null);
  const [live, setLive] = useState('');
  const [showRules, setShowRules] = useState(false);
  const [updated, setUpdated] = useState(false);
  voiceLive.settings = settings;

  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => {
    const on = () => setUpdated(true);
    window.addEventListener(UPDATE_EVENT, on);
    return () => window.removeEventListener(UPDATE_EVENT, on);
  }, []);
  useEffect(() => saveSession(session), [session]);
  useEffect(() => {
    document.documentElement.classList.toggle('large', settings.largeText);
    speaker.engine = settings.ttsEngine;
    speaker.indicEngine = settings.indicVoice;
    speaker.sarvam = usesSarvam(settings);
    speaker.sarvamKey = settings.sarvamKey;
    speaker.sarvamSpeaker = settings.sarvamSpeaker;
    speaker.lang = settings.lang;
    speaker.voice = settings.voice;
    speaker.rate = settings.rate;
  }, [settings]);
  // The student page and the admin page are in English. A screen reader must read them with an English voice.
  // The conversation and the exam are in the student's language.
  useEffect(() => {
    document.documentElement.lang = phase === 'setup' ? 'en' : settings.lang;
    document.title = phase !== 'setup' ? 'Scribeless: exam' : IS_ADMIN ? 'Scribeless admin: paper, language and voices' : 'Scribeless: start your exam';
  }, [phase, settings.lang]);

  // Say a message with the app voice, and put it in the live region for screen readers.
  const announce = useCallback((msg: string, speak = true): Promise<void> => {
    setLive('');
    requestAnimationFrame(() => setLive(msg));
    return speak ? speaker.say(msg) : Promise.resolve();
  }, []);

  const update = useCallback((fn: (s: Session) => Session) => setSession((s) => (s ? fn(s) : s)), []);

  // Voices are loaded. The app now talks the student through sign-in. The timer starts after that.
  const start = (exam: Exam, student: Session['student']) => {
    setPending({ exam, student });
    setPhase('talk');
  };

  const beginExam = (student: Session['student']) => {
    if (!pending) return;
    setSession(newSession(pending.exam, student));
    setPending(null);
    setPhase('exam');
  };

  const resume = async () => {
    if (!session?.finishedAt) void enterExamLock();
    if (!getStt().model) {
      void announce(t(settings.lang, 'loading'), true);
      try {
        await loadVoices(settings, () => undefined);
      } catch (e) {
        const msg = String((e as Error).message);
        void announce(t(settings.lang, /microphone/i.test(msg) ? 'micBlocked' : 'sttFailed'), true);
        return;
      }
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
        {!usesSarvam(settings) && (phase === 'setup' || phase === 'talk') && <OfflineStatus lang={settings.lang} model={sttModelFor(settings, settings.lang)} />}
        {phase === 'setup' && (
          <>
            {updated && (
              <div className="resume" role="alert">
                <p>A new version of Scribeless is ready. Reload to use it. Anything typed on this page will need typing again.</p>
                <button onClick={() => window.location.reload()}>Reload now</button>
              </div>
            )}
            {session && (
              <div className="resume" role="region" aria-label="Saved session">
                <p>
                  A saved session exists: <strong>{session.exam.title}</strong>
                  {session.student.name && ` for ${session.student.name}`}.
                </p>
                {/* After a reload or a crash, Enter resumes. It must never start a new exam over the saved one. */}
                <button autoFocus onClick={() => void resume()}>
                  Resume saved session (Enter)
                </button>
                <button className="danger" onClick={clear}>
                  Delete saved session
                </button>
              </div>
            )}
            {IS_ADMIN ? (
              <Admin settings={settings} onSettings={setSettings} exam={exam} onExam={chooseExam} />
            ) : (
              <Home settings={settings} exam={exam} onStart={start} hasSaved={!!session} />
            )}
            {IS_ADMIN && (
              <>
                <p className="center">
                  <button className="link" onClick={() => setShowRules((v) => !v)} aria-expanded={showRules}>
                    {ui(settings.lang, showRules ? 'hideRules' : 'showRules')}
                  </button>
                </p>
                {showRules && <RulesHelp lang={settings.lang} />}
              </>
            )}
          </>
        )}
        {phase === 'talk' && pending && <Talk exam={pending.exam} settings={settings} onSettings={setSettings} student={pending.student} onDone={beginExam} />}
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
        Scribeless · open-source Whisper (incl. Indian-language fine-tunes), Kokoro and MMS voices, running in your browser · audio stays on this device unless Sarvam is turned on ·{' '}
        <a href="https://github.com/Nikhil-Nagendra/scribeless">source code</a>
        {!IS_ADMIN && phase === 'setup' && (
          <>
            {' · '}
            <a href={`${import.meta.env.BASE_URL}admin`}>admin</a>
          </>
        )}
      </footer>
    </>
  );
}
