import { MATH_RULES } from '../lib/math';
import { COMMANDS } from '../lib/commands';

export function RulesHelp() {
  return (
    <section className="rules" aria-labelledby="rules-h">
      <h2 id="rules-h">Spoken maths rules</h2>
      <p className="hint">
        In text mode, say <q>math</q> before maths and <q>end math</q> after it. In maths mode (key M), all you say is maths. The rules are
        fixed. The same words always give the same LaTeX. Words outside maths are never changed.
      </p>
      <ul className="rulegrid">
        {MATH_RULES.map((r, i) => (
          <li key={i}>
            <span className="say">{r.say}</span>
            <code>{r.writes}</code>
            <span className="ex">
              <span className="sr-only">Example: </span>
              {r.example}
            </span>
          </li>
        ))}
      </ul>
      <h3>Voice commands</h3>
      <p className="hint">Say the command alone. A command inside a longer sentence is written as part of the answer. Commands are never written in the answer.</p>
      <ul className="rulegrid cmds">
        {COMMANDS.map((c) => (
          <li key={c.command}>
            <span className="say">“{c.say}”</span>
            <span className="ex">{c.does}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
