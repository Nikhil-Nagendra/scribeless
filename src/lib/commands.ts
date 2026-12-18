// Voice commands.
// Ctrl take (non-strict): the student holds Ctrl, so the whole take is a command. Keyword rules apply.
// Hands-free take (strict): a take is a command only when the WHOLE utterance is a command phrase.
// Anything else is an answer. Command takes never go into the answer.
// English, Hindi, Kannada, Tamil and Telugu all work in every language setting. This includes
// romanized forms ("agla sawal") and English words in Indian script, as Whisper writes them ("नेक्स्ट क्वेश्चन").

import { t as msg, type Lang } from './i18n';
import { fold, isIndicWord, parseIndicNumber, speechWords } from './indic';

export type Command =
  | 'read-answer'
  | 'read-last'
  | 'read-question'
  | 'repeat'
  | 'next'
  | 'previous'
  | 'goto'
  | 'undo'
  | 'redo'
  | 'clear'
  | 'math-mode'
  | 'text-mode'
  | 'time'
  | 'help'
  | 'play-audio'
  | 'finish'
  | 'start'
  | 'yes'
  | 'no';

export interface CommandMatch {
  command: Command;
  /** Question number for "go to question N" (1-based). */
  n?: number;
  /** How many parts "undo" removes ("remove the last 3 steps"). Default 1. */
  count?: number;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, won: 1, first: 1, two: 2, to: 2, too: 2, second: 2, three: 3, third: 3, four: 4, for: 4, fourth: 4,
  five: 5, fifth: 5, six: 6, sixth: 6, seven: 7, seventh: 7, eight: 8, eighth: 8, nine: 9, ninth: 9, ten: 10, tenth: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
};

/** One table of command phrases. The help text and the guide use it too. */
export const COMMANDS: { command: Command; say: string; does: string }[] = [
  { command: 'read-question', say: 'read question', does: 'Reads the question again.' },
  { command: 'read-answer', say: 'read answer', does: 'Reads your full answer.' },
  { command: 'read-last', say: 'read last', does: 'Reads the last part of your answer.' },
  { command: 'next', say: 'next question', does: 'Goes to the next question.' },
  { command: 'previous', say: 'previous question', does: 'Goes to the previous question.' },
  { command: 'goto', say: 'go to question 3', does: 'Goes to that question.' },
  { command: 'undo', say: 'undo', does: 'Removes the last step of your answer. "Remove that" does the same.' },
  { command: 'undo', say: 'remove last step', does: 'Removes the last step of your answer.' },
  { command: 'undo', say: 'remove last two steps', does: 'Removes the last 2 steps. "Remove last three steps" removes 3. You can remove up to 3 steps at a time.' },
  { command: 'redo', say: 'redo', does: 'Puts back what you removed last. Say it again to put back what you removed before that.' },
  { command: 'redo', say: 'put back', does: 'Same as "redo".' },
  { command: 'clear', say: 'remove complete answer', does: 'Deletes the full answer to this question. The app asks you to say "yes" to confirm. "Redo" puts it back.' },
  { command: 'math-mode', say: 'maths mode', does: 'All that you say is written as maths. Say "end maths" to stop.' },
  { command: 'text-mode', say: 'text mode', does: 'You say words. Say "math" and "end math" around maths.' },
  { command: 'play-audio', say: 'play recording', does: 'Plays your last recording.' },
  { command: 'time', say: 'time left', does: 'Tells the time that is left.' },
  { command: 'start', say: 'start', does: 'Starts the exam and the timer.' },
  { command: 'help', say: 'help', does: 'Tells the commands.' },
  { command: 'finish', say: 'end exam', does: 'Finishes the exam. The app asks you to say "yes" to confirm.' },
];

export const COMMAND_PHRASES = COMMANDS.map((c) => c.say);

/**
 * The phrase for each command in each language. These are the phrases that the help text tells.
 * Each phrase is a strict command (tests check this).
 */
