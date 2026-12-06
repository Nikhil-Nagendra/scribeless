// Public types for the spoken-maths formatter.

export type Mode = 'text' | 'math';

export type Piece =
  | { kind: 'text'; text: string }
  | { kind: 'math'; spoken: string; latex: string; display: boolean };

export interface FormatResult {
  pieces: Piece[];
  /** Full answer chunk as LaTeX document text. Prose is escaped. Maths is in $...$ or \[...\]. */
  latex: string;
  /** Prose verbatim. Maths is LaTeX in $...$. */
  plain: string;
  warnings: string[];
  /** The take ended with "end math". In maths mode, the next take is text again. */
  closed?: boolean;
}

export interface MathRule {
  say: string;
  writes: string;
  example?: string;
}
