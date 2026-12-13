// Admin cards: when the exam may start, and where each finished exam is saved.
import { useEffect, useState } from 'react';
import { fmtWhen, fromLocalInput, loadSchedule, saveSchedule, toLocalInput, type Schedule } from '../exam/schedule';
import { BROWSER_NAME, OS_NAME, exampleFolder, flagUrl, recommendedBrowsers, systemInfo } from '../lib/platform';
import { canPickFolder, createSubfolder, folderReady, forgetExamFolder, getExamFolder, getSubfolder, pickExamFolder, setSubfolder } from '../store/exam-folder';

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
  const [sub, setSub] = useState(getSubfolder);
  const [made, setMade] = useState('');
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
  const create = async () => {
    const h = await getExamFolder();
    if (!h) return;
    if (!(await folderReady(h, true))) {
      setReady(false);
      setMade('The browser did not allow saving. Choose "Allow saving" and try again.');
      return;
    }
    try {
      const where = await createSubfolder(h, sub);
      setSub(getSubfolder());
      setMade(`Ready. Exams are saved in "${where}".`);
    } catch {
      setMade('Could not create the folder. Check the name and try again.');
    }
  };
  const where = [name, getSubfolder()].filter(Boolean).join('/');
  return (
    <section aria-labelledby="savef" className="card">
      <h2 id="savef">
        <span className="num" aria-hidden="true">{n}</span>
        <span className="sr-only">{n}. </span>Where answers are saved
      </h2>
      {!supported ? (
        <FolderHelp />
      ) : (
        <>
          <p className="hint">
            {name
              ? `Every run is saved in its own folder inside "${where}", named with its run id. Exams are saved while they run: the audit log, every recording (also removed ones), the answer sheet and a review page. Microphone and speaker tests go in "${where}/tests".`
              : `Choose a folder on this computer, for example ${exampleFolder(systemInfo().os)}. Every run (each exam and each microphone or speaker test) gets its own folder there, with its run id, audit log and recordings.`}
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
                  setSubfolder('');
                  setSub('');
                  setMade('');
                  setName(null);
                }}
              >
                Stop saving to a folder
              </button>
            )}
          </div>
          {name && !ready && (
            <p className="hint error">
              Saving is not allowed now, so nothing is saved during the exam. Press "Allow saving" and choose "Allow on every visit": the student page cannot ask for it.
            </p>
          )}
          {name && (
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                void create();
              }}
            >
              <label className="field">
                <span className="flabel">Folder inside "{name}" (optional)</span>
                <input
                  value={sub}
                  placeholder="for example 2026/Class 10/Science"
                  aria-describedby="sub-hint"
                  onChange={(e) => {
                    setSub(e.target.value);
                    setMade('');
                  }}
                />
              </label>
              <button type="submit">Create folder</button>
            </form>
          )}
          {name && (
            <p id="sub-hint" className="hint">
              Use "/" between folders. Missing folders are created. Leave it empty to save in "{name}".
            </p>
          )}
          <p className="hint" role="status" aria-live="polite">
            {made}
          </p>
        </>
      )}
    </section>
  );
}

/** Why this browser cannot save to a folder, and what to do, for this computer and browser. */
function FolderHelp() {
  const { os, browser } = systemInfo();
  const flag = flagUrl(browser);
  const [copied, setCopied] = useState(false);
  const best = recommendedBrowsers(os);
  return (
    <div className="hint">
      <p>
        {BROWSER_NAME[browser]} on {OS_NAME[os]} cannot save to a folder now. Until it can, each exam must be downloaded as a .zip file at the end, and nothing is
        saved while the exam runs.
      </p>
      {flag ? (
        <>
          <p>Turn on saving to a folder in {BROWSER_NAME[browser]}:</p>
          <ol>
            <li>
              Copy this address and paste it in a new tab: <code>{flag}</code>{' '}
              <button
                type="button"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(flag)
                    .then(() => setCopied(true))
                    .catch(() => undefined)
                }
              >
                {copied ? 'Copied' : 'Copy address'}
              </button>
            </li>
            <li>Set "File System Access API" to Enabled.</li>
            <li>Press Relaunch, then come back to this page.</li>
          </ol>
          <p>Browsers block links to this page, so it must be pasted.</p>
        </>
      ) : (
        <p>
          {BROWSER_NAME[browser]} cannot do this at all. Use a Chromium browser on {OS_NAME[os]}: {best.join(' or ')}. They save to a folder with no setting to change.
        </p>
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {copied ? 'Address copied.' : ''}
      </p>
    </div>
  );
}