export const COMMAND_SAY: Record<Lang, Partial<Record<Command, string>>> = {
  // The first phrase of each command is its main phrase.
  en: { ...Object.fromEntries([...COMMANDS].reverse().map((c) => [c.command, c.say])), yes: 'yes', no: 'no' },
  hi: {
    'read-question': 'प्रश्न पढ़ो', 'read-answer': 'उत्तर पढ़ो', 'read-last': 'आखिरी हिस्सा पढ़ो',
    next: 'अगला प्रश्न', previous: 'पिछला प्रश्न', goto: 'प्रश्न 3 पर जाओ', undo: 'हटाओ', redo: 'वापस लाओ', clear: 'पूरा उत्तर हटाओ',
    'math-mode': 'गणित मोड', 'text-mode': 'टेक्स्ट मोड', 'play-audio': 'रिकॉर्डिंग चलाओ', time: 'कितना समय बचा है',
    start: 'शुरू करो', help: 'मदद', finish: 'परीक्षा खत्म करो',
    yes: 'हाँ', no: 'नहीं',
  },
  kn: {
    'read-question': 'ಪ್ರಶ್ನೆ ಓದಿ', 'read-answer': 'ಉತ್ತರ ಓದಿ', 'read-last': 'ಕೊನೆಯ ಭಾಗ ಓದಿ',
    next: 'ಮುಂದಿನ ಪ್ರಶ್ನೆ', previous: 'ಹಿಂದಿನ ಪ್ರಶ್ನೆ', goto: 'ಪ್ರಶ್ನೆ 3', undo: 'ಅಳಿಸಿ', redo: 'ವಾಪಸ್ ಹಾಕಿ', clear: 'ಪೂರ್ತಿ ಉತ್ತರ ಅಳಿಸಿ',
    'math-mode': 'ಗಣಿತ ಮೋಡ್', 'text-mode': 'ಟೆಕ್ಸ್ಟ್ ಮೋಡ್', 'play-audio': 'ರೆಕಾರ್ಡಿಂಗ್ ಪ್ಲೇ ಮಾಡಿ', time: 'ಎಷ್ಟು ಸಮಯ ಉಳಿದಿದೆ',
    start: 'ಶುರು ಮಾಡಿ', help: 'ಸಹಾಯ', finish: 'ಪರೀಕ್ಷೆ ಮುಗಿಸಿ',
    yes: 'ಹೌದು', no: 'ಇಲ್ಲ',
  },
  ta: {
    'read-question': 'கேள்வியைப் படி', 'read-answer': 'பதிலைப் படி', 'read-last': 'கடைசி பகுதியைப் படி',
    next: 'அடுத்த கேள்வி', previous: 'முந்தைய கேள்வி', goto: 'கேள்வி 3', undo: 'அழி', redo: 'திரும்பப் போடு', clear: 'முழு பதிலையும் அழி',
    'math-mode': 'கணித மோட்', 'text-mode': 'டெக்ஸ்ட் மோட்', 'play-audio': 'ரெக்கார்டிங் ப்ளே பண்ணு', time: 'எவ்வளவு நேரம் இருக்கு',
    start: 'தொடங்கு', help: 'உதவி', finish: 'தேர்வை முடி',
    yes: 'ஆமாம்', no: 'இல்லை',
  },
  te: {
    'read-question': 'ప్రశ్న చదువు', 'read-answer': 'జవాబు చదువు', 'read-last': 'చివరి భాగం చదువు',
    next: 'తదుపరి ప్రశ్న', previous: 'మునుపటి ప్రశ్న', goto: 'ప్రశ్న 3', undo: 'తొలగించు', redo: 'తిరిగి పెట్టు', clear: 'మొత్తం జవాబు తొలగించు',
    'math-mode': 'గణిత మోడ్', 'text-mode': 'టెక్స్ట్ మోడ్', 'play-audio': 'రికార్డింగ్ ప్లే చేయి', time: 'ఎంత సమయం ఉంది',
    start: 'ప్రారంభించు', help: 'సహాయం', finish: 'పరీక్ష ముగించు',
    yes: 'అవును', no: 'కాదు',
  },
};

// ---------------------------------------------------------------------------
// Canonical words. Indian-language words (native, romanized, and English words in Indian script)
// change to one English token, so that one set of rules covers all languages.
// Keys can have more than one word. The longest key matches first.

