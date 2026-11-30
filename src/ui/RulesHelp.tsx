import { MATH_RULES } from '../lib/math';
import { COMMANDS } from '../lib/commands';

export function RulesHelp() {
  return (
    <section className="rules" aria-labelledby="rules-h">
      <h2 id="rules-h">Spoken maths rules</h2>
      <p>
        In text mode, say <q>math</q> before maths and <q>end math</q> after it. In maths mode (key M), all you say is maths. The rules are
        fixed. The same words always give the same LaTeX. Words outside maths are never changed.
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">You say</th>
            <th scope="col">The app writes</th>
            <th scope="col">Example</th>
          </tr>
        </thead>
        <tbody>
          {MATH_RULES.map((r, i) => (
            <tr key={i}>
              <td>{r.say}</td>
              <td>
                <code>{r.writes}</code>
              </td>
              <td>{r.example}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Voice commands (hold Ctrl)</h3>
      <p>Hold the Ctrl key, say the command, then release. Commands are never written in the answer. Answers (hold Space) are never read as commands.</p>
      <table>
        <tbody>
          {COMMANDS.map((c) => (
            <tr key={c.command}>
              <th scope="row">“{c.say}”</th>
              <td>{c.does}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
