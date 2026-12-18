import { useEffect, useRef, useState } from 'react';
import { getAudio, type Part, type Session } from '../store/session';
import { download, printSheet, renderMath, renderQuestionHtml, toAudit, toLatex } from '../store/export';
import { canPickFolder, downloadExamZip, folderReady, getExamFolder, writeExamFolder } from '../store/exam-folder';
import { t } from '../lib/i18n';
import { live } from '../voice/instance';
import { scoreMcq } from '../exam/score';
import { timeSummary } from '../store/export';

interface Props {
  session: Session;
  onBack: () => void;
  onNew: () => void;
  announce: (msg: string, speak?: boolean) => Promise<void>;
}

type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved'; where: string } | { kind: 'needs-click' } | { kind: 'failed'; why: string };

/** A play button for the recording of one answer part. */
function PartAudio({ part }: { part: Part }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    void getAudio(part.audioKey).then((b) => {
      if (b) setUrl((u = URL.createObjectURL(b)));
    });
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [part.audioKey]);
  if (!url) return null;
  return <audio controls preload="none" src={url} aria-label={`Recording, ${Math.round(part.seconds)} seconds`} />;
}

export function Finish({ session, onBack, onNew, announce }: Props) {
  const base = `${session.exam.id}-${(session.student.candidate || session.student.name || 'candidate').replace(/[^\w-]+/g, '_')}`;
  const answered = session.exam.questions.filter((q) => (session.answers[q.id] ?? []).some((p) => p.status === 'done')).length;
  const score = scoreMcq(session.exam, session.answers);
  const time = timeSummary(session);
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });
  const tried = useRef(false);

  const right = score?.right;
  const scored = score?.total;
  useEffect(() => {
    const lang = live.settings.lang;
    const said = t(lang, 'answeredCount', { answered, total: session.exam.questions.length });
    void announce(scored ? `${t(lang, 'mcqScore', { right: right ?? 0, total: scored })} ${said}` : said, true);
  }, [announce, answered, session.exam.questions.length, right, scored]);

  /** Save the exam folder. ask: allowed to show the browser's permission prompt (from a click). */
  const saveFolder = async (ask: boolean) => {
    const h = await getExamFolder();
    if (!h) return false;
    if (!(await folderReady(h, ask))) {
      setSave({ kind: 'needs-click' });
      return true;
    }
    setSave({ kind: 'saving' });
    try {
      setSave({ kind: 'saved', where: await writeExamFolder(h, session) });
    } catch (e) {
      setSave({ kind: 'failed', why: (e as Error).message });
    }
    return true;
  };

  // Save at once when the exam ends, if the admin chose a folder and the browser allows it.
  useEffect(() => {
    if (tried.current) return;
    tried.current = true;
    void saveFolder(false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="finish" aria-labelledby="fin">
      <h1 id="fin">Exam finished</h1>
      <p>
        {session.student.name || 'Candidate'} (roll number {session.student.candidate || '-'}) answered {answered} of {session.exam.questions.length} questions.
      </p>
      <p className="time-summary">
        Time: {time.setMinutes} min set + {time.compensatoryMinutes} min extra ({time.compensatoryRule}) = {time.allowedMinutes} min allowed.
        {time.usedMinutes !== null && ` Time used: ${time.usedMinutes} min.`}
      </p>
      {score && (
        <section className="score" aria-labelledby="score-h">
          <h2 id="score-h">
            Score: {score.right} / {score.total}
          </h2>
          <p>Multiple choice questions, scored by the app. Written answers are not scored.</p>
          <ul className="score-list">
            {score.items.map((m) => (
              <li key={m.id} className={m.right ? 'right' : 'wrong'}>
                Question {m.n}: {m.right ? 'right' : 'wrong'} ({m.chosen ? `chose ${m.chosen}` : 'not answered'}, correct {m.correct})
              </li>
            ))}
          </ul>
        </section>
      )}
      <p role="status" className="save-status">
        {save.kind === 'saving' && 'Saving the exam folder…'}
        {save.kind === 'saved' && `Saved: the answer sheet, the review page, the audit log and the audio are in the folder ${save.where}.`}
        {save.kind === 'needs-click' && 'The browser needs permission to save to the exam folder. Press "Save exam folder".'}
        {save.kind === 'failed' && `Could not save the folder (${save.why}). Download the .zip instead.`}
      </p>
      <div className="toolbar">
        <button className="primary" onClick={() => printSheet(session)}>
          Save answer sheet as PDF
        </button>
        {canPickFolder() && (
          <button onClick={async () => (await saveFolder(true)) || setSave({ kind: 'failed', why: 'no folder chosen on the admin page' })}>Save exam folder</button>
        )}
        <button onClick={() => void downloadExamZip(session)}>Download everything (.zip with audio)</button>
        <button onClick={() => download(`${base}-audit.json`, toAudit(session), 'application/json')}>Audit log (.json)</button>
        <button onClick={() => download(`${base}.tex`, toLatex(session), 'application/x-tex')}>LaTeX (.tex)</button>
        <button onClick={onBack}>Go back to the exam</button>
        <button className="danger" onClick={onNew}>
          Start a new exam (clears this one)
        </button>
      </div>
      <article className="sheet">
        <h2>{session.exam.title}</h2>
        {session.exam.questions.map((q, i) => {
          const parts = (session.answers[q.id] ?? []).filter((p) => p.status === 'done');
          return (
            <section key={q.id}>
              <h3>
                Question {i + 1}
                {q.marks !== undefined && <span className="marks"> · {q.marks} {q.marks === 1 ? 'mark' : 'marks'}</span>}
              </h3>
              <p className="qtext" dangerouslySetInnerHTML={{ __html: renderQuestionHtml(q.text) }} />
              {parts.length === 0 ? (
                <p className="empty">Not answered.</p>
              ) : (
                parts.map((p) => (
                  <div key={p.id} className="ans-row">
                    <p className="ans">
                      {p.pieces.map((pc, j) =>
                        pc.kind === 'text' ? (
                          <span key={j}>{pc.text} </span>
                        ) : (
                          <span key={j} dangerouslySetInnerHTML={{ __html: renderMath(pc.latex, pc.display) + ' ' }} />
                        ),
                      )}
                    </p>
                    <PartAudio part={p} />
                  </div>
                ))
              )}
            </section>
          );
        })}
      </article>
    </main>
  );
}