const CANON_TABLE: [string, string[]][] = [
  ['question', ['सवाल', 'क्वेश्चन', 'क्वेशचन', 'क्वेस्चन', 'क्वेस्टन', 'क्वेशन', 'क्वेश्चंस', 'prashn', 'prashna', 'prashan', 'prasna', 'sawal', 'sawaal', 'savaal', 'saval', 'swal',
    'ಕ್ವೆಶ್ಚನ್', 'ಕ್ವೆಸ್ಚನ್', 'ಕ್ವಶ್ಚನ್', 'prashne', 'க்வெஸ்டின்', 'குவெஸ்டின்', 'கொஸ்டின்', 'கொஸ்டீன்', 'க்வெஸ்சன்', 'குவெஸ்சன்', 'kelvi',
    'క్వశ్చన్', 'క్వెశ్చన్', 'క్వెస్చన్', 'క్వశ్చను',
    // The Telugu base model sometimes writes ప్రశ్న (question) like this.
    'ప్రచ్ఛన', 'ప్రశన', 'ప్రశ్నా']],
  ['answer', ['उत्तर', 'जवाब', 'आंसर', 'आन्सर', 'ऐन्सर', 'uttar', 'jawab', 'javab', 'ಆನ್ಸರ್', 'uttara', 'ஆன்சர்', 'பதில்', 'pathil', 'bathil', 'ఆన్సర్', 'javabu']],
  ['next', ['अगला', 'अगले', 'अगली', 'नेक्स्ट', 'agla', 'agle', 'agli', 'ಮುಂದಿನ', 'ಮುಂದಿನದು', 'ನೆಕ್ಸ್ಟ್', 'mundina', 'அடுத்த', 'அடுத்தது', 'நெக்ஸ்ட்', 'adutha', 'aduththa', 'adutta',
    'తదుపరి', 'తర్వాతి', 'తరువాతి', 'తర్వాత', 'తరువాత', 'నెక్స్ట్', 'tarvati', 'taruvati', 'tadupari']],
  ['forward', ['आगे', 'aage', 'ಮುಂದೆ', 'ముందుకు']],
  ['previous', ['पिछला', 'पिछले', 'पिछली', 'प्रीवियस', 'प्रिवियस', 'pichla', 'pichhla', 'pichle', 'pichhle', 'ಹಿಂದಿನ', 'ಪ್ರೀವಿಯಸ್', 'hindina', 'முந்தைய', 'முந்தின', 'முந்திய', 'ப்ரீவியஸ்',
    'మునుపటి', 'గత', 'వెనుకటి', 'ప్రీవియస్', 'ప్రివియస్']],
  ['back', ['पीछे', 'peeche', 'piche', 'वापस', 'wapas', 'vapas', 'बैक', 'ಹಿಂದೆ', 'ಬ್ಯಾಕ್', 'பின்னால்', 'பின்னே', 'பேக்', 'వెనక్కి', 'వెనుకకు', 'బ్యాక్']],
  ['go', ['जाओ', 'जाइए', 'जाएं', 'जाइये', 'चलो', 'चलिए', 'बढो', 'jao', 'jaao', 'jaiye', 'chalo', 'chaliye', 'badho', 'गो', 'ಹೋಗಿ', 'ಹೋಗು', 'ಹೋಗೋಣ', 'ಗೋ', 'போ', 'போங்க', 'போகவும்', 'செல்', 'செல்லவும்', 'கோ',
    'వెళ్ళు', 'వెళ్లు', 'వెళ్ళండి', 'వెళ్లండి', 'వెళ్దాం', 'గో']],
  ['to', ['टू', 'ಟು', 'டு', 'టు']],
  ['read', ['सुनाओ', 'सुनाइए', 'सुना', 'रीड', 'padho', 'padhiye', 'padhkar', 'sunao', 'sunaiye', 'ರೀಡ್', 'odi', 'odu', 'ரீட்', 'చదువు', 'చదవండి', 'చదివి', 'వినిపించు', 'వినిపించండి', 'రీడ్', 'chaduvu', 'chadavandi']],
  ['say', ['बोलो', 'बोलिए', 'बताओ', 'बताइए', 'bolo', 'boliye', 'batao', 'bataiye', 'ಹೇಳಿ', 'ಹೇಳು', 'சொல்லு', 'சொல்', 'சொல்லுங்க', 'சொல்லவும்', 'చెప్పు', 'చెప్పండి']],
  ['repeat', ['रिपीट', 'दोहराओ', 'ರಿಪೀಟ್', 'ரிப்பீட்', 'రిపీట్']],
  ['again', ['फिर से', 'फिरसे', 'फिर', 'दोबारा', 'एक बार और', 'phir se', 'phirse', 'phir', 'fir se', 'dobara', 'ಮತ್ತೆ', 'ಮತ್ತೊಮ್ಮೆ', 'ಇನ್ನೊಮ್ಮೆ', 'ಒಮ್ಮೆ', 'மீண்டும்', 'மறுபடியும்', 'திரும்ப', 'ஒருமுறை',
    'మళ్ళీ', 'మళ్లీ', 'ఇంకోసారి', 'ఒకసారి']],
  ['please', ['कृपया', 'कृप्या', 'kripya', 'kripaya', 'krupaya', 'जरा', 'zara', 'jara', 'प्लीज', 'ದಯವಿಟ್ಟು', 'ಪ್ಲೀಸ್', 'தயவுசெய்து', 'தயவு செய்து', 'ப்ளீஸ்', 'దయచేసి', 'ప్లీజ్']],
  ['my', ['मेरा', 'मेरी', 'मेरे', 'mera', 'meri', 'mere', 'ನನ್ನ', 'ನನ್ನದು', 'nanna', 'என்', 'என்னுடைய', 'என்னோட', 'నా', 'నాది']],
  ['it', ['इसे', 'उसे', 'इसको', 'उसको', 'ये', 'यह', 'वो', 'वह', 'ise', 'isko', 'usko', 'ಅದನ್ನು', 'ಅದು', 'ಇದನ್ನು', 'ಇದು', 'அதை', 'இதை', 'அது', 'இது', 'దాన్ని', 'దీన్ని', 'అది', 'ఇది']],
  ['undo', ['अंडू', 'अनडू', 'अन्डू', 'अंडो', 'डिलीट', 'रिमूव', 'हटाओ', 'हटा', 'हटाइए', 'हटा दो', 'मिटाओ', 'मिटा', 'मिटाइए', 'मिटा दो', 'hatao', 'hata do', 'mitao', 'mita do',
    'ಅಂಡು', 'ಅನ್ಡು', 'ಡಿಲೀಟ್', 'ತೆಗೆ', 'ತೆಗೆಯಿರಿ', 'ತೆಗೆದುಹಾಕಿ', 'ತೆಗೆದು ಹಾಕಿ', 'அன்டூ', 'அண்டு', 'அன்டு', 'டிலீட்',
    'అన్డు', 'అండు', 'అన్డూ', 'డిలీట్', 'తీసివేయి', 'తీసేయి', 'తీసెయ్', 'చెరిపివేయి', 'చెరిపేయి']],
  ['redo', ['रीडू', 'रिडू', 'ರೀಡು', 'ರಿಡು', 'ரீடூ', 'రీడూ', 'రిడూ']],
  ['put back', ['वापस लाओ', 'वापस डालो', 'वापस रखो', 'वापस लाइए', 'वापस लगाओ', 'wapas lao', 'vapas lao', 'wapas dalo', 'wapas rakho',
    'ವಾಪಸ್ ಹಾಕಿ', 'ವಾಪಸ್ ಹಾಕು', 'ಮತ್ತೆ ಹಾಕಿ', 'திரும்ப போடு', 'திரும்பப் போடு', 'மீண்டும் போடு', 'திரும்ப சேர்', 'తిరిగి పెట్టు', 'తిరిగి పెట్టండి', 'వెనక్కి పెట్టు', 'మళ్ళీ పెట్టు']],
  ['whole', ['पूरा', 'पूरी', 'पूरे', 'poora', 'pura', 'poori', 'ಪೂರ್ತಿ', 'ಸಂಪೂರ್ಣ', 'முழு', 'முழுப்', 'முழுவதும்', 'మొత్తం', 'పూర్తి']],
  ['put', ['पुट', 'ಪುಟ್', 'புட்', 'పుట్']],
  ['maths', ['गणित', 'मैथ्स', 'मैथ', 'मैथमेटिक्स', 'ganit', 'ಗಣಿತ', 'ಮ್ಯಾಥ್ಸ್', 'ಮ್ಯಾತ್ಸ್', 'ಮ್ಯಾಥ್', 'கணித', 'கணிதம்', 'கணக்கு', 'மேத்ஸ்', 'மேத்', 'మ్యాథ్స్', 'మ్యాథ్', 'గణిత', 'గణితం', 'లెక్కలు']],
  ['mode', ['मोड', 'ಮೋಡ್', 'மோட்', 'மோடு', 'మోడ్']],
  ['text', ['टेक्स्ट', 'ಟೆಕ್ಸ್ಟ್', 'டெக்ஸ்ட்', 'టెక్స్ట్']],
  ['time', ['समय', 'टाइम', 'वक्त', 'samay', 'samaya', 'waqt', 'ಸಮಯ', 'ಟೈಮ್', 'நேரம்', 'டைம்', 'సమయం', 'సమయ', 'టైమ్', 'టైం']],
  ['how much', ['कितना', 'कितनी', 'कितने', 'kitna', 'kitni', 'kitne', 'ಎಷ್ಟು', 'eshtu', 'எவ்வளவு', 'evvalavu', 'ఎంత', 'entha']],
  ['left', ['बचा', 'बची', 'बचे', 'बाकी', 'bacha', 'bachi', 'bache', 'baki', 'baaki', 'लेफ्ट', 'ಉಳಿದಿದೆ', 'ಉಳಿದ', 'ಬಾಕಿ', 'ಲೆಫ್ಟ್', 'இருக்கு', 'இருக்கிறது', 'மீதி', 'மீதம்', 'உள்ளது', 'லெஃப்ட்',
    'ఉంది', 'మిగిలింది', 'మిగిలి', 'మిగిలిన', 'లెఫ్ట్']],
  ['minutes', ['मिनट', 'ಮಿನಿಟ್', 'ನಿಮಿಷ', 'நிமிடம்', 'நிமிஷம்', 'నిమిషాలు', 'నిమిషం']],
  ['help', ['मदद', 'सहायता', 'हेल्प', 'madad', 'sahayata', 'ಸಹಾಯ', 'ಹೆಲ್ಪ್', 'உதவி', 'ஹெல்ப்', 'సహాయం', 'సహాయ', 'హెల్ప్']],
  ['commands', ['कमांड', 'कमांड्स', 'ಕಮಾಂಡ್', 'ಕಮಾಂಡ್‌ಗಳು', 'கமாண்ட்', 'கட்டளைகள்', 'కమాండ్', 'కమాండ్లు']],
  ['start', ['शुरू', 'शुरु', 'स्टार्ट', 'आरंभ', 'प्रारंभ', 'shuru', 'suru', 'ಶುರು', 'ಸ್ಟಾರ್ಟ್', 'ஸ்டார்ட்', 'ஆரம்பி', 'ஆரம்பிக்கலாம்', 'ஆரம்பம்', 'స్టార్ట్', 'మొదలుపెట్టు', 'మొదలుపెట్టండి', 'మొదలు']],
  ['stop', ['स्टॉप', 'बंद', 'चुप', 'chup', 'ಸ್ಟಾಪ್', 'ஸ்டாப்', 'స్టాప్', 'ఆపు', 'ఆపండి']],
  ['finish', ['फिनिश', 'समाप्त', 'खत्म', 'खतम', 'khatam', 'khatm', 'khattam', 'samapt', 'ಫಿನಿಶ್', 'ஃபினிஷ்', 'ఫినిష్', 'అయిపోయింది']],
  ['end', ['एंड', 'ಎಂಡ್', 'எண்ட்', 'ఎండ్']],
  ['submit', ['सबमिट', 'ಸಬ್ಮಿಟ್', 'சப்மிட்', 'సబ్మిట్']],
  ['exam', ['एग्जाम', 'एक्जाम', 'एक्साम', 'इम्तिहान', 'pariksha', 'ಎಕ್ಸಾಮ್', 'ಎಗ್ಸಾಮ್', 'ಎಗ್ಜಾಮ್', 'எக்ஸாம்', 'ఎగ్జామ్', 'ఎక్సామ్']],
  ['test', ['टेस्ट', 'ಟೆಸ್ಟ್', 'டெஸ்ட்', 'టెస్ట్']],
  ['paper', ['पेपर', 'ಪೇಪರ್', 'பேப்பர்', 'పేపర్']],
  ['last', ['आखिरी', 'अंतिम', 'लास्ट', 'aakhri', 'akhri', 'aakhiri', 'ಕೊನೆಯ', 'ಲಾಸ್ಟ್', 'கடைசி', 'லாஸ்ட்', 'చివరి', 'లాస్ట్']],
  ['part', ['हिस्सा', 'हिस्से', 'हिस्सों', 'भाग', 'पार्ट', 'पार्ट्स', 'स्टेप', 'स्टेप्स', 'hissa', 'hisse', 'ಭಾಗ', 'ಭಾಗಗಳು', 'ಭಾಗಗಳನ್ನು', 'ಪಾರ್ಟ್', 'ಸ್ಟೆಪ್', 'பார்ட்', 'ஸ்டெப்', 'భాగం', 'భాగ', 'భాగాలు', 'భాగాలను', 'పార్ట్', 'స్టెప్', 'స్టెప్స్']],
  ['play', ['प्ले', 'चलाओ', 'चलाइए', 'chalao', 'ಪ್ಲೇ', 'ப்ளே', 'ப்ளேய்', 'ప్లే']],
  ['recording', ['रिकॉर्डिंग', 'रिकार्डिंग', 'ರೆಕಾರ್ಡಿಂಗ್', 'ரெக்கார்டிங்', 'ரிக்கார்டிங்', 'రికార్డింగ్']],
  ['number', ['नंबर', 'नम्बर', 'संख्या', 'ನಂಬರ್', 'ಸಂಖ್ಯೆ', 'நம்பர்', 'எண்', 'నంబర్', 'సంఖ్య']],
  ['what', ['क्या', 'ಏನು', 'என்ன', 'ఏమిటి', 'ఏంటి']],
  ['ok', ['ओके', 'ठीक है', 'ठीक', 'theek hai', 'thik hai', 'ಓಕೆ', 'ಸರಿ', 'ஓகே', 'சரி', 'ఓకే', 'సరే']],
  ['yes', ['हां', 'हा', 'जी', 'जी हां', 'हां जी', 'हांजी', 'यस', 'haan', 'haa', 'han', 'haanji', 'hanji', 'ji', 'ಹೌದು', 'ಹೂಂ', 'ಹೂ', 'ಯೆಸ್', 'ಎಸ್',
    'ஆமாம்', 'ஆம்', 'ஆமா', 'எஸ்', 'అవును', 'ఔను', 'అవునండి', 'ఎస్', 'హా']],
  ['no', ['नहीं', 'नही', 'ना', 'नो', 'nahin', 'nahi', 'nai', 'na', 'ಇಲ್ಲ', 'ಬೇಡ', 'ನೋ', 'இல்லை', 'இல்ல', 'வேண்டாம்', 'நோ', 'కాదు', 'లేదు', 'వద్దు', 'నో', 'కాదండి', 'లేదండి']],
];

