import { describe, expect, it } from 'vitest';
import { COMMANDS, COMMAND_SAY, commandHelpText, matchCommand, spokenQuestionNumber, type Command } from './commands';
import type { Lang } from './i18n';

const strict = (s: string) => matchCommand(s, { strict: true })?.command ?? null;
const loose = (s: string) => matchCommand(s)?.command ?? null;

describe('strict commands (hands-free takes)', () => {
  it.each<[string, Command]>([
    ['Next question.', 'next'], ['Next.', 'next'], ['Go to question 5', 'goto'], ['Read the question again please', 'read-question'],
    ['Read my answer', 'read-answer'], ['Undo', 'undo'], ['Undo that', 'undo'], ['Delete that', 'undo'], ['Put it back', 'redo'],
    ['How much time is left?', 'time'], ['Time left', 'time'], ['Help', 'help'], ['Finish exam', 'finish'], ['End the exam', 'finish'],
    ['And exam.', 'finish'], ['Previous question', 'previous'], ['Go back', 'previous'],
    ['Maths mode', 'math-mode'], ['Text mode', 'text-mode'], ['Please read the question', 'read-question'],
    ['Can you read my answer?', 'read-answer'], ["Let's go to the next question", 'next'], ['OK, next question.', 'next'],
    ['I want to finish the exam', 'finish'], ['Read last part', 'read-last'], ['Play my recording', 'play-audio'],
    ['अगला प्रश्न', 'next'], ['agla sawal', 'next'], ['ಮುಂದಿನ ಪ್ರಶ್ನೆ', 'next'], ['அடுத்த கேள்வி', 'next'], ['తదుపరి ప్రశ్న', 'next'], ['తదుపరి ప్రచ్ఛన', 'next'],
    ['తర్వాతి ప్రశ్న', 'next'], ['नेक्स्ट क्वेश्चन', 'next'], ['ನೆಕ್ಸ್ಟ್', 'next'], ['நெக்ஸ்ட்', 'next'], ['నెక్స్ట్', 'next'],
    ['रीड क्वेश्चन', 'read-question'], ['अंडू', 'undo'], ['अगले प्रश्न पर जाओ।', 'next'], ['next question pe jao', 'next'],
    ['कृपया प्रश्न फिर से पढ़िए', 'read-question'], ['मेरा उत्तर पढ़ो', 'read-answer'], ['पिछला सवाल', 'previous'], ['पीछे जाओ', 'previous'],
    ['कितना टाइम बचा है?', 'time'], ['परीक्षा समाप्त करो', 'finish'], ['एग्जाम खत्म', 'finish'], ['मदद करो', 'help'],
    ['ಪ್ರಶ್ನೆಯನ್ನು ಮತ್ತೆ ಓದಿ', 'read-question'], ['ಮುಂದಿನ ಪ್ರಶ್ನೆಗೆ ಹೋಗಿ', 'next'], ['ದಯವಿಟ್ಟು ಅಳಿಸಿ', 'undo'], ['ಹಿಂದೆ ಹೋಗಿ', 'previous'],
    ['சரி, அடுத்த கேள்வி', 'next'], ['கேள்வியை மீண்டும் படிக்கவும்', 'read-question'], ['அடுத்த கேள்விக்கு போ', 'next'], ['தேர்வை முடிக்கவும்', 'finish'],
    ['ప్రశ్నను మళ్ళీ చదవండి', 'read-question'], ['తదుపరి ప్రశ్నకు వెళ్ళు', 'next'], ['దయచేసి తొలగించు', 'undo'], ['వెనక్కి వెళ్ళు', 'previous'],
  ])('%s -> %s', (raw, cmd) => expect(strict(raw)).toBe(cmd));

  it.each([
    'The time period of the pendulum is 2 seconds', 'Next, we add 5 to both sides', 'I will read the question carefully and answer',
    'Delete the common factor from both sides', 'The answer is no', 'Help is given by the government to farmers',
    'Go to the market and buy vegetables', 'Undo the knot by pulling the string', 'स्वतंत्रता के बाद अगला कदम था',
    'The previous question was about cells', 'Photosynthesis needs light', 'The next step is to heat the water',
    'Time and tide wait for none', 'Read books every day', 'प्रश्न का उत्तर है पानी', 'ಮುಂದಿನ ವರ್ಷ ಮಳೆ ಬಂತು',
    'அடுத்த நாள் மழை பெய்தது', 'తదుపరి రోజు వర్షం పడింది', 'Please', '',
  ])('%s is an answer', (raw) => expect(strict(raw)).toBeNull());

  // From a real run (6 Dec 2026): each of these was written into the answer and had to be undone.
  it.each<[string, Command, number | undefined]>([
    ['Under.', 'undo', undefined], ['And undo.', 'undo', undefined], ['Undo step.', 'undo', undefined], ['Undo that step', 'undo', undefined],
    ['Remove the last 3 steps.', 'undo', 3], ['Remove the last three steps', 'undo', 3], ['Delete the last two lines', 'undo', 2],
    ['Undo 3 times', 'undo', 3], ['Undo twice', 'undo', 2], ['Remove last to steps', 'undo', 2], ['Can you undo the last 4 parts please', 'undo', 3],
    ['Math.', 'math-mode', undefined], ['Start math', 'math-mode', undefined], ['End math.', 'text-mode', undefined], ['And math.', 'text-mode', undefined],
    ['Clear the answer', 'clear', undefined], ['Delete everything', 'clear', undefined], ['Remove the whole answer', 'clear', undefined],
    ['पूरा उत्तर हटाओ', 'clear', undefined], ['Put them back', 'redo', undefined],
  ])('%s -> %s x%s', (raw, cmd, count) => {
    const m = matchCommand(raw, { strict: true });
    expect(m?.command).toBe(cmd);
    expect(m?.count).toBe(count);
  });

  // From a real run in maths mode (18 Dec 2026): these were written into the answer, or needed the student to
  // switch to text mode first. Commands work the same in every mode, and repeated or joined commands are commands.
  it.each<[string, Command]>([
    ['Remove that.', 'undo'], ['Undo my answer.', 'undo'], ['Remove the answer.', 'undo'], ['Undo', 'undo'],
    ['Remove that. Remove the answer.', 'undo'], ['Remove that. Remove that.', 'undo'], ['Undo. Undo.', 'undo'],
    ['remove that remove the answer', 'undo'], ['Delete the last answer', 'undo'],
    ['Repeat question. Repeat question.', 'read-question'], ['repeat question repeat question', 'read-question'],
    ['Next question. Next question.', 'next'], ['Next question, next question.', 'next'],
    ['Text mode. Text mode.', 'text-mode'], ['Math mode. Math mode.', 'math-mode'],
    ['Next question. Read the question.', 'next'], ['OK. Next question.', 'next'],
  ])('maths-run phrase %s -> %s', (raw, cmd) => {
    expect(strict(raw)).toBe(cmd);
    expect(matchCommand(raw, { strict: true })?.count).toBeUndefined();
  });

  // Step removal and redo (commit 4). Matching does not know the mode: the exam screen checks a take for a
  // command before it looks at text or maths mode. The browser check runs these in both modes.
  it.each<[string, Command, number | undefined]>([
    ['remove last step', 'undo', undefined], ['Undo last step.', 'undo', undefined], ['Remove the last step', 'undo', undefined],
    ['remove last two steps', 'undo', 2], ['Undo last two steps.', 'undo', 2], ['remove last 2 steps', 'undo', 2],
    ['remove last to steps', 'undo', 2], ['undo last too steps', 'undo', 2],
    ['remove last three steps', 'undo', 3], ['Undo last three steps.', 'undo', 3], ['undo last 3 steps', 'undo', 3],
    ['remove last tree steps', 'undo', 3], ['Remove last free steps.', 'undo', 3], ['remove last five steps', 'undo', 3],
    ['Undo.', 'undo', undefined], ['Remove that.', 'undo', undefined], ['Remove the answer.', 'undo', undefined],
    ['remove complete answer', 'clear', undefined], ['Undo complete answer.', 'clear', undefined], ['Undo the complete answer', 'clear', undefined],
    ['Remove the complete answer.', 'clear', undefined], ['clear the whole answer', 'clear', undefined], ['Delete the whole answer', 'clear', undefined],
    ['redo', 'redo', undefined], ['Redo.', 'redo', undefined], ['re do', 'redo', undefined], ['undo undo', 'redo', undefined], ['Put it back', 'redo', undefined],
    ['आखिरी दो हिस्से हटाओ', 'undo', 2], ['आखिरी तीन हिस्से हटाओ', 'undo', 3], ['ಕೊನೆಯ ಎರಡು ಭಾಗಗಳನ್ನು ಅಳಿಸಿ', 'undo', 2],
    ['கடைசி இரண்டு பகுதி அழி', 'undo', 2], ['చివరి రెండు భాగాలు తొలగించు', 'undo', 2], ['చివరి మూడు భాగాలు తొలగించు', 'undo', 3],
  ])('step command %s -> %s x%s', (raw, cmd, count) => {
    for (const strictTake of [true, false]) {
      const m = matchCommand(raw, { strict: strictTake });
      expect(m?.command, raw).toBe(cmd);
      expect(m?.count, raw).toBe(count);
    }
  });

  it('never takes a homophone alone, or "complete" in an answer, as a step command', () => {
    for (const w of ['undo free', 'undo tree', 'remove tree', 'The complete answer is 5', 'Free trade helps', 'Tree has roots'])
      expect(strict(w), w).not.toBe('clear');
    for (const w of ['undo free', 'remove tree']) expect(matchCommand(w, { strict: true })?.count).toBeUndefined();
    for (const w of ['The complete answer is 5', 'Free trade helps', 'Tree has roots']) expect(strict(w), w).toBeNull();
  });

  it('keeps answers with a command word in one sentence as answers', () => {
    for (const w of [
      'Next, we add 5. Then we remove the brackets.', 'Remove the brackets. Next we add 5.', 'Undo the knot. Then pull the string.',
      'Yes. No.', 'Yes. Next question is easy.', 'x equals 4. Next question.', 'Remove that. x equals 4.', 'Help. Help is needed by farmers.',
      'Delete the common factor. Next.',
    ]) expect(strict(w), w).toBeNull();
  });

  it('still clears the whole answer only with clear, whole, all or everything', () => {
    for (const w of ['Clear the answer', 'Clear', 'Delete everything', 'Remove all', 'Remove the whole answer', 'Delete the full answer', 'Wipe the answer', 'Whole answer delete'])
      expect(strict(w), w).toBe('clear');
  });

  // English variants approved in the review sheet (13 Dec 2026).
  it.each<[string, Command]>([
    ["I didn't hear the question", 'read-question'],
    ['Read it again', 'repeat'], ['Pardon?', 'repeat'], ['Come again?', 'repeat'], ['Can you read it again please', 'repeat'],
    ['Read the whole answer', 'read-answer'], ['What have I written so far', 'read-answer'],
    ['What was the last thing I said', 'read-last'],
    ['Move to the next question', 'next'], ['Take me to the next question', 'next'], ['Proceed to the next question', 'next'], ['Leave this question', 'next'],
    ['Take me back', 'previous'], ['The question before', 'previous'], ['One question back', 'previous'], ['Earlier question', 'previous'], ['Go back one question', 'previous'],
    ['Switch to question 3', 'goto'], ['Show me question 3', 'goto'],
    ['Take that back', 'undo'], ['Take it back', 'undo'], ['Strike that', 'undo'],
    ['Add it back', 'redo'], ['I want that back', 'redo'],
    ['Exit maths', 'text-mode'], ['Back to words', 'text-mode'],
    ['Play what I said', 'play-audio'],
    ["What's the time", 'time'], ['How long do I have', 'time'],
    ['I have finished the exam', 'finish'],
    ["That's right", 'yes'], ['Go ahead', 'yes'], ['Not yet', 'no'],
  ])('variant %s -> %s', (raw, cmd) => {
    expect(strict(raw)).toBe(cmd);
  });

  it('has no stop, pause or resume command in any language', () => {
    for (const w of ['Stop', 'Stop talking', 'Pause', 'Hold on', 'Resume', 'Carry on', 'Go on', "I'm back", 'रुको', 'जारी रखो', 'ವಿರಾಮ', 'ಮುಂದುವರಿಸಿ', 'இடைநிறுத்து', 'தொடரவும்', 'విరామం', 'కొనసాగించు', 'ఆపు'])
      expect(strict(w), w).toBeNull();
    // "Stop the exam" still finishes.
    expect(strict('Stop the exam')).toBe('finish');
  });

  it('keeps rejected variants as answers', () => {
    for (const w of ['Move ahead', 'Pass', 'Move back', 'Let me hear it', 'Wrong', "That's all I'm done", "I'll come back to this later"]) expect(strict(w), w).toBeNull();
  });

  it('keeps answers that start like undo', () => {
    for (const w of ['Under the sea', 'Remove 2 from both sides', 'Delete the common factor from both sides', 'Under root 2']) expect(strict(w), w).toBeNull();
  });

  it('accepts yes, no and start only as bare words', () => {
    for (const w of ['Yes.', 'Yeah', 'OK', 'हाँ', 'हां', 'जी', 'haan', 'ಹೌದು', 'ಸರಿ', 'ஆமாம்', 'ஆம்', 'అవును', 'जी हाँ']) expect(strict(w), w).toBe('yes');
    for (const w of ['No.', 'नहीं', 'nahi', 'ಇಲ್ಲ', 'இல்லை', 'కాదు', 'లేదు']) expect(strict(w), w).toBe('no');
    for (const w of ['Start.', 'Begin', 'शुरू', 'शुरू करो', 'ಶುರು', 'ಪ್ರಾರಂಭ', 'தொடங்கு', 'ప్రారంభం', 'Start the exam']) expect(strict(w), w).toBe('start');
    expect(strict('Yes, the cell wall is rigid')).toBeNull();
    expect(strict('No plant can live without water')).toBeNull();
    expect(strict('Start by drawing a circle')).toBeNull();
  });

  it('reads question numbers in all languages', () => {
    const n = (s: string) => matchCommand(s, { strict: true });
    expect(n('Go to question 5')).toEqual({ command: 'goto', n: 5 });
    expect(n('question twelve')).toEqual({ command: 'goto', n: 12 });
    expect(n('प्रश्न 3 पर जाओ')).toEqual({ command: 'goto', n: 3 });
    expect(n('प्रश्न ५')).toEqual({ command: 'goto', n: 5 });
    expect(n('सवाल नंबर तीन')).toEqual({ command: 'goto', n: 3 });
    expect(n('prashn do par jao')).toEqual({ command: 'goto', n: 2 });
    expect(n('पांचवां प्रश्न')).toEqual({ command: 'goto', n: 5 });
    expect(n('ಪ್ರಶ್ನೆ ೪')).toEqual({ command: 'goto', n: 4 });
    expect(n('ಐದನೇ ಪ್ರಶ್ನೆಗೆ ಹೋಗಿ')).toEqual({ command: 'goto', n: 5 });
    expect(n('ಪ್ರಶ್ನೆ ಎರಡು')).toEqual({ command: 'goto', n: 2 });
    expect(n('கேள்வி மூன்று')).toEqual({ command: 'goto', n: 3 });
    expect(n('ஐந்தாவது கேள்விக்கு போ')).toEqual({ command: 'goto', n: 5 });
    expect(n('கேள்வி ௭')).toEqual({ command: 'goto', n: 7 });
    expect(n('ప్రశ్న రెండు')).toEqual({ command: 'goto', n: 2 });
    expect(n('ఐదవ ప్రశ్నకు వెళ్ళు')).toEqual({ command: 'goto', n: 5 });
    expect(n('ప్రశ్న ౯')).toEqual({ command: 'goto', n: 9 });
    expect(n('गो टू क्वेश्चन टू')).toEqual({ command: 'goto', n: 2 });
  });
});

