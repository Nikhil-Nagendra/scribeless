// Admin cards: when the exam may start, and where each finished exam is saved.
import { useEffect, useState } from 'react';
import { fmtWhen, fromLocalInput, loadSchedule, saveSchedule, toLocalInput, type Schedule } from '../exam/schedule';
import { canPickFolder, folderReady, forgetExamFolder, getExamFolder, pickExamFolder } from '../store/exam-folder';

export function ScheduleCard({ n }: { n: number }) {
  const [s, setS] = useState<Schedule>(loadSchedule);
  const set = (v: Schedule) => {
    setS(v);
    saveSchedule(v);
  };
  const bad = s.start !== undefined && s.end !== undefined && s.end <= s.start;
  return (
    <section aria-labelledby="sched" className="card">
      <h2 id="sched">
        <span className="num" aria-hidden="true">{n}</span>
        <span className="sr-only">{n}. </span>Schedule
      </h2>
      <div className="row">
        <label className="field">
          <span className="flabel">Exam opens at</span>
          <input type="datetime-local" value={toLocalInput(s.start)} onChange={(e) => set({ ...s, start: fromLocalInput(e.target.value) })} />
        </label>
        <label className="field">
          <span className="flabel">Exam closes at (optional)</span>
          <input type="datetime-local" value={toLocalInput(s.end)} onChange={(e) => set({ ...s, end: fromLocalInput(e.target.value) })} />
        </label>
      </div>
      {bad && (
        <p role="alert" className="error">
          The closing time must be after the opening time.
        </p>
      )}
      <p className="hint">
        {s.start === undefined && s.end === undefined
          ? 'No schedule: the student can start at any time.'
          : `Before ${s.start !== undefined ? fmtWhen(s.start) : 'the start'}, the student page says the exam has not started.${s.end !== undefined ? ` After ${fmtWhen(s.end)}, it says the exam is closed.` : ''} Saved on this computer only.`}
      </p>
      {(s.start !== undefined || s.end !== undefined) && (
        <button type="button" onClick={() => set({})}>
          Remove the schedule
        </button>
      )}
    </section>
  );
}

export function SaveFolderCard({ n }: { n: number }) {
  const [name, setName] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const supported = canPickFolder();
  useEffect(() => {
    void getExamFolder().then(async (h) => {
      setName(h?.name ?? null);
      if (h) setReady(await folderReady(h, false));
    });
  }, []);
  const pick = async () => {
    const h = await pickExamFolder();
    if (h) {
      setName(h.name);
      setReady(await folderReady(h, true));
    }
  };
  const allow = async () => {
    const h = await getExamFolder();
    if (h) setReady(await folderReady(h, true));
  };
  return (
    <section aria-labelledby="savef" className="card">
      <h2 id="savef">
        <span className="num" aria-hidden="true">{n}</span>
        <span className="sr-only">{n}. </span>Where answers are saved
      </h2>
      {!supported ? (
        <p className="hint">This browser cannot save to a folder. When an exam ends, download it as one .zip file. Use Chrome or Edge to save to a folder automatically.</p>
      ) : (
        <>
          <p className="hint">
            {name
              ? `Each finished exam is saved in its own folder inside "${name}": answer sheet, a review page with the audio of every answer, the audit log and the audio files.`
              : 'Choose a folder on this computer, for example D:\\Scribeless\\Exams. Each finished exam gets its own folder there, with the answer sheet, the audio and the audit log.'}
          </p>
          <div className="toolbar">
            <button type="button" className={name ? '' : 'primary'} onClick={() => void pick()}>
              {name ? 'Choose a different folder' : 'Choose folder'}
            </button>
            {name && !ready && (
              <button type="button" className="primary" onClick={() => void allow()}>
                Allow saving to "{name}"
              </button>
            )}
            {name && (
              <button
                type="button"
                onClick={() => {
                  void forgetExamFolder();
                  setName(null);
                }}
              >
                Stop saving to a folder
              </button>
            )}
          </div>
          {name && !ready && <p className="hint">The browser asks again after it restarts. Choose "Allow on every visit" to stop the question.</p>}
        </>
      )}
    </section>
  );
}