// Word stems for words with case endings: ಪ್ರಶ್ನೆಗೆ, கேள்வியைப், ప్రశ్నకు, ಅಳಿಸಿ, முடிக்கவும் ...
// Only words in Indian scripts use stems.
const STEM_TABLE: [string, string][] = [
  ['प्रश्न', 'question'], ['ಪ್ರಶ್ನೆ', 'question'], ['கேள்வி', 'question'], ['வினா', 'question'], ['ప్రశ్న', 'question'],
  ['ಉತ್ತರ', 'answer'], ['பதில', 'answer'], ['விடை', 'answer'], ['జవాబ', 'answer'], ['సమాధాన', 'answer'],
  ['परीक्षा', 'exam'], ['ಪರೀಕ್ಷೆ', 'exam'], ['தேர்வ', 'exam'], ['பரீட்சை', 'exam'], ['పరీక్ష', 'exam'],
  ['पढ', 'read'], ['ಓದ', 'read'], ['படி', 'read'], ['చదువ', 'read'], ['చదవ', 'read'],
  ['ಅಳಿಸ', 'undo'], ['அழி', 'undo'], ['நீக்', 'undo'], ['తొలగించ', 'undo'],
  ['ಮುಗಿ', 'finish'], ['முடி', 'finish'], ['ముగి', 'finish'],
  ['ಪ್ರಾರಂಭ', 'start'], ['தொடங்', 'start'], ['ప్రారంభ', 'start'],
  ['ನಿಲ್ಲಿಸ', 'stop'], ['நிறுத்', 'stop'],
  ['பகுதி', 'part'], ['ರೆಕಾರ್ಡ', 'recording'],
];