describe('non-strict commands (Ctrl takes)', () => {
  it('understands Indian-language phrases', () => {
    expect(loose('अगला')).toBe('next');
    expect(loose('प्रश्न दोबारा सुनाइए जी')).toBe('read-question');
    expect(loose('ok next question please')).toBe('next');
    expect(loose('ಪರೀಕ್ಷೆ ಮುಗಿದಿದೆ')).toBe('finish');
    expect(loose('நேரம் எவ்வளவு')).toBe('time');
    expect(loose('let us begin')).toBe('start');
    expect(loose('प्रश्न 4 पर चलिए')).toBe('goto');
  });
  it('is wider than strict mode', () => {
    expect(loose('स्वतंत्रता के बाद अगला कदम था')).toBe('next');
    expect(strict('स्वतंत्रता के बाद अगला कदम था')).toBeNull();
  });
});

describe('command phrase tables', () => {
  const langs: Lang[] = ['en', 'hi', 'kn', 'ta', 'te'];
  it('has a phrase for every command in every language, and each phrase is a strict command', () => {
    for (const l of langs) {
      for (const c of [...COMMANDS.map((x) => x.command), 'yes', 'no'] as Command[]) {
        const p = COMMAND_SAY[l][c];
        expect(p, `${l} ${c}`).toBeTruthy();
        expect(strict(p ?? ''), `${l} ${c}: ${p}`).toBe(c);
      }
    }
  });
  it('makes help text', () => {
    expect(commandHelpText()).toContain('Say "next question". Goes to the next question.');
    expect(commandHelpText('hi')).toContain('अगला प्रश्न');
    expect(commandHelpText('ta')).toContain('அடுத்த கேள்வி');
  });
});

describe('spokenQuestionNumber (reply to "which question?")', () => {
  it('reads a bare number, a number word, or a full go-to phrase', () => {
    expect(spokenQuestionNumber('3')).toBe(3);
    expect(spokenQuestionNumber('three')).toBe(3);
    expect(spokenQuestionNumber('question 4')).toBe(4);
    expect(spokenQuestionNumber('go to question 2')).toBe(2);
    expect(spokenQuestionNumber('तीन')).toBe(3);
  });
  it('gives nothing for a no or a long sentence', () => {
    expect(spokenQuestionNumber('no')).toBeUndefined();
    expect(spokenQuestionNumber('the answer is that there were 3 kings in the story')).toBeUndefined();
  });
});
