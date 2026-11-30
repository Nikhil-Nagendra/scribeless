// Loading card for the speech models. Presentation only: the caller gives the numbers.
import { useId } from 'react';

interface Props {
  title: string;
  /** 0 to 100. */
  percent: number;
  model?: string;
  /** For example "120 MB of 250 MB". */
  size?: string;
  status: string;
}

/** A Braille cell. Its dots light up one by one while the model loads. */
function BrailleSpinner() {
  return (
    <span className="bspin" aria-hidden="true">
      {[1, 4, 2, 5, 3, 6].map((n) => (
        <i key={n} className={`d${n}`} />
      ))}
    </span>
  );
}

export function LoadCard({ title, percent, model, size, status }: Props) {
  const id = useId();
  const p = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className="loadcard">
      <div className="lc-head">
        <BrailleSpinner />
        <label htmlFor={id} className="lc-title">
          {title}
        </label>
        <span className="lc-pct" aria-hidden="true">
          {p}%
        </span>
      </div>
      <progress id={id} max={100} value={p} />
      <div className="lc-meta">
        {model && <span className="lc-model">{model}</span>}
        {size && <span className="lc-size">{size}</span>}
      </div>
      <p className="lc-status">{status}</p>
    </div>
  );
}
