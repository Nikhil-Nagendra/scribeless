import { MATH_RULES } from '../lib/math';
import { COMMAND_SAY, COMMANDS } from '../lib/commands';
import type { Lang } from '../lib/i18n';
import { COMMAND_DOES, PUNCT_SAY, ui } from '../lib/ui-text';

/** The commands, punctuation and maths rules, in the student's language. Maths words stay English: the maths reader knows only those. */
export function RulesHelp({ lang = 'en' }: { lang?: Lang }) {
  const T = (k: Parameters<typeof ui>[1]) => ui(lang, k);
  // English lists each phrase. Other languages give one phrase per command, the one the spoken help tells.
  const commands =
    lang === 'en'
      ? COMMANDS.map((c) => ({ key: c.say, say: c.say, does: c.does }))
      : [...new Set(COMMANDS.map((c) => c.command))].map((c) => ({
          key: c,
          say: COMMAND_SAY[lang][c] ?? COMMANDS.find((x) => x.command === c)!.say,
          does: COMMAND_DOES[lang][c] ?? COMMANDS.find((x) => x.command === c)!.does,
        }));
  return (
    <section className="rules" aria-labelledby="cmds-h" lang={lang}>
      <h2 id="cmds-h">{T('commands')}</h2>
      <p className="hint">
        {T('commandsHint')}
        {lang !== 'en' && ` ${T('englishAlso')}`}
      </p>
      <ul className="rulegrid cmds">
        {commands.map((c) => (
          <li key={c.key}>
            <span className="say">“{c.say}”</span>
            <span className="ex">{c.does}</span>
          </li>
        ))}
      </ul>
      <h3>{T('punctuation')}</h3>
      <p className="hint">{T('punctuationHint')}</p>
      <ul className="rulegrid cmds">
        {PUNCT_SAY[lang].map(([mark, say]) => (
          <li key={mark}>
            <span className="say">“{say}”</span>
            <code>{mark}</code>
          </li>
        ))}
      </ul>
      <h3>{T('maths')}</h3>
      <p className="hint">{T('mathsHint')}</p>
      <ul className="rulegrid" lang="en">
        {MATH_RULES.map((r, i) => (
          <li key={i}>
            <span className="say">{r.say}</span>
            <code>{r.writes}</code>
            <span className="ex">
              <span className="sr-only">{T('example')}</span>
              {r.example}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
