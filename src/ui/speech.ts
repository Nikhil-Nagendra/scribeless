import { latexToSpeech, type Piece } from '../lib/math';

/** Words for the voice. Text is read as written. Maths is read from the LaTeX, so the student hears what was written. */
export function speakPieces(pieces: Piece[]): string {
  return pieces.map((p) => (p.kind === 'text' ? p.text : latexToSpeech(p.latex))).join(' ');
}

export function speakQuestion(text: string, spoken?: string): string {
  if (spoken?.trim()) return spoken;
  return text.replace(/\$([^$]+)\$/g, (_m, l: string) => latexToSpeech(l));
}