const CANON = new Map<string, string>();
let MAX_KEY_WORDS = 1;
for (const [canon, keys] of CANON_TABLE) {
  for (const k of keys) {
    const ws = speechWords(k);
    MAX_KEY_WORDS = Math.max(MAX_KEY_WORDS, ws.length);
    CANON.set(ws.join(' '), canon);
  }
}
const STEMS = STEM_TABLE.map(([s, c]) => [fold(s), c] as const).sort((a, b) => b[0].length - a[0].length);

/** Hindi postpositions before "go": "प्रश्न 3 पर जाओ". */
const POSTPOSITIONS = new Set(['पर', 'पे', 'par', 'pe', 'को', 'ko', 'तक']);

function canonWords(ws: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < ws.length; ) {
    let hit = false;
    for (let n = Math.min(MAX_KEY_WORDS, ws.length - i); n >= 1; n--) {
      const v = CANON.get(ws.slice(i, i + n).join(' '));
      if (v !== undefined) {
        out.push(...v.split(' '));
        i += n;
        hit = true;
        break;
      }
    }
    if (hit) continue;
    const w = ws[i++];
    const stem = isIndicWord(w) ? STEMS.find(([s]) => w.startsWith(s)) : undefined;
    out.push(...(stem ? stem[1].split(' ') : [w]));
  }
  return out.filter((w, i) => !(POSTPOSITIONS.has(w) && out[i + 1] === 'go'));
}

// ---------------------------------------------------------------------------
// Polite fillers. Strict mode removes them before it checks the full utterance.

const ANY_FILLERS = new Set(['the', 'my', 'a', 'an', 'this', 'that', 'it', 'please', 'again', 'kindly', 'now', 'just', 'once', 'more', 'plz', 'pls', 'um', 'uh', 'umm', 'hmm']);
const LEAD_FILLERS = [
  'ok', 'okay', 'can you', 'could you', 'would you', 'will you', 'i want to', 'i would like to', 'i d like to', 'i wanna', 'let s', 'lets', 'let us',
  'so', 'hey', 'scribe', 'scribeless', 'command', 'sir', 'madam', 'ma am',
].map((f) => f.split(' '));
const TRAIL_FILLERS = [
  'thanks', 'thank you', 'ok', 'okay', 'karo', 'kariye', 'kijiye', 'kar do', 'kar dijiye', 'karna', 'hai', 'chahiye',
  'करो', 'करिए', 'कीजिए', 'करें', 'कर दो', 'कर दीजिए', 'करना', 'है', 'हैं', 'था', 'चाहिए',
  'ಮಾಡಿ', 'ಮಾಡು', 'ಮಾಡಿರಿ', 'ಬೇಕು', 'பண்ணு', 'பண்ணுங்க', 'பண்ணுங்கள்', 'செய்', 'செய்யுங்கள்', 'வேண்டும்', 'வேணும்',
  'చేయి', 'చేయండి', 'చెయ్యి', 'చెయ్యండి', 'కావాలి', 'అండి',
].map((f) => speechWords(f));

const startsWithSeq = (ws: string[], f: string[]) => f.every((x, i) => ws[i] === x);
const endsWithSeq = (ws: string[], f: string[]) => f.every((x, i) => ws[ws.length - f.length + i] === x);

