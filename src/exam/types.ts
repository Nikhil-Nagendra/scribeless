export interface Question {
  id: string;
  /** Question text. Maths goes between $ signs, as LaTeX. */
  text: string;
  /** Optional words for the voice to read. If empty, the app makes them from the text. */
  spoken?: string;
  marks?: number;
}

export interface Exam {
  id: string;
  title: string;
  durationMinutes: number;
  instructions?: string;
  questions: Question[];
}

const MAX_Q = 200;
const MAX_TEXT = 5000;

/** Check an exam file from a teacher. Throw a clear error if it is not valid. */
export function parseExam(json: unknown): Exam {
  const fail = (m: string): never => {
    throw new Error(`Exam file is not valid: ${m}`);
  };
  if (!json || typeof json !== 'object') fail('it must be a JSON object');
  const o = json as Record<string, unknown>;
  const str = (v: unknown, name: string, max = 300) => {
    if (typeof v !== 'string' || !v.trim()) fail(`"${name}" must be text`);
    if ((v as string).length > max) fail(`"${name}" is too long`);
    return (v as string).trim();
  };
  const title = str(o.title, 'title');
  const id = typeof o.id === 'string' && /^[\w.-]{1,64}$/.test(o.id) ? o.id : title.toLowerCase().replace(/[^\w]+/g, '-').slice(0, 64);
  const dur = Number(o.durationMinutes ?? 60);
  if (!Number.isFinite(dur) || dur < 1 || dur > 600) fail('"durationMinutes" must be 1 to 600');
  if (!Array.isArray(o.questions) || o.questions.length === 0) fail('"questions" must be a list with one or more items');
  const qs = o.questions as unknown[];
  if (qs.length > MAX_Q) fail(`too many questions (max ${MAX_Q})`);
  const questions: Question[] = qs.map((q, i) => {
    if (!q || typeof q !== 'object') fail(`question ${i + 1} must be an object`);
    const r = q as Record<string, unknown>;
    const marks = r.marks === undefined ? undefined : Number(r.marks);
    if (marks !== undefined && (!Number.isFinite(marks) || marks < 0 || marks > 1000)) fail(`question ${i + 1} has bad marks`);
    return {
      id: typeof r.id === 'string' && /^[\w.-]{1,32}$/.test(r.id) ? r.id : `q${i + 1}`,
      text: str(r.text, `questions[${i}].text`, MAX_TEXT),
      spoken: typeof r.spoken === 'string' ? r.spoken.slice(0, MAX_TEXT) : undefined,
      marks,
    };
  });
  const ids = new Set(questions.map((q) => q.id));
  if (ids.size !== questions.length) fail('question ids must be different');
  return {
    id,
    title,
    durationMinutes: dur,
    instructions: typeof o.instructions === 'string' ? o.instructions.slice(0, MAX_TEXT) : undefined,
    questions,
  };
}
