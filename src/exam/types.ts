export type QuestionKind = 'written' | 'mcq' | 'truefalse';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type ExamLang = 'en' | 'hi' | 'kn' | 'ta' | 'te';

export const QUESTION_KINDS: readonly QuestionKind[] = ['written', 'mcq', 'truefalse'];
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard'];
export const EXAM_LANGS: readonly ExamLang[] = ['en', 'hi', 'kn', 'ta', 'te'];

export interface Question {
  id: string;
  /** Question text. Maths goes between $ signs, as LaTeX. */
  text: string;
  /** Optional words for the voice to read. If empty, the app makes them from the text. */
  spoken?: string;
  marks?: number;
  /** Kind of answer. Default: 'written'. */
  type?: QuestionKind;
  /** Choices for a multiple choice question (2 to 6). Only for type 'mcq'. */
  options?: string[];
  /** Words for the voice to read for each option. Same length as `options`. */
  spokenOptions?: string[];
  /**
   * The correct option letter ("A" is the first option). Only for type 'mcq'.
   * When it is set, the app scores the question at the end of the exam. It is never read out or shown during the exam.
   */
  answer?: string;
  /** How hard the question is. For the teacher; the app does not use it. */
  difficulty?: Difficulty;
  /** Section heading, e.g. "Section A: Multiple choice". */
  section?: string;
}

export interface Exam {
  id: string;
  title: string;
  durationMinutes: number;
  /**
   * Compensatory time: extra minutes for each hour of the exam (Government of India guidelines for
   * candidates with benchmark disabilities: at least 20). Missing: 20. 0: no extra time.
   * The admin page can switch compensatory time off for this device.
   */
  compensatoryMinutesPerHour?: number;
  instructions?: string;
  questions: Question[];
  /** Language of the paper. Default: 'en'. */
  lang?: ExamLang;
  subject?: string;
  /** For example "Class 10". */
  level?: string;
}

/** The kind of answer a question needs. Missing type means 'written'. */
export function questionKind(q: Pick<Question, 'type'>): QuestionKind {
  return q.type ?? 'written';
}

const MAX_Q = 200;
const MAX_TEXT = 5000;
const MAX_OPTION = 500;
const MAX_SECTION = 120;
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 6;