function stripFillers(canon: string[]): string[] {
  let ws = canon.filter((w) => !ANY_FILLERS.has(w));
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of LEAD_FILLERS) {
      // A bare "ok", "yes" or "no" stays: it is an answer to a yes/no question.
      if (ws.length > f.length && startsWithSeq(ws, f)) {
        ws = ws.slice(f.length);
        changed = true;
      }
    }
    for (const f of TRAIL_FILLERS) {
      if (ws.length > f.length && endsWithSeq(ws, f)) {
        ws = ws.slice(0, ws.length - f.length);
        changed = true;
      }
    }
  }
  return ws;
}

// ---------------------------------------------------------------------------
// Numbers for "go to question N".

function parseNumber(w: string): number | undefined {
  if (/^\d{1,3}$/.test(w)) return Number(w);
  if (w in NUMBER_WORDS) return NUMBER_WORDS[w];
  return parseIndicNumber(w);
}

function questionNumber(words: string[]): number | undefined {
  for (const w of words) {
    if (/^\d{1,3}$/.test(w)) return Number(w);
    if (w in NUMBER_WORDS && w !== 'to' && w !== 'for' && w !== 'too') return NUMBER_WORDS[w];
    const n = parseIndicNumber(w);
    if (n !== undefined) return n;
  }
  // "go to question to" is rare; accept homophones only after "question".
  const qi = words.indexOf('question');
  if (qi >= 0 && words[qi + 1] && words[qi + 1] in NUMBER_WORDS) return NUMBER_WORDS[words[qi + 1]];
  return undefined;
}

// ---------------------------------------------------------------------------
// Strict rules: anchored patterns on the full utterance (canonical words, fillers removed).

const R = (src: string) => new RegExp(`^(?:${src})$`);
const READ = '(?:read|repeat|say|tell)';

const GOTO_PATTERNS = [
  R('(?:(?:go|goto|jump|open|move|take me|switch|show me|show)(?: to)? )?question (?:number )?(\\S+)(?: go| open)?'),
  R('(\\S+) (?:number )?question(?: go| open)?'),
  R('(?:go to|goto|jump to) (?:number )?(\\S+)'),
];

// "Undo" as Whisper often hears it from Indian speakers: "under", "and do", "and undo", "undue".
const UNDO_VERB = '(?:undo|under|undue|undu|andu|un do|on do|and do|and undo|an undo|end undo|delete|remove|erase|scratch|strike|cut|take back)';
const UNIT = '(?:steps?|parts?|lines?|sentences?|bits?|pieces?|things?|times?)';
/** One undo removes at most this many steps. A bigger number removes this many. */
export const MAX_UNDO = 3;
const MULTI_WORDS: Record<string, number> = { twice: 2, double: 2, thrice: 3 };
/**
 * Number words Whisper writes in place of "two", "three" or "four". They count only after "last"
 * or before a unit word ("remove last tree steps"), so "undo for" is not a count.
 */
const HOMOPHONES: Record<string, number> = { to: 2, too: 2, tu: 2, for: 4, tree: 3, free: 3, tri: 3 };

/** "remove the last 3 steps", "undo 3 times", "undo twice", "last two lines delete", "under". */
function matchUndo(s: string): CommandMatch | null {
  // "Undo my answer", "remove the answer", "remove the last answer": the student means the last part they said.
  // The whole answer goes only with "clear" or a word like "whole" or "all" (the clear rule).
  if (R(`${UNDO_VERB}(?: (?:last|previous))?(?: ${UNIT})?|(?:last|previous) ${UNIT} ${UNDO_VERB}|${UNDO_VERB} (?:last|previous) word|${UNDO_VERB}(?: (?:last|previous))? answer(?: ${UNIT})?|answer ${UNDO_VERB}`).test(s)) return { command: 'undo' };
  const m =
    R(`${UNDO_VERB}(?: (?:last|previous))? (\\S+)(?: ${UNIT})?`).exec(s) ??
    R(`(?:last|previous) (\\S+) ${UNIT} ${UNDO_VERB}`).exec(s) ??
    R(`${UNDO_VERB} (\\S+) ${UNIT}(?: (?:back|before))?`).exec(s);
  if (!m) return null;
  const w = m[1];
  // Homophones ("to", "tree") are numbers only before a unit word or after "last": "remove last tree steps".
  const homophone = w in HOMOPHONES;
  const n = MULTI_WORDS[w] ?? (homophone ? (new RegExp(`(?:last|previous) ${w}|${w} ${UNIT}`).test(s) ? HOMOPHONES[w] : undefined) : parseNumber(w));
  if (!n || n < 1) return null;
  return { command: 'undo', count: Math.min(n, MAX_UNDO) };
}

