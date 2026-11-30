import { useEffect } from 'react';
import type { Session } from '../store/session';
import { download, renderMath, renderQuestionHtml, toAudit, toHtml, toLatex } from '../store/export';

interface Props {
  session: Session;
  onBack: () => void;
  onNew: () => void;
  announce: (msg: string, speak?: boolean) => Promise<void>;
}

export function Finish({ session, onBack, onNew, announce }: Props) {
  const base = `${session.exam.id}-${(session.student.candidate || session.student.name || 'candidate').replace(/[^\w-]+/g, '_')}`;
  const answered = session.exam.questions.filter((q) => (session.answers[q.id] ?? []).some((p) => p.status === 'done')).length;

  useEffect(() => {
    void announce(
      `The exam is finished. You answered ${answered} of ${session.exam.questions.length} questions. Your answers are saved. The invigilator can now download the answer sheet.`,
      true,
    );
  }, [announce, answered, session.exam.questions.length]);

  return (
    <main className="finish" aria-labelledby="fin">
      <h1 id="fin">Exam finished</h1>
      <p>
        {session.student.name || 'Candidate'} answered {answered} of {session.exam.questions.length} questions.
      </p>
      <div className="toolbar">
        <button className="primary" onClick={() => download(`${base}.tex`, toLatex(session), 'application/x-tex')}>
          Download LaTeX (.tex)
        </button>
        <button onClick={() => download(`${base}.html`, toHtml(session), 'text/html')}>Download answer sheet (.html)</button>
        <button onClick={() => download(`${base}-audit.json`, toAudit(session), 'application/json')}>Download audit log (.json)</button>
        <button onClick={() => window.print()}>Print</button>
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
              <h3>Question {i + 1}</h3>
              <p className="qtext" dangerouslySetInnerHTML={{ __html: renderQuestionHtml(q.text) }} />
              {parts.length === 0 ? (
                <p className="empty">No answer.</p>
              ) : (
                parts.map((p) => (
                  <p key={p.id}>
                    {p.pieces.map((pc, j) =>
                      pc.kind === 'text' ? (
                        <span key={j}>{pc.text} </span>
                      ) : (
                        <span key={j} dangerouslySetInnerHTML={{ __html: renderMath(pc.latex, pc.display) + ' ' }} />
                      ),
                    )}
                  </p>
                ))
              )}
            </section>
          );
        })}
      </article>
    </main>
  );
}