/** Check an exam file from a teacher. Throw a clear error if it is not valid. */
export function parseExam(json: unknown): Exam {
  const fail = (m: string): never => {
    throw new Error(`Exam file is not valid: ${m}`);
  };
  if (!json || typeof json !== 'object' || Array.isArray(json)) fail('it must be a JSON object');
  const o = json as Record<string, unknown>;
  const str = (v: unknown, name: string, max = 300) => {
    if (typeof v !== 'string' || !v.trim()) fail(`"${name}" must be text`);
    if ((v as string).length > max) fail(`"${name}" is too long`);
    return (v as string).trim();
  };
  const optStr = (v: unknown, name: string, max: number) => (v === undefined ? undefined : str(v, name, max));
  const strList = (v: unknown, name: string, max: number): string[] => {
    if (!Array.isArray(v)) fail(`"${name}" must be a list`);
    return (v as unknown[]).map((s, j) => str(s, `${name}[${j}]`, max));
  };

  const title = str(o.title, 'title');
  const id = typeof o.id === 'string' && /^[\w.-]{1,64}$/.test(o.id) ? o.id : title.toLowerCase().replace(/[^\w]+/g, '-').slice(0, 64);
  const dur = Number(o.durationMinutes ?? 60);
  if (!Number.isFinite(dur) || dur < 1 || dur > 600) fail('"durationMinutes" must be 1 to 600');

  let lang: ExamLang | undefined;
  if (o.lang !== undefined) {
    if (typeof o.lang !== 'string' || !EXAM_LANGS.includes(o.lang as ExamLang)) fail(`"lang" must be one of ${EXAM_LANGS.join(', ')}`);
    lang = o.lang as ExamLang;
  }
  let compensatory: number | undefined;
  if (o.compensatoryMinutesPerHour !== undefined) {
    compensatory = Number(o.compensatoryMinutesPerHour);
    if (typeof o.compensatoryMinutesPerHour === 'boolean' || o.compensatoryMinutesPerHour === null || !Number.isFinite(compensatory) || compensatory < 0 || compensatory > 60) {
      fail('"compensatoryMinutesPerHour" must be a number from 0 to 60');
    }
  }
  const subject = optStr(o.subject, 'subject', MAX_SECTION);
  const level = optStr(o.level, 'level', MAX_SECTION);

  if (!Array.isArray(o.questions) || o.questions.length === 0) fail('"questions" must be a list with one or more items');
  const qs = o.questions as unknown[];
  if (qs.length > MAX_Q) fail(`too many questions (max ${MAX_Q})`);
  const questions: Question[] = qs.map((q, i) => {
    if (!q || typeof q !== 'object' || Array.isArray(q)) fail(`question ${i + 1} must be an object`);
    const r = q as Record<string, unknown>;
    const n = `questions[${i}]`;
    const marks = r.marks === undefined ? undefined : Number(r.marks);
    if (marks !== undefined && (!Number.isFinite(marks) || marks < 0 || marks > 1000)) fail(`question ${i + 1} has bad marks`);

    let type: QuestionKind | undefined;
    if (r.type !== undefined) {
      if (typeof r.type !== 'string' || !QUESTION_KINDS.includes(r.type as QuestionKind)) {
        fail(`"${n}.type" must be one of ${QUESTION_KINDS.join(', ')}`);
      }
      type = r.type as QuestionKind;
    }
    const kind = type ?? 'written';

    let options: string[] | undefined;
    if (kind === 'mcq') {
      if (r.options === undefined) fail(`question ${i + 1} is multiple choice, so it needs "options"`);
      options = strList(r.options, `${n}.options`, MAX_OPTION);
      if (options.length < MIN_OPTIONS || options.length > MAX_OPTIONS) {
        fail(`question ${i + 1} must have ${MIN_OPTIONS} to ${MAX_OPTIONS} options`);
      }
    } else if (r.options !== undefined) {
      fail(`question ${i + 1} is not multiple choice, so it must not have "options"`);
    }

    let spokenOptions: string[] | undefined;
    if (r.spokenOptions !== undefined) {
      if (!options) fail(`question ${i + 1} has "spokenOptions" but no "options"`);
      spokenOptions = strList(r.spokenOptions, `${n}.spokenOptions`, MAX_OPTION);
      if (spokenOptions.length !== options!.length) fail(`question ${i + 1}: "spokenOptions" must have the same number of items as "options"`);
    }

    const section = optStr(r.section, `${n}.section`, MAX_SECTION);

    let answer: string | undefined;
    if (r.answer !== undefined) {
      if (!options) fail(`question ${i + 1} has "answer" but is not multiple choice`);
      const letter = typeof r.answer === 'string' ? r.answer.trim().toUpperCase() : '';
      const at = letter.length === 1 ? letter.charCodeAt(0) - 65 : -1;
      if (at < 0 || at >= options!.length) fail(`"${n}.answer" must be an option letter from A to ${String.fromCharCode(64 + options!.length)}`);
      answer = letter;
    }
    let difficulty: Difficulty | undefined;
    if (r.difficulty !== undefined) {
      if (typeof r.difficulty !== 'string' || !DIFFICULTIES.includes(r.difficulty as Difficulty)) fail(`"${n}.difficulty" must be one of ${DIFFICULTIES.join(', ')}`);
      difficulty = r.difficulty as Difficulty;
    }

    const out: Question = {
      id: typeof r.id === 'string' && /^[\w.-]{1,32}$/.test(r.id) ? r.id : `q${i + 1}`,
      text: str(r.text, `${n}.text`, MAX_TEXT),
      spoken: typeof r.spoken === 'string' ? r.spoken.slice(0, MAX_TEXT) : undefined,
      marks,
    };
    if (type) out.type = type;
    if (options) out.options = options;
    if (spokenOptions) out.spokenOptions = spokenOptions;
    if (section) out.section = section;
    if (answer) out.answer = answer;
    if (difficulty) out.difficulty = difficulty;
    return out;
  });
  const ids = new Set(questions.map((q) => q.id));
  if (ids.size !== questions.length) fail('question ids must be different');
  const exam: Exam = {
    id,
    title,
    durationMinutes: dur,
    instructions: typeof o.instructions === 'string' ? o.instructions.slice(0, MAX_TEXT) : undefined,
    questions,
  };
  if (lang) exam.lang = lang;
  if (compensatory !== undefined) exam.compensatoryMinutesPerHour = compensatory;
  if (subject) exam.subject = subject;
  if (level) exam.level = level;
  return exam;
}