const STRICT_RULES: [Command, RegExp][] = [
  ['yes', R('(?:yes|yeah|yep|yup|ya|yah|ok|okay|sure|correct|confirm|confirmed)(?: (?:yes|ok|okay|sure|finish|end|confirm))?|(?:s|is) right|go ahead')],
  ['no', R('no|nope|nah|cancel|continue|keep going|no no|not now|not yet')],
  ['finish', R('(?:end|and|finish|submit|complete|stop|close)(?: with)? (?:exam|test|paper)|(?:exam|test|paper) (?:finish|end|over|done|submit|stop|complete)|finish|submit|i am done|i m done|im done|(?:i have|i ve|i am) finished(?: (?:exam|test|paper))?')],
  ['start', R('(?:start|begin)(?: (?:exam|test))?|(?:exam|test) start|ready|i am ready|i m ready|im ready')],
  ['read-last', R(`${READ}(?: out)? last(?: part| line| sentence| bit)?|last(?: part| line| sentence)? ${READ}|what was last thing i (?:said|say|wrote)`)],
  ['read-question', R(`${READ}(?: out)?(?: me)? question|question ${READ}|what (?:is|was) question|question what(?: is| was)?|what question|i (?:didn t|did not|couldn t|could not) hear(?: question)?`)],
  ['read-answer', R(`read(?: back| out)?|${READ}(?: out| back)?(?: me)? (?:answer|all|everything|what i wrote|what i have written)|answer ${READ}(?: back)?|${READ}(?: out| back)?(?: me)? (?:whole|full|entire|complete) answer|read answer back|what did i write|what have i written(?: so far)?`)],
  ['play-audio', R('play(?: back)?(?: last)?(?: recording| audio| voice)?|play what i said|(?:recording|audio|voice) play|listen(?: to)? recording')],
  ['redo', R('redo|re do|ree do|restore|put back|bring back|add back|i want back|undo undo|back put|put (?:it |them |all )?back')],
  // "Remove the answer" alone is undo (one part). Deleting the whole answer needs "clear" or "whole", "all", "everything".
  ['clear', R(`(?:clear|wipe)(?: (?:whole|full|entire|complete))?(?: all)?(?: of)? (?:answer|everything|all|all steps|all parts|all lines)|${UNDO_VERB}(?: all)?(?: of)? (?:whole|full|entire|complete) answer|(?:delete|remove|erase|cut)(?: (?:whole|full|entire|complete) answer|(?: (?:whole|full|entire|complete))?(?: all)?(?: of)? (?:everything|all|all steps|all parts|all lines)|(?: all)?(?: of)? (?:whole|full|entire|complete) answer)|clear|clear all|(?:whole|full|entire|complete) answer (?:clear|delete|remove|erase|undo)|(?:everything|all) (?:clear|delete|remove|erase|undo)|answer (?:clear|wipe)|start answer (?:over|again)|rewrite answer|start over`)],
  ['next', R('(?:go(?: to)? )?next(?: question| one| page)?(?: go)?|skip(?: question)?|move on|forward(?: go)?|go forward|question next|(?:move|take me|proceed|go)(?: on)? to next(?: question| one)?|leave question')],
  ['previous', R('(?:go(?: to)? )?previous(?: question| one| page)?(?: go)?|go back|back(?: go)?|last question|question previous|back question|take me back|question before|earlier question|(?:go )?back (?:one|1) question|(?:one|1) question back')],
  // A take that is only "math" (or "start math") opens maths; "end math" closes it.
  // Whisper cuts takes at pauses, so the student's "math ... end math" often comes in separate takes.
  ['math-mode', R('(?:switch to |turn on |go to )?(?:maths?|mathematics|equation)(?: mode(?: on)?| on)|(?:switch|go) to maths?|mode maths?|(?:start |begin |open )?(?:maths?|equation)')],
  ['text-mode', R('(?:switch to |turn on |go to )?(?:text|words?|normal|writing)(?: mode(?: on)?| on)|maths? (?:mode )?off|switch to text|mode text|(?:end|and|in|stop|close|exit|and end) (?:maths?|equation)(?: mode)?|back to (?:words?|text|writing)')],
  ['time', R('how long do i have(?: left)?|what s time|what is time')],
  ['help', R('help(?: me)?|commands|what can i say|show commands|list commands|what are commands|i need help|help commands')],
];

const TIME_WORDS = new Set(['how', 'much', 'many', 'time', 'left', 'remaining', 'remain', 'remains', 'is', 'are', 'there', 'do', 'i', 'have', 'what', 'minutes', 'still', 'check', 'we', 'got', 'tell', 'me']);

const MAX_STRICT_WORDS = 7;

/** Repeat what the app said last: the question, the answer or any other message. */
const REPEAT = R('(?:read|say) (?:it|that) again|come again|pardon(?: me)?|sorry pardon');
const REPEAT_FILLERS = new Set(['please', 'sorry', 'um', 'uh', 'ok', 'okay', 'can', 'could', 'you']);

function matchStrict(ws: string[]): CommandMatch | null {
  if (!ws.length || ws.length > MAX_STRICT_WORDS) return null;
  const s = ws.join(' ');
  for (const re of GOTO_PATTERNS) {
    const m = re.exec(s);
    if (m) {
      const n = parseNumber(m[1]);
      if (n && n > 0) return { command: 'goto', n };
    }
  }
  for (const [command, re] of STRICT_RULES) {
    // "Undo" comes after "redo" and "clear", so "undo undo" and "delete everything" keep their meaning.
    if (command === 'math-mode') {
      const u = matchUndo(s);
      if (u) return u;
    }
    if (re.test(s)) return { command };
  }
  if (ws.every((w) => TIME_WORDS.has(w)) && (ws.includes('time') || ws.includes('minutes'))) return { command: 'time' };
  return null;
}

// ---------------------------------------------------------------------------
// Non-strict keyword rules (Ctrl takes). Checked in order after the strict rules.

function matchKeywords(words: string[]): CommandMatch | null {
  const t = words.join(' ');
  const has = (...ws: string[]) => ws.every((w) => words.includes(w));
  const any = (...ws: string[]) => ws.some((w) => words.includes(w));

  // Whisper often hears "end exam" as "and exam".
  if ((any('end', 'and', 'finish', 'finished', 'submit', 'complete', 'stop') && any('exam', 'test', 'paper')) || t === 'i am done' || t === 'i m done') return { command: 'finish' };
  if (any('go', 'goto', 'jump', 'open', 'switch', 'show') && any('question', 'number')) {
    const n = questionNumber(words);
    if (n) return { command: 'goto', n };
  }
  if (/^question \S+$/.test(t)) {
    const n = questionNumber(words);
    if (n) return { command: 'goto', n };
  }
  // Read commands come before "back", so "read back" is not "go back".
  if (any('read', 'repeat', 'say', 'what') && any('question')) return { command: 'read-question' };
  if (any('read', 'repeat') && any('last', 'latest')) return { command: 'read-last' };
  if ((any('read', 'repeat') && any('answer', 'back', 'all', 'everything', 'written')) || t === 'read') return { command: 'read-answer' };
  if (any('play', 'listen') && any('recording', 'audio', 'voice', 'back', 'it', 'said')) return { command: 'play-audio' };
  if (has('take', 'back') && !any('me')) return { command: 'undo' };
  if (any('redo', 'restore') || has('put', 'back') || has('add', 'back') || has('want', 'back')) return { command: 'redo' };
  if (any('clear', 'wipe') || (any('delete', 'remove', 'erase', 'undo', 'under') && any('everything', 'all', 'whole', 'full', 'entire', 'complete'))) return { command: 'clear' };
  if (any('undo', 'delete', 'remove', 'erase', 'scratch', 'strike', 'under')) {
    const u = matchUndo(stripFillers(words).join(' '));
    return u ?? { command: 'undo' };
  }
  if ((any('exit') && any('math', 'maths', 'equation')) || (has('back', 'to') && any('words', 'word', 'text', 'writing'))) return { command: 'text-mode' };
  if (any('next', 'forward', 'skip')) return { command: 'next' };
  if (any('previous', 'back') || has('last', 'question')) return { command: 'previous' };
  if (any('math', 'maths', 'mathematics', 'equation') && any('mode', 'on')) return { command: 'math-mode' };
  if (any('text', 'words', 'word', 'normal', 'writing') && any('mode', 'on')) return { command: 'text-mode' };
  if (any('start', 'begin') && words.length <= 3) return { command: 'start' };
  if (any('time', 'clock', 'minutes') || has('how', 'long')) return { command: 'time' };
  if (any('help', 'commands', 'options')) return { command: 'help' };
  return null;
}

/**
 * Find the command in a take.
 * Non-strict (Ctrl take): fixed keyword rules, checked in order.
 * Strict (hands-free take): the WHOLE utterance must be a command phrase, after polite fillers are removed.
 * Return null when no rule matches.
 */
export function matchCommand(raw: string, opts?: { strict?: boolean }): CommandMatch | null {
  const ws = speechWords(raw);
  if (!ws.length) return null;
  const canon = canonWords(ws);
  // "Read it again" repeats what the app said last. Check it before fillers go: "it" and "again" are fillers.
  if (REPEAT.test(canon.filter((w) => !REPEAT_FILLERS.has(w)).join(' '))) return { command: 'repeat' };
  const strict = matchSentences(raw) ?? matchStrict(stripFillers(canon)) ?? matchSequence(stripFillers(canon));
  if (strict || opts?.strict) return strict;
  return matchKeywords(canon);
}

// ---------------------------------------------------------------------------
// More than one command in one take. Students repeat a command when they think the app did not hear it
// ("Repeat question. Repeat question."), or say two in a row ("Remove that. Remove the answer.").
// The take is a command only when EVERY piece is a command. The app runs the first one only:
// a repeat must not undo two parts, and the student hears what happened before saying more.

/** At most this many commands in one take. */
const MAX_SEQUENCE = 3;
/** "yes", "no" and "start" are answers too ("Yes. No."). They never join a sequence. */
const NOT_IN_SEQUENCE = new Set<Command>(['yes', 'no', 'start']);

function strictPiece(ws: string[]): CommandMatch | null {
  const m = matchStrict(stripFillers(ws));
  return m && !NOT_IN_SEQUENCE.has(m.command) ? m : null;
}

/** Whisper writes a full stop between the commands: "Undo. Undo." Each sentence must be a command. */
function matchSentences(raw: string): CommandMatch | null {
  const sentences = raw.split(/[.!?।]+/).map((x) => canonWords(speechWords(x))).filter((x) => x.length);
  if (sentences.length < 2 || sentences.length > MAX_SEQUENCE) return null;
  const ms = sentences.map(strictPiece);
  return ms.every(Boolean) ? ms[0] : null;
}

/** No full stops: "repeat question repeat question". Find a split where every piece is a command. */
function matchSequence(ws: string[]): CommandMatch | null {
  if (ws.length < 2 || ws.length > MAX_SEQUENCE * MAX_STRICT_WORDS) return null;
  const split = (from: number, left: number): CommandMatch | null => {
    if (left === 0) return null;
    for (let end = Math.min(ws.length, from + MAX_STRICT_WORDS); end > from; end--) {
      const m = strictPiece(ws.slice(from, end));
      if (!m) continue;
      if (end === ws.length || split(end, left - 1)) return m;
    }
    return null;
  };
  // The whole take as one command was checked before this, so a match here has two or more pieces.
  return split(0, MAX_SEQUENCE);
}

/**
 * The question number in a reply to "Which question do you want to go to?".
 * Accepts "go to question 3", "question three", "3", "three", or the number in an Indian language.
 * Only for that reply: a plain number in an answer is never read as a command.
 */
export function spokenQuestionNumber(raw: string): number | undefined {
  const m = matchCommand(raw);
  if (m?.command === 'goto') return m.n;
  const ws = speechWords(raw);
  if (!ws.length || ws.length > 4) return undefined;
  return questionNumber(canonWords(ws));
}

/** Spoken list of commands, for help and the guide. */
export function commandHelpText(lang: Lang = 'en'): string {
  if (lang === 'en') return COMMANDS.map((c) => `Say "${c.say}". ${c.does}`).join(' ');
  const say = COMMAND_SAY[lang];
  const phrases = COMMANDS.map((c) => say[c.command]).filter(Boolean);
  return `${msg(lang, 'commandsList')} ${phrases.join(', ')}. ${msg(lang, 'englishAlso')}`;
}
