// Languages and spoken messages. The app speaks these texts to the student.
// English follows ASD-STE100: short sentences, one instruction in each sentence, simple words.
// Indian-language texts use a simple spoken register. English loanwords stay where people use them.

import { isIndicWord, speechWords } from './indic';

export type Lang = 'en' | 'hi' | 'kn' | 'ta' | 'te';

export interface LangInfo {
  code: Lang;
  /** English name. */
  name: string;
  /** Name in its own script. */
  native: string;
  /** Tag for speech synthesis. */
  bcp47: string;
  /** Language code for Whisper. */
  whisper: string;
}

export const LANGS: LangInfo[] = [
  { code: 'en', name: 'English', native: 'English', bcp47: 'en-IN', whisper: 'en' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', bcp47: 'hi-IN', whisper: 'hi' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', bcp47: 'kn-IN', whisper: 'kn' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்', bcp47: 'ta-IN', whisper: 'ta' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు', bcp47: 'te-IN', whisper: 'te' },
];

export function langInfo(l: Lang): LangInfo {
  return LANGS.find((x) => x.code === l) ?? LANGS[0];
}

const EN = {
  welcome: 'Welcome to Scribeless. I help you write your exam by speaking. You do not need the keyboard.',
  loading: 'Please wait. I am loading the voice. The first time, this takes one or two minutes.',
  loadingProgress: 'Still loading. {pct} percent.',
  ready: 'The voice is ready.',
  askLanguage: 'Which language do you want to use? Say English, Hindi, Kannada, Tamil, or Telugu.',
  languageSet: 'You chose {lang}.',
  askName: 'Spell your name. Say one letter at a time. Say "space" between two names.',
  confirmName: 'I heard {letters}. Your name is {name}. Is that correct? Say yes or no.',
  askNameAgain: 'I did not hear letters. Please spell your name again. Say one letter at a time.',
  askCandidate: 'Say your roll number. Say one character at a time. Use digits and letters.',
  confirmCandidate: 'I heard {code}. Is that correct? Say yes or no.',
  noNumber: 'I did not hear the characters. Please say your roll number again, one character at a time.',
  sayYesOrNo: 'Please say yes or no.',
  thanks: 'Thank you, {name}.',
  greetStudent: 'Hello {name}. Your roll number is {code}. {time}',
  goodMorning: 'Good morning.',
  goodAfternoon: 'Good afternoon.',
  goodEvening: 'Good evening.',
  guideOffer: 'Do you want a short guide on how to use the app? Say yes or no.',
  guideHow:
    'Here is how it works. I read each question to you. Then you speak your answer. When you stop speaking, I write your words. Then I read them back to you. I do not change your words.',
  guideCommands:
    'To control the app, say a command. For example: next question, previous question, read the question, read my answer, undo, how much time, or finish exam.',
  guideFix: 'If I write something wrong, say undo. Then say it again.',
  guideMaths: 'For maths, say math before the maths, and end math after it. For example: math x squared plus 2 end math.',
  guidePracticeAnswer: 'Let us practise. Say any short sentence.',
  guidePracticeCommand: 'Good. Now say a command. For example, say: read my answer.',
  guideHeardCommand: 'Good. You said the command: {cmd}.',
  guideDone: 'The guide is finished.',
  examIntro: 'The exam is {title}. It has {n} questions. You have {min} minutes. Say start when you are ready.',
  sayStart: 'Say start when you are ready.',
  timerStarted: 'The timer has started.',
  questionIntro: 'Question {n} of {total}.',
  marks: '{marks} marks.',
  oneMark: '1 mark.',
  speakAnswer: 'Speak your answer.',
  mcqPrompt: 'Say the letter or the option itself. For example, say option A.',
  confirmNext: 'Are you happy with this answer? Shall we go to the next question? Say yes or no.',
  sayAgain: 'OK. Say your answer again.',
  stayHere: 'OK. We stay on this question.',
  optionsAre: 'The options are:',
  tfPrompt: 'Say true or false.',
  wrote: 'I wrote:',
  chose: 'You chose option {letter}: {option}.',
  choseTF: 'You chose {value}.',
  trueWord: 'true',
  falseWord: 'false',
  noSpeech: 'I did not hear you. Please speak again.',
  notUnderstood: 'I did not understand. Please say it again.',
  removed: 'I removed: {text}',
  removedMany: 'I removed the last {n} parts.',
  nowEnds: 'Your answer now ends with: {text}',
  putBackMany: 'I put back {n} parts.',
  confirmClear: 'Do you want to delete the full answer to this question? Say yes or no.',
  cleared: 'I deleted the answer. Say "put back" to get it back.',
  keptAnswer: 'OK. I did not delete it.',
  nothingToRemove: 'There is nothing to remove.',
  putBack: 'I put it back.',
  noAnswerYet: 'This question has no answer yet.',
  yourAnswer: 'Your answer is:',
  lastQuestion: 'This is the last question. Say finish exam when you are done.',
  firstQuestion: 'This is the first question.',
  noSuchQuestion: 'There is no question {n}.',
  timeLeft: '{min} minutes left.',
  fiveMinutes: 'Five minutes left.',
  timeUp: 'Time is up. Your answers are saved.',
  confirmFinish: 'Do you want to finish the exam? {answered} of {total} questions have answers. Say yes or no.',
  finished: 'The exam is finished. Your answers are saved. Thank you, and good luck.',
  continueExam: 'OK. We continue.',
  paused: 'Paused. Say resume to continue.',
  resumed: 'I am listening again.',
  help:
    'You can say: next question, previous question, go to question 3, read the question, read my answer, undo, put back, how much time, pause, or finish exam. Anything else you say is written in your answer.',
  mathMode: 'Maths mode. All that you say is written as maths. Say "end maths" to stop.',
  textMode: 'Text mode.',
  sttFailed: 'Speech recognition failed. Please try again.',
  answeredCount: 'You answered {answered} of {total} questions. The invigilator can now download the answer sheet.',
  micBlocked: 'The microphone is not available. Ask the invigilator to allow the microphone, then try again.',
  saySpeak: 'I am listening.',
  yesWord: 'yes',
  noWord: 'no',
  commandsList: 'You can say these commands:',
  micDenied: 'I cannot use the microphone. The browser blocked it. Please ask the invigilator to allow the microphone. Your answers are saved. I will wait.',
  micMissing: 'I cannot find a microphone. Please ask the invigilator to connect one. Your answers are saved. I will wait.',
  micBusy: 'Another program is using the microphone. Please ask the invigilator to close it. Your answers are saved. I will wait.',
  micLost: 'The microphone is disconnected. Your answers are saved. Please ask the invigilator to connect it again. I will wait.',
  micBack: 'The microphone works again. You can continue.',
  micFallback: 'I am now using a different microphone.',
  welcomeBack: 'Welcome back. Your answers are saved. You are on question {n} of {total}.',
  recovering: 'You were speaking when the page closed. I am writing that part from the saved recording.',
  englishAlso: 'English commands also work.',
};

export type MsgKey = keyof typeof EN;

const HI: Record<MsgKey, string> = {
  welcome: 'स्क्राइबलेस में आपका स्वागत है। यहाँ आप बोलकर अपनी परीक्षा लिख सकते हैं। कीबोर्ड की ज़रूरत नहीं है।',
  loading: 'कृपया रुकिए। आवाज़ लोड हो रही है। पहली बार इसमें एक या दो मिनट लगते हैं।',
  loadingProgress: 'अभी लोड हो रहा है। {pct} प्रतिशत।',
  ready: 'आवाज़ तैयार है।',
  askLanguage: 'आप कौन सी भाषा इस्तेमाल करना चाहते हैं? बोलिए: इंग्लिश, हिंदी, कन्नड़, तमिल या तेलुगु।',
  languageSet: 'आपने {lang} चुनी है।',
  askName: 'अपने नाम की स्पेलिंग बोलिए। एक बार में एक अक्षर बोलिए। दो नामों के बीच "स्पेस" बोलिए।',
  confirmName: 'मैंने सुना {letters}। आपका नाम {name} है। क्या यह सही है? हाँ या नहीं बोलिए।',
  askNameAgain: 'मुझे अक्षर सुनाई नहीं दिए। कृपया अपने नाम की स्पेलिंग फिर से बोलिए। एक बार में एक अक्षर बोलिए।',
  askCandidate: 'अपना रोल नंबर बोलिए। एक बार में एक अंक या अक्षर बोलिए।',
  confirmCandidate: 'मैंने सुना {code}। क्या यह सही है? हाँ या नहीं बोलिए।',
  noNumber: 'मुझे अंक या अक्षर सुनाई नहीं दिए। कृपया अपना रोल नंबर फिर से बोलिए। एक बार में एक अंक या अक्षर बोलिए।',
  sayYesOrNo: 'कृपया हाँ या नहीं बोलिए।',
  thanks: 'धन्यवाद, {name}।',
  greetStudent: 'नमस्ते {name}। आपका रोल नंबर है {code}। {time}',
  goodMorning: 'सुप्रभात।',
  goodAfternoon: 'शुभ दोपहर।',
  goodEvening: 'शुभ संध्या।',
  guideOffer: 'क्या आप ऐप चलाने का छोटा सा तरीका सुनना चाहते हैं? हाँ या नहीं बोलिए।',
  guideHow:
    'यह ऐसे काम करता है। हर प्रश्न आपको पढ़कर सुनाया जाएगा। फिर आप अपना उत्तर बोलिए। जब आप बोलना बंद करेंगे, आपके शब्द लिख दिए जाएँगे। फिर वे आपको पढ़कर सुनाए जाएँगे। आपके शब्द बदले नहीं जाते।',
  guideCommands:
    'ऐप चलाने के लिए कोई कमांड बोलिए। जैसे: अगला प्रश्न, पिछला प्रश्न, प्रश्न पढ़ो, उत्तर पढ़ो, हटाओ, कितना समय बचा है, या परीक्षा खत्म करो। इंग्लिश कमांड भी चलते हैं।',
  guideFix: 'अगर कुछ गलत लिखा जाए, तो हटाओ बोलिए। फिर उसे दोबारा बोलिए।',
  guideMaths: 'गणित के लिए, पहले मैथ बोलिए। गणित के बाद एंड मैथ बोलिए। जैसे: मैथ x स्क्वेयर्ड प्लस 2 एंड मैथ।',
  guidePracticeAnswer: 'चलिए अभ्यास करते हैं। कोई भी छोटा वाक्य बोलिए।',
  guidePracticeCommand: 'बहुत अच्छा। अब एक कमांड बोलिए। जैसे, बोलिए: उत्तर पढ़ो।',
  guideHeardCommand: 'बहुत अच्छा। आपने कमांड बोला: {cmd}।',
  guideDone: 'गाइड खत्म हुई।',
  examIntro: 'परीक्षा है: {title}। इसमें {n} प्रश्न हैं। आपके पास {min} मिनट हैं। तैयार हों तो शुरू बोलिए।',
  sayStart: 'तैयार हों तो शुरू बोलिए।',
  timerStarted: 'समय शुरू हो गया है।',
  questionIntro: '{total} में से प्रश्न {n}।',
  marks: '{marks} अंक।',
  oneMark: 'एक अंक।',
  speakAnswer: 'अपना उत्तर बोलिए।',
  mcqPrompt: 'अपने विकल्प का अक्षर या विकल्प ही बोलिए। जैसे, ऑप्शन ए बोलिए।',
  confirmNext: 'क्या आप इस उत्तर से खुश हैं? क्या हम अगले प्रश्न पर चलें? हाँ या नहीं बोलिए।',
  sayAgain: 'ठीक है। अपना उत्तर फिर से बोलिए।',
  stayHere: 'ठीक है। हम इसी प्रश्न पर रहते हैं।',
  optionsAre: 'विकल्प हैं:',
  tfPrompt: 'सही या गलत बोलिए।',
  wrote: 'मैंने लिखा:',
  chose: 'आपने विकल्प {letter} चुना: {option}।',
  choseTF: 'आपने चुना: {value}।',
  trueWord: 'सही',
  falseWord: 'गलत',
  noSpeech: 'मुझे आपकी आवाज़ सुनाई नहीं दी। कृपया फिर से बोलिए।',
  notUnderstood: 'मुझे समझ नहीं आया। कृपया फिर से बोलिए।',
  removed: 'मैंने हटाया: {text}',
  removedMany: 'मैंने आखिरी {n} हिस्से हटा दिए।',
  nowEnds: 'अब आपका उत्तर इस पर खत्म होता है: {text}',
  putBackMany: 'मैंने {n} हिस्से वापस लगा दिए।',
  confirmClear: 'क्या आप इस प्रश्न का पूरा उत्तर हटाना चाहते हैं? हाँ या नहीं बोलिए।',
  cleared: 'मैंने उत्तर हटा दिया। वापस लाने के लिए "वापस लाओ" बोलिए।',
  keptAnswer: 'ठीक है। मैंने कुछ नहीं हटाया।',
  nothingToRemove: 'हटाने के लिए कुछ नहीं है।',
  putBack: 'मैंने उसे वापस लगा दिया।',
  noAnswerYet: 'इस प्रश्न का अभी कोई उत्तर नहीं है।',
  yourAnswer: 'आपका उत्तर है:',
  lastQuestion: 'यह आखिरी प्रश्न है। काम पूरा हो जाए तो परीक्षा खत्म करो बोलिए।',
  firstQuestion: 'यह पहला प्रश्न है।',
  noSuchQuestion: 'प्रश्न {n} नहीं है।',
  timeLeft: '{min} मिनट बचे हैं।',
  fiveMinutes: 'पाँच मिनट बचे हैं।',
  timeUp: 'समय खत्म हो गया। आपके उत्तर सेव हो गए हैं।',
  confirmFinish: 'क्या आप परीक्षा खत्म करना चाहते हैं? {total} में से {answered} प्रश्नों के उत्तर हैं। हाँ या नहीं बोलिए।',
  finished: 'परीक्षा खत्म हुई। आपके उत्तर सेव हो गए हैं। धन्यवाद, और शुभकामनाएँ।',
  continueExam: 'ठीक है। हम आगे चलते हैं।',
  paused: 'परीक्षा रुकी हुई है। आगे चलने के लिए जारी रखो बोलिए।',
  resumed: 'अब आप फिर से बोल सकते हैं।',
  help:
    'आप ये बोल सकते हैं: अगला प्रश्न, पिछला प्रश्न, प्रश्न 3 पर जाओ, प्रश्न पढ़ो, उत्तर पढ़ो, हटाओ, वापस लाओ, कितना समय बचा है, पॉज़, या परीक्षा खत्म करो। इंग्लिश कमांड भी चलते हैं। बाकी जो भी आप बोलेंगे, वह आपके उत्तर में लिखा जाएगा।',
  mathMode: 'गणित मोड। आप जो भी बोलेंगे, वह गणित की तरह लिखा जाएगा।',
  textMode: 'टेक्स्ट मोड।',
  sttFailed: 'आवाज़ पहचानने में दिक्कत हुई। कृपया फिर से कोशिश कीजिए।',
  answeredCount: 'आपने {total} में से {answered} प्रश्नों के उत्तर दिए। अब निरीक्षक उत्तर पुस्तिका डाउनलोड कर सकते हैं।',
  micBlocked: 'माइक्रोफ़ोन नहीं मिल रहा। निरीक्षक से माइक्रोफ़ोन की अनुमति देने को कहिए, फिर से कोशिश कीजिए।',
  saySpeak: 'अब बोलिए।',
  yesWord: 'हाँ',
  noWord: 'नहीं',
  commandsList: 'आप ये कमांड बोल सकते हैं:',
  micDenied: 'ब्राउज़र ने माइक्रोफ़ोन रोक दिया है। कृपया निरीक्षक से माइक्रोफ़ोन की अनुमति देने को कहिए। आपके उत्तर सुरक्षित हैं। माइक्रोफ़ोन चलते ही परीक्षा आगे चलेगी।',
  micMissing: 'कोई माइक्रोफ़ोन नहीं मिला। कृपया निरीक्षक से माइक्रोफ़ोन लगाने को कहिए। आपके उत्तर सुरक्षित हैं। माइक्रोफ़ोन चलते ही परीक्षा आगे चलेगी।',
  micBusy: 'कोई दूसरा प्रोग्राम माइक्रोफ़ोन इस्तेमाल कर रहा है। कृपया निरीक्षक से उसे बंद करने को कहिए। आपके उत्तर सुरक्षित हैं।',
  micLost: 'माइक्रोफ़ोन निकल गया है। आपके उत्तर सुरक्षित हैं। कृपया निरीक्षक से उसे फिर से लगाने को कहिए। माइक्रोफ़ोन चलते ही परीक्षा आगे चलेगी।',
  micBack: 'माइक्रोफ़ोन फिर से चल रहा है। आप आगे बोल सकते हैं।',
  micFallback: 'अब दूसरा माइक्रोफ़ोन इस्तेमाल हो रहा है।',
  welcomeBack: 'फिर से स्वागत है। आपके उत्तर सुरक्षित हैं। आप {total} में से प्रश्न {n} पर हैं।',
  recovering: 'पेज बंद होते समय आप बोल रहे थे। वह हिस्सा सेव की गई रिकॉर्डिंग से लिखा जा रहा है।',
  englishAlso: 'इंग्लिश कमांड भी चलते हैं।',
};

const KN: Record<MsgKey, string> = {
  welcome: 'ಸ್ಕ್ರೈಬ್‌ಲೆಸ್‌ಗೆ ಸ್ವಾಗತ. ಮಾತನಾಡಿ ಪರೀಕ್ಷೆ ಬರೆಯಲು ನಾನು ಸಹಾಯ ಮಾಡುತ್ತೇನೆ. ನಿಮಗೆ ಕೀಬೋರ್ಡ್ ಬೇಕಾಗಿಲ್ಲ.',
  loading: 'ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಕಾಯಿರಿ. ನಾನು ಧ್ವನಿಯನ್ನು ಲೋಡ್ ಮಾಡುತ್ತಿದ್ದೇನೆ. ಮೊದಲ ಬಾರಿ ಇದಕ್ಕೆ ಒಂದು ಅಥವಾ ಎರಡು ನಿಮಿಷ ಬೇಕು.',
  loadingProgress: 'ಇನ್ನೂ ಲೋಡ್ ಆಗುತ್ತಿದೆ. {pct} ಪ್ರತಿಶತ.',
  ready: 'ಧ್ವನಿ ಸಿದ್ಧವಾಗಿದೆ.',
  askLanguage: 'ನೀವು ಯಾವ ಭಾಷೆ ಬಳಸಲು ಬಯಸುತ್ತೀರಿ? ಇಂಗ್ಲಿಷ್, ಹಿಂದಿ, ಕನ್ನಡ, ತಮಿಳು ಅಥವಾ ತೆಲುಗು ಎಂದು ಹೇಳಿ.',
  languageSet: 'ನೀವು {lang} ಆಯ್ಕೆ ಮಾಡಿದ್ದೀರಿ.',
  askName: 'ನಿಮ್ಮ ಹೆಸರಿನ ಸ್ಪೆಲ್ಲಿಂಗ್ ಹೇಳಿ. ಒಂದು ಸಲಕ್ಕೆ ಒಂದು ಅಕ್ಷರ ಹೇಳಿ. ಎರಡು ಹೆಸರುಗಳ ನಡುವೆ "ಸ್ಪೇಸ್" ಎಂದು ಹೇಳಿ.',
  confirmName: 'ನನಗೆ {letters} ಎಂದು ಕೇಳಿಸಿತು. ನಿಮ್ಮ ಹೆಸರು {name}. ಇದು ಸರಿಯೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.',
  askNameAgain: 'ನನಗೆ ಅಕ್ಷರಗಳು ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಹೆಸರಿನ ಸ್ಪೆಲ್ಲಿಂಗ್ ಮತ್ತೆ ಹೇಳಿ. ಒಂದು ಸಲಕ್ಕೆ ಒಂದು ಅಕ್ಷರ ಹೇಳಿ.',
  askCandidate: 'ನಿಮ್ಮ ರೋಲ್ ನಂಬರ್ ಹೇಳಿ. ಒಂದು ಸಲಕ್ಕೆ ಒಂದು ಅಂಕಿ ಅಥವಾ ಅಕ್ಷರ ಹೇಳಿ.',
  confirmCandidate: 'ನನಗೆ {code} ಎಂದು ಕೇಳಿಸಿತು. ಇದು ಸರಿಯೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.',
  noNumber: 'ನನಗೆ ಅಂಕಿ ಅಥವಾ ಅಕ್ಷರ ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ರೋಲ್ ನಂಬರ್ ಮತ್ತೆ ಹೇಳಿ. ಒಂದು ಸಲಕ್ಕೆ ಒಂದು ಅಂಕಿ ಅಥವಾ ಅಕ್ಷರ ಹೇಳಿ.',
  sayYesOrNo: 'ದಯವಿಟ್ಟು ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.',
  thanks: 'ಧನ್ಯವಾದ, {name}.',
  greetStudent: 'ನಮಸ್ಕಾರ {name}. ನಿಮ್ಮ ರೋಲ್ ನಂಬರ್ {code}. {time}',
  goodMorning: 'ಶುಭೋದಯ.',
  goodAfternoon: 'ಶುಭ ಮಧ್ಯಾಹ್ನ.',
  goodEvening: 'ಶುಭ ಸಂಜೆ.',
  guideOffer: 'ಆ್ಯಪ್ ಹೇಗೆ ಬಳಸುವುದು ಎಂದು ಒಂದು ಚಿಕ್ಕ ಮಾರ್ಗದರ್ಶನ ಬೇಕೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.',
  guideHow:
    'ಇದು ಹೀಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ. ನಾನು ಪ್ರತಿ ಪ್ರಶ್ನೆಯನ್ನು ಓದುತ್ತೇನೆ. ನಂತರ ನೀವು ನಿಮ್ಮ ಉತ್ತರ ಹೇಳಿ. ನೀವು ಮಾತು ನಿಲ್ಲಿಸಿದಾಗ, ನಾನು ನಿಮ್ಮ ಮಾತುಗಳನ್ನು ಬರೆಯುತ್ತೇನೆ. ನಂತರ ಅವುಗಳನ್ನು ಓದಿ ಹೇಳುತ್ತೇನೆ. ನಾನು ನಿಮ್ಮ ಮಾತುಗಳನ್ನು ಬದಲಾಯಿಸುವುದಿಲ್ಲ.',
  guideCommands:
    'ಆ್ಯಪ್ ನಡೆಸಲು ಒಂದು ಕಮಾಂಡ್ ಹೇಳಿ. ಉದಾಹರಣೆಗೆ: ಮುಂದಿನ ಪ್ರಶ್ನೆ, ಹಿಂದಿನ ಪ್ರಶ್ನೆ, ಪ್ರಶ್ನೆ ಓದಿ, ಉತ್ತರ ಓದಿ, ಅಳಿಸಿ, ಎಷ್ಟು ಸಮಯ ಉಳಿದಿದೆ, ಅಥವಾ ಪರೀಕ್ಷೆ ಮುಗಿಸಿ. ಇಂಗ್ಲಿಷ್ ಕಮಾಂಡ್‌ಗಳೂ ಕೆಲಸ ಮಾಡುತ್ತವೆ.',
  guideFix: 'ನಾನು ಏನಾದರೂ ತಪ್ಪು ಬರೆದರೆ, ಅಳಿಸಿ ಎಂದು ಹೇಳಿ. ನಂತರ ಅದನ್ನು ಮತ್ತೆ ಹೇಳಿ.',
  guideMaths: 'ಗಣಿತಕ್ಕಾಗಿ, ಮೊದಲು ಮ್ಯಾಥ್ ಎಂದು ಹೇಳಿ. ಗಣಿತದ ನಂತರ ಎಂಡ್ ಮ್ಯಾಥ್ ಎಂದು ಹೇಳಿ. ಉದಾಹರಣೆಗೆ: ಮ್ಯಾಥ್ x ಸ್ಕ್ವೇರ್ಡ್ ಪ್ಲಸ್ 2 ಎಂಡ್ ಮ್ಯಾಥ್.',
  guidePracticeAnswer: 'ಅಭ್ಯಾಸ ಮಾಡೋಣ. ಯಾವುದಾದರೂ ಒಂದು ಚಿಕ್ಕ ವಾಕ್ಯ ಹೇಳಿ.',
  guidePracticeCommand: 'ಒಳ್ಳೆಯದು. ಈಗ ಒಂದು ಕಮಾಂಡ್ ಹೇಳಿ. ಉದಾಹರಣೆಗೆ, ಉತ್ತರ ಓದಿ ಎಂದು ಹೇಳಿ.',
  guideHeardCommand: 'ಒಳ್ಳೆಯದು. ನೀವು ಹೇಳಿದ ಕಮಾಂಡ್: {cmd}.',
  guideDone: 'ಮಾರ್ಗದರ್ಶನ ಮುಗಿಯಿತು.',
  examIntro: 'ಪರೀಕ್ಷೆ: {title}. ಇದರಲ್ಲಿ {n} ಪ್ರಶ್ನೆಗಳಿವೆ. ನಿಮಗೆ {min} ನಿಮಿಷ ಸಮಯವಿದೆ. ನೀವು ಸಿದ್ಧರಾದಾಗ ಶುರು ಎಂದು ಹೇಳಿ.',
  sayStart: 'ನೀವು ಸಿದ್ಧರಾದಾಗ ಶುರು ಎಂದು ಹೇಳಿ.',
  timerStarted: 'ಸಮಯ ಶುರುವಾಗಿದೆ.',
  questionIntro: 'ಒಟ್ಟು {total} ಪ್ರಶ್ನೆಗಳಲ್ಲಿ ಪ್ರಶ್ನೆ {n}.',
  marks: '{marks} ಅಂಕಗಳು.',
  oneMark: 'ಒಂದು ಅಂಕ.',
  speakAnswer: 'ನಿಮ್ಮ ಉತ್ತರ ಹೇಳಿ.',
  mcqPrompt: 'ನಿಮ್ಮ ಆಯ್ಕೆಯ ಅಕ್ಷರ ಅಥವಾ ಆಯ್ಕೆಯನ್ನೇ ಹೇಳಿ. ಉದಾಹರಣೆಗೆ, ಆಪ್ಷನ್ ಎ ಎಂದು ಹೇಳಿ.',
  confirmNext: 'ಈ ಉತ್ತರ ಸರಿಯೇ? ಮುಂದಿನ ಪ್ರಶ್ನೆಗೆ ಹೋಗೋಣವೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.',
  sayAgain: 'ಸರಿ. ನಿಮ್ಮ ಉತ್ತರವನ್ನು ಮತ್ತೆ ಹೇಳಿ.',
  stayHere: 'ಸರಿ. ನಾವು ಇದೇ ಪ್ರಶ್ನೆಯಲ್ಲಿ ಇರುತ್ತೇವೆ.',
  optionsAre: 'ಆಯ್ಕೆಗಳು ಇವು:',
  tfPrompt: 'ಸರಿ ಅಥವಾ ತಪ್ಪು ಎಂದು ಹೇಳಿ.',
  wrote: 'ನಾನು ಬರೆದದ್ದು:',
  chose: 'ನೀವು ಆಪ್ಷನ್ {letter} ಆಯ್ಕೆ ಮಾಡಿದ್ದೀರಿ: {option}.',
  choseTF: 'ನೀವು {value} ಎಂದು ಆಯ್ಕೆ ಮಾಡಿದ್ದೀರಿ.',
  trueWord: 'ಸರಿ',
  falseWord: 'ತಪ್ಪು',
  noSpeech: 'ನನಗೆ ನಿಮ್ಮ ಮಾತು ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಹೇಳಿ.',
  notUnderstood: 'ನನಗೆ ಅರ್ಥವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಹೇಳಿ.',
  removed: 'ನಾನು ಅಳಿಸಿದ್ದು: {text}',
  removedMany: 'ನಾನು ಕೊನೆಯ {n} ಭಾಗಗಳನ್ನು ಅಳಿಸಿದೆ.',
  nowEnds: 'ಈಗ ನಿಮ್ಮ ಉತ್ತರ ಇದರಿಂದ ಮುಗಿಯುತ್ತದೆ: {text}',
  putBackMany: 'ನಾನು {n} ಭಾಗಗಳನ್ನು ವಾಪಸ್ ಹಾಕಿದೆ.',
  confirmClear: 'ಈ ಪ್ರಶ್ನೆಯ ಪೂರ್ತಿ ಉತ್ತರವನ್ನು ಅಳಿಸಬೇಕೆ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.',
  cleared: 'ನಾನು ಉತ್ತರವನ್ನು ಅಳಿಸಿದೆ. ವಾಪಸ್ ಪಡೆಯಲು "ವಾಪಸ್ ಹಾಕಿ" ಎಂದು ಹೇಳಿ.',
  keptAnswer: 'ಸರಿ. ನಾನು ಏನನ್ನೂ ಅಳಿಸಲಿಲ್ಲ.',
  nothingToRemove: 'ಅಳಿಸಲು ಏನೂ ಇಲ್ಲ.',
  putBack: 'ನಾನು ಅದನ್ನು ವಾಪಸ್ ಹಾಕಿದ್ದೇನೆ.',
  noAnswerYet: 'ಈ ಪ್ರಶ್ನೆಗೆ ಇನ್ನೂ ಉತ್ತರ ಇಲ್ಲ.',
  yourAnswer: 'ನಿಮ್ಮ ಉತ್ತರ:',
  lastQuestion: 'ಇದು ಕೊನೆಯ ಪ್ರಶ್ನೆ. ಮುಗಿದಾಗ ಪರೀಕ್ಷೆ ಮುಗಿಸಿ ಎಂದು ಹೇಳಿ.',
  firstQuestion: 'ಇದು ಮೊದಲ ಪ್ರಶ್ನೆ.',
  noSuchQuestion: 'ಪ್ರಶ್ನೆ {n} ಇಲ್ಲ.',
  timeLeft: '{min} ನಿಮಿಷ ಉಳಿದಿದೆ.',
  fiveMinutes: 'ಐದು ನಿಮಿಷ ಉಳಿದಿದೆ.',
  timeUp: 'ಸಮಯ ಮುಗಿಯಿತು. ನಿಮ್ಮ ಉತ್ತರಗಳು ಸೇವ್ ಆಗಿವೆ.',
  confirmFinish: 'ನೀವು ಪರೀಕ್ಷೆ ಮುಗಿಸಲು ಬಯಸುತ್ತೀರಾ? {total} ಪ್ರಶ್ನೆಗಳಲ್ಲಿ {answered} ಪ್ರಶ್ನೆಗಳಿಗೆ ಉತ್ತರ ಇದೆ. ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.',
  finished: 'ಪರೀಕ್ಷೆ ಮುಗಿಯಿತು. ನಿಮ್ಮ ಉತ್ತರಗಳು ಸೇವ್ ಆಗಿವೆ. ಧನ್ಯವಾದ, ಶುಭವಾಗಲಿ.',
  continueExam: 'ಸರಿ. ಮುಂದುವರಿಯೋಣ.',
  paused: 'ವಿರಾಮ. ಮುಂದುವರಿಯಲು ಮುಂದುವರಿಸಿ ಎಂದು ಹೇಳಿ.',
  resumed: 'ನಾನು ಮತ್ತೆ ಕೇಳುತ್ತಿದ್ದೇನೆ.',
  help:
    'ನೀವು ಹೀಗೆ ಹೇಳಬಹುದು: ಮುಂದಿನ ಪ್ರಶ್ನೆ, ಹಿಂದಿನ ಪ್ರಶ್ನೆ, ಪ್ರಶ್ನೆ 3, ಪ್ರಶ್ನೆ ಓದಿ, ಉತ್ತರ ಓದಿ, ಅಳಿಸಿ, ವಾಪಸ್ ಹಾಕಿ, ಎಷ್ಟು ಸಮಯ ಉಳಿದಿದೆ, ವಿರಾಮ, ಅಥವಾ ಪರೀಕ್ಷೆ ಮುಗಿಸಿ. ಇಂಗ್ಲಿಷ್ ಕಮಾಂಡ್‌ಗಳೂ ಕೆಲಸ ಮಾಡುತ್ತವೆ. ಬೇರೆ ಏನು ಹೇಳಿದರೂ ಅದನ್ನು ನಿಮ್ಮ ಉತ್ತರದಲ್ಲಿ ಬರೆಯಲಾಗುತ್ತದೆ.',
  mathMode: 'ಗಣಿತ ಮೋಡ್. ನೀವು ಹೇಳುವುದೆಲ್ಲ ಗಣಿತವಾಗಿ ಬರೆಯಲಾಗುತ್ತದೆ.',
  textMode: 'ಟೆಕ್ಸ್ಟ್ ಮೋಡ್.',
  sttFailed: 'ಮಾತನ್ನು ಗುರುತಿಸಲು ಆಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
  answeredCount: 'ನೀವು {total} ಪ್ರಶ್ನೆಗಳಲ್ಲಿ {answered} ಪ್ರಶ್ನೆಗಳಿಗೆ ಉತ್ತರಿಸಿದ್ದೀರಿ. ಈಗ ಮೇಲ್ವಿಚಾರಕರು ಉತ್ತರ ಪತ್ರಿಕೆಯನ್ನು ಡೌನ್‌ಲೋಡ್ ಮಾಡಬಹುದು.',
  micBlocked: 'ಮೈಕ್ರೊಫೋನ್ ಸಿಗುತ್ತಿಲ್ಲ. ಮೈಕ್ರೊಫೋನ್‌ಗೆ ಅನುಮತಿ ನೀಡಲು ಮೇಲ್ವಿಚಾರಕರನ್ನು ಕೇಳಿ, ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
  saySpeak: 'ನಾನು ಕೇಳುತ್ತಿದ್ದೇನೆ.',
  yesWord: 'ಹೌದು',
  noWord: 'ಇಲ್ಲ',
  commandsList: 'ನೀವು ಈ ಕಮಾಂಡ್‌ಗಳನ್ನು ಹೇಳಬಹುದು:',
  micDenied: 'ಬ್ರೌಸರ್ ಮೈಕ್ರೋಫೋನ್ ಅನ್ನು ತಡೆದಿದೆ. ದಯವಿಟ್ಟು ಮೈಕ್ರೋಫೋನ್‌ಗೆ ಅನುಮತಿ ಕೊಡಲು ಮೇಲ್ವಿಚಾರಕರಿಗೆ ಹೇಳಿ. ನಿಮ್ಮ ಉತ್ತರಗಳು ಸುರಕ್ಷಿತವಾಗಿವೆ. ಮೈಕ್ರೋಫೋನ್ ಕೆಲಸ ಮಾಡಿದ ತಕ್ಷಣ ಪರೀಕ್ಷೆ ಮುಂದುವರಿಯುತ್ತದೆ.',
  micMissing: 'ಮೈಕ್ರೋಫೋನ್ ಸಿಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮೈಕ್ರೋಫೋನ್ ಹಾಕಲು ಮೇಲ್ವಿಚಾರಕರಿಗೆ ಹೇಳಿ. ನಿಮ್ಮ ಉತ್ತರಗಳು ಸುರಕ್ಷಿತವಾಗಿವೆ. ಮೈಕ್ರೋಫೋನ್ ಕೆಲಸ ಮಾಡಿದ ತಕ್ಷಣ ಪರೀಕ್ಷೆ ಮುಂದುವರಿಯುತ್ತದೆ.',
  micBusy: 'ಬೇರೆ ಪ್ರೋಗ್ರಾಂ ಮೈಕ್ರೋಫೋನ್ ಬಳಸುತ್ತಿದೆ. ದಯವಿಟ್ಟು ಅದನ್ನು ಮುಚ್ಚಲು ಮೇಲ್ವಿಚಾರಕರಿಗೆ ಹೇಳಿ. ನಿಮ್ಮ ಉತ್ತರಗಳು ಸುರಕ್ಷಿತವಾಗಿವೆ.',
  micLost: 'ಮೈಕ್ರೋಫೋನ್ ಸಂಪರ್ಕ ತಪ್ಪಿದೆ. ನಿಮ್ಮ ಉತ್ತರಗಳು ಸುರಕ್ಷಿತವಾಗಿವೆ. ದಯವಿಟ್ಟು ಅದನ್ನು ಮತ್ತೆ ಹಾಕಲು ಮೇಲ್ವಿಚಾರಕರಿಗೆ ಹೇಳಿ. ಮೈಕ್ರೋಫೋನ್ ಕೆಲಸ ಮಾಡಿದ ತಕ್ಷಣ ಪರೀಕ್ಷೆ ಮುಂದುವರಿಯುತ್ತದೆ.',
  micBack: 'ಮೈಕ್ರೋಫೋನ್ ಮತ್ತೆ ಕೆಲಸ ಮಾಡುತ್ತಿದೆ. ನೀವು ಮುಂದುವರಿಸಬಹುದು.',
  micFallback: 'ಈಗ ಬೇರೆ ಮೈಕ್ರೋಫೋನ್ ಬಳಕೆಯಲ್ಲಿದೆ.',
  welcomeBack: 'ಮತ್ತೆ ಸ್ವಾಗತ. ನಿಮ್ಮ ಉತ್ತರಗಳು ಸುರಕ್ಷಿತವಾಗಿವೆ. ನೀವು {total} ರಲ್ಲಿ ಪ್ರಶ್ನೆ {n} ರಲ್ಲಿ ಇದ್ದೀರಿ.',
  recovering: 'ಪೇಜ್ ಮುಚ್ಚಿದಾಗ ನೀವು ಮಾತನಾಡುತ್ತಿದ್ದಿರಿ. ಉಳಿಸಿದ ರೆಕಾರ್ಡಿಂಗ್‌ನಿಂದ ಆ ಭಾಗವನ್ನು ಬರೆಯಲಾಗುತ್ತಿದೆ.',
  englishAlso: 'ಇಂಗ್ಲಿಷ್ ಕಮಾಂಡ್‌ಗಳೂ ಕೆಲಸ ಮಾಡುತ್ತವೆ.',
};

const TA: Record<MsgKey, string> = {
  welcome: 'ஸ்கிரைப்லெஸ்-க்கு வரவேற்கிறோம். பேசியே தேர்வு எழுத நான் உதவுகிறேன். கீபோர்டு தேவையில்லை.',
  loading: 'தயவுசெய்து காத்திருங்கள். குரலை ஏற்றுகிறேன். முதல் முறை இதற்கு ஒன்று அல்லது இரண்டு நிமிடங்கள் ஆகும்.',
  loadingProgress: 'இன்னும் ஏற்றுகிறது. {pct} சதவீதம்.',
  ready: 'குரல் தயாராக உள்ளது.',
  askLanguage: 'எந்த மொழியைப் பயன்படுத்த விரும்புகிறீர்கள்? இங்கிலீஷ், இந்தி, கன்னடம், தமிழ், அல்லது தெலுங்கு என்று சொல்லுங்கள்.',
  languageSet: 'நீங்கள் {lang} தேர்ந்தெடுத்தீர்கள்.',
  askName: 'உங்கள் பெயரின் ஸ்பெல்லிங்கைச் சொல்லுங்கள். ஒரு நேரத்தில் ஒரு எழுத்து சொல்லுங்கள். இரண்டு பெயர்களுக்கு நடுவில் "ஸ்பேஸ்" என்று சொல்லுங்கள்.',
  confirmName: 'நான் கேட்டது {letters}. உங்கள் பெயர் {name}. இது சரியா? ஆமாம் அல்லது இல்லை என்று சொல்லுங்கள்.',
  askNameAgain: 'எனக்கு எழுத்துகள் கேட்கவில்லை. தயவுசெய்து உங்கள் பெயரின் ஸ்பெல்லிங்கை மீண்டும் சொல்லுங்கள். ஒரு நேரத்தில் ஒரு எழுத்து சொல்லுங்கள்.',
  askCandidate: 'உங்கள் ரோல் நம்பரைச் சொல்லுங்கள். ஒரு நேரத்தில் ஒரு எண் அல்லது எழுத்து சொல்லுங்கள்.',
  confirmCandidate: 'நான் கேட்டது {code}. இது சரியா? ஆமாம் அல்லது இல்லை என்று சொல்லுங்கள்.',
  noNumber: 'எனக்கு எண் அல்லது எழுத்து கேட்கவில்லை. தயவுசெய்து உங்கள் ரோல் நம்பரை மீண்டும் சொல்லுங்கள். ஒரு நேரத்தில் ஒரு எண் அல்லது எழுத்து சொல்லுங்கள்.',
  sayYesOrNo: 'தயவுசெய்து ஆமாம் அல்லது இல்லை என்று சொல்லுங்கள்.',
  thanks: 'நன்றி, {name}.',
  greetStudent: '{name}, உங்கள் பதிவு எண் {code}. {time}',
  goodMorning: 'காலை வணக்கம்.',
  goodAfternoon: 'மதிய வணக்கம்.',
  goodEvening: 'மாலை வணக்கம்.',
  guideOffer: 'ஆப்பை எப்படிப் பயன்படுத்துவது என்று ஒரு சிறிய வழிகாட்டல் வேண்டுமா? ஆமாம் அல்லது இல்லை என்று சொல்லுங்கள்.',
  guideHow:
    'இது இப்படி வேலை செய்யும். நான் ஒவ்வொரு கேள்வியையும் படிப்பேன். பிறகு நீங்கள் உங்கள் பதிலைச் சொல்லுங்கள். நீங்கள் பேசி முடித்ததும், உங்கள் வார்த்தைகளை நான் எழுதுவேன். பிறகு அவற்றை உங்களுக்குப் படித்துக் காட்டுவேன். உங்கள் வார்த்தைகளை நான் மாற்ற மாட்டேன்.',
  guideCommands:
    'ஆப்பைக் கட்டுப்படுத்த ஒரு கட்டளை சொல்லுங்கள். உதாரணமாக: அடுத்த கேள்வி, முந்தைய கேள்வி, கேள்வியைப் படி, பதிலைப் படி, அழி, எவ்வளவு நேரம் இருக்கு, அல்லது தேர்வை முடி. இங்கிலீஷ் கட்டளைகளும் வேலை செய்யும்.',
  guideFix: 'நான் ஏதாவது தவறாக எழுதினால், அழி என்று சொல்லுங்கள். பிறகு மீண்டும் சொல்லுங்கள்.',
  guideMaths: 'கணக்குக்கு, முதலில் மேத் என்று சொல்லுங்கள். கணக்கு முடிந்ததும் எண்ட் மேத் என்று சொல்லுங்கள். உதாரணமாக: மேத் x ஸ்கொயர்ட் பிளஸ் 2 எண்ட் மேத்.',
  guidePracticeAnswer: 'பயிற்சி செய்வோம். ஏதாவது ஒரு சிறிய வாக்கியம் சொல்லுங்கள்.',
  guidePracticeCommand: 'நல்லது. இப்போது ஒரு கட்டளை சொல்லுங்கள். உதாரணமாக, பதிலைப் படி என்று சொல்லுங்கள்.',
  guideHeardCommand: 'நல்லது. நீங்கள் சொன்ன கட்டளை: {cmd}.',
  guideDone: 'வழிகாட்டல் முடிந்தது.',
  examIntro: 'தேர்வு: {title}. இதில் {n} கேள்விகள் உள்ளன. உங்களுக்கு {min} நிமிடங்கள் உள்ளன. தயாரானதும் தொடங்கு என்று சொல்லுங்கள்.',
  sayStart: 'தயாரானதும் தொடங்கு என்று சொல்லுங்கள்.',
  timerStarted: 'நேரம் தொடங்கிவிட்டது.',
  questionIntro: '{total} கேள்விகளில் கேள்வி {n}.',
  marks: '{marks} மதிப்பெண்கள்.',
  oneMark: 'ஒரு மதிப்பெண்.',
  speakAnswer: 'உங்கள் பதிலைச் சொல்லுங்கள்.',
  mcqPrompt: 'நீங்கள் தேர்ந்தெடுக்கும் எழுத்தையோ பதிலையோ சொல்லுங்கள். உதாரணமாக, ஆப்ஷன் ஏ என்று சொல்லுங்கள்.',
  confirmNext: 'இந்தப் பதில் சரியா? அடுத்த கேள்விக்குப் போகலாமா? ஆமாம் அல்லது இல்லை என்று சொல்லுங்கள்.',
  sayAgain: 'சரி. உங்கள் பதிலை மீண்டும் சொல்லுங்கள்.',
  stayHere: 'சரி. இதே கேள்வியில் இருக்கிறோம்.',
  optionsAre: 'ஆப்ஷன்கள் இவை:',
  tfPrompt: 'சரி அல்லது தவறு என்று சொல்லுங்கள்.',
  wrote: 'நான் எழுதியது:',
  chose: 'நீங்கள் ஆப்ஷன் {letter} தேர்ந்தெடுத்தீர்கள்: {option}.',
  choseTF: 'நீங்கள் {value} என்று தேர்ந்தெடுத்தீர்கள்.',
  trueWord: 'சரி',
  falseWord: 'தவறு',
  noSpeech: 'எனக்கு உங்கள் குரல் கேட்கவில்லை. தயவுசெய்து மீண்டும் பேசுங்கள்.',
  notUnderstood: 'எனக்குப் புரியவில்லை. தயவுசெய்து மீண்டும் சொல்லுங்கள்.',
  removed: 'நான் அழித்தது: {text}',
  removedMany: 'கடைசி {n} பகுதிகளை அழித்தேன்.',
  nowEnds: 'இப்போது உங்கள் பதில் இதோடு முடிகிறது: {text}',
  putBackMany: '{n} பகுதிகளைத் திரும்பப் போட்டேன்.',
  confirmClear: 'இந்தக் கேள்விக்கான முழுப் பதிலையும் அழிக்கவா? ஆமாம் அல்லது இல்லை என்று சொல்லுங்கள்.',
  cleared: 'பதிலை அழித்தேன். திரும்பப் பெற "திரும்பப் போடு" என்று சொல்லுங்கள்.',
  keptAnswer: 'சரி. எதையும் அழிக்கவில்லை.',
  nothingToRemove: 'அழிக்க எதுவும் இல்லை.',
  putBack: 'அதைத் திரும்பப் போட்டுவிட்டேன்.',
  noAnswerYet: 'இந்தக் கேள்விக்கு இன்னும் பதில் இல்லை.',
  yourAnswer: 'உங்கள் பதில்:',
  lastQuestion: 'இது கடைசி கேள்வி. முடிந்ததும் தேர்வை முடி என்று சொல்லுங்கள்.',
  firstQuestion: 'இது முதல் கேள்வி.',
  noSuchQuestion: 'கேள்வி {n} இல்லை.',
  timeLeft: '{min} நிமிடங்கள் உள்ளன.',
  fiveMinutes: 'ஐந்து நிமிடங்கள் உள்ளன.',
  timeUp: 'நேரம் முடிந்தது. உங்கள் பதில்கள் சேமிக்கப்பட்டன.',
  confirmFinish: 'தேர்வை முடிக்க விரும்புகிறீர்களா? {total} கேள்விகளில் {answered} கேள்விகளுக்குப் பதில் உள்ளது. ஆமாம் அல்லது இல்லை என்று சொல்லுங்கள்.',
  finished: 'தேர்வு முடிந்தது. உங்கள் பதில்கள் சேமிக்கப்பட்டன. நன்றி, வாழ்த்துகள்.',
  continueExam: 'சரி. தொடர்வோம்.',
  paused: 'இடைநிறுத்தப்பட்டது. தொடர, தொடரவும் என்று சொல்லுங்கள்.',
  resumed: 'நான் மீண்டும் கேட்கிறேன்.',
  help:
    'நீங்கள் சொல்லலாம்: அடுத்த கேள்வி, முந்தைய கேள்வி, கேள்வி 3, கேள்வியைப் படி, பதிலைப் படி, அழி, திரும்பப் போடு, எவ்வளவு நேரம் இருக்கு, இடைநிறுத்து, அல்லது தேர்வை முடி. இங்கிலீஷ் கட்டளைகளும் வேலை செய்யும். நீங்கள் சொல்லும் மற்றவை எல்லாம் உங்கள் பதிலில் எழுதப்படும்.',
  mathMode: 'கணித மோட். நீங்கள் சொல்வது எல்லாம் கணக்காக எழுதப்படும்.',
  textMode: 'டெக்ஸ்ட் மோட்.',
  sttFailed: 'குரலை அடையாளம் காண முடியவில்லை. தயவுசெய்து மீண்டும் முயற்சி செய்யுங்கள்.',
  answeredCount: 'நீங்கள் {total} கேள்விகளில் {answered} கேள்விகளுக்கு பதில் அளித்தீர்கள். இப்போது கண்காணிப்பாளர் விடைத்தாளைப் பதிவிறக்கலாம்.',
  micBlocked: 'மைக்ரோஃபோன் கிடைக்கவில்லை. மைக்ரோஃபோனை அனுமதிக்க கண்காணிப்பாளரிடம் கேளுங்கள், பிறகு மீண்டும் முயற்சி செய்யுங்கள்.',
  saySpeak: 'நான் கேட்கிறேன்.',
  yesWord: 'ஆமாம்',
  noWord: 'இல்லை',
  commandsList: 'நீங்கள் இந்தக் கட்டளைகளைச் சொல்லலாம்:',
  micDenied: 'பிரவுசர் மைக்ரோஃபோனைத் தடுத்துவிட்டது. மைக்ரோஃபோனுக்கு அனுமதி தர கண்காணிப்பாளரிடம் சொல்லுங்கள். உங்கள் பதில்கள் பாதுகாப்பாக உள்ளன. மைக்ரோஃபோன் வேலை செய்தவுடன் தேர்வு தொடரும்.',
  micMissing: 'மைக்ரோஃபோன் கிடைக்கவில்லை. மைக்ரோஃபோனை இணைக்க கண்காணிப்பாளரிடம் சொல்லுங்கள். உங்கள் பதில்கள் பாதுகாப்பாக உள்ளன. மைக்ரோஃபோன் வேலை செய்தவுடன் தேர்வு தொடரும்.',
  micBusy: 'வேறு ஒரு புரோகிராம் மைக்ரோஃபோனைப் பயன்படுத்துகிறது. அதை மூட கண்காணிப்பாளரிடம் சொல்லுங்கள். உங்கள் பதில்கள் பாதுகாப்பாக உள்ளன.',
  micLost: 'மைக்ரோஃபோன் துண்டிக்கப்பட்டது. உங்கள் பதில்கள் பாதுகாப்பாக உள்ளன. அதை மீண்டும் இணைக்க கண்காணிப்பாளரிடம் சொல்லுங்கள். மைக்ரோஃபோன் வேலை செய்தவுடன் தேர்வு தொடரும்.',
  micBack: 'மைக்ரோஃபோன் மீண்டும் வேலை செய்கிறது. நீங்கள் தொடரலாம்.',
  micFallback: 'இப்போது வேறு மைக்ரோஃபோன் பயன்பாட்டில் உள்ளது.',
  welcomeBack: 'மீண்டும் வருக. உங்கள் பதில்கள் பாதுகாப்பாக உள்ளன. நீங்கள் {total} கேள்விகளில் கேள்வி {n} இல் இருக்கிறீர்கள்.',
  recovering: 'பக்கம் மூடியபோது நீங்கள் பேசிக்கொண்டிருந்தீர்கள். சேமித்த பதிவிலிருந்து அந்தப் பகுதி எழுதப்படுகிறது.',
  englishAlso: 'இங்கிலீஷ் கட்டளைகளும் வேலை செய்யும்.',
};

const TE: Record<MsgKey, string> = {
  welcome: 'స్క్రైబ్‌లెస్‌కు స్వాగతం. మాట్లాడి పరీక్ష రాయడానికి నేను సహాయం చేస్తాను. మీకు కీబోర్డ్ అవసరం లేదు.',
  loading: 'దయచేసి కొంచెం ఆగండి. నేను వాయిస్‌ను లోడ్ చేస్తున్నాను. మొదటిసారి దీనికి ఒకటి లేదా రెండు నిమిషాలు పడుతుంది.',
  loadingProgress: 'ఇంకా లోడ్ అవుతోంది. {pct} శాతం.',
  ready: 'వాయిస్ సిద్ధంగా ఉంది.',
  askLanguage: 'మీరు ఏ భాష వాడాలనుకుంటున్నారు? ఇంగ్లీష్, హిందీ, కన్నడ, తమిళం, లేదా తెలుగు అని చెప్పండి.',
  languageSet: 'మీరు {lang} ఎంచుకున్నారు.',
  askName: 'మీ పేరు స్పెల్లింగ్ చెప్పండి. ఒకసారికి ఒక అక్షరం చెప్పండి. రెండు పేర్ల మధ్య "స్పేస్" అని చెప్పండి.',
  confirmName: 'నాకు {letters} అని వినిపించింది. మీ పేరు {name}. ఇది సరైనదేనా? అవును లేదా కాదు అని చెప్పండి.',
  askNameAgain: 'నాకు అక్షరాలు వినిపించలేదు. దయచేసి మీ పేరు స్పెల్లింగ్ మళ్ళీ చెప్పండి. ఒకసారికి ఒక అక్షరం చెప్పండి.',
  askCandidate: 'మీ రోల్ నంబర్ చెప్పండి. ఒకసారికి ఒక అంకె లేదా అక్షరం చెప్పండి.',
  confirmCandidate: 'నాకు {code} అని వినిపించింది. ఇది సరైనదేనా? అవును లేదా కాదు అని చెప్పండి.',
  noNumber: 'నాకు అంకె లేదా అక్షరం వినిపించలేదు. దయచేసి మీ రోల్ నంబర్ మళ్ళీ చెప్పండి. ఒకసారికి ఒక అంకె లేదా అక్షరం చెప్పండి.',
  sayYesOrNo: 'దయచేసి అవును లేదా కాదు అని చెప్పండి.',
  thanks: 'ధన్యవాదాలు, {name}.',
  greetStudent: 'నమస్కారం {name}. మీ రోల్ నంబర్ {code}. {time}',
  goodMorning: 'శుభోదయం.',
  goodAfternoon: 'శుభ మధ్యాహ్నం.',
  goodEvening: 'శుభ సాయంత్రం.',
  guideOffer: 'యాప్ ఎలా వాడాలో చిన్న గైడ్ కావాలా? అవును లేదా కాదు అని చెప్పండి.',
  guideHow:
    'ఇది ఇలా పనిచేస్తుంది. నేను ప్రతి ప్రశ్నను చదివి వినిపిస్తాను. తర్వాత మీరు మీ జవాబు చెప్పండి. మీరు మాట్లాడటం ఆపినప్పుడు, నేను మీ మాటలు రాస్తాను. తర్వాత వాటిని మీకు చదివి వినిపిస్తాను. నేను మీ మాటలు మార్చను.',
  guideCommands:
    'యాప్‌ను నడపడానికి ఒక కమాండ్ చెప్పండి. ఉదాహరణకు: తదుపరి ప్రశ్న, మునుపటి ప్రశ్న, ప్రశ్న చదువు, జవాబు చదువు, తొలగించు, ఎంత సమయం ఉంది, లేదా పరీక్ష ముగించు. ఇంగ్లీష్ కమాండ్‌లు కూడా పనిచేస్తాయి.',
  guideFix: 'నేను ఏదైనా తప్పుగా రాస్తే, తొలగించు అని చెప్పండి. తర్వాత మళ్ళీ చెప్పండి.',
  guideMaths: 'లెక్కల కోసం, ముందు మ్యాథ్ అని చెప్పండి. లెక్క తర్వాత ఎండ్ మ్యాథ్ అని చెప్పండి. ఉదాహరణకు: మ్యాథ్ x స్క్వేర్డ్ ప్లస్ 2 ఎండ్ మ్యాథ్.',
  guidePracticeAnswer: 'ప్రాక్టీస్ చేద్దాం. ఏదైనా ఒక చిన్న వాక్యం చెప్పండి.',
  guidePracticeCommand: 'బాగుంది. ఇప్పుడు ఒక కమాండ్ చెప్పండి. ఉదాహరణకు, జవాబు చదువు అని చెప్పండి.',
  guideHeardCommand: 'బాగుంది. మీరు చెప్పిన కమాండ్: {cmd}.',
  guideDone: 'గైడ్ పూర్తయింది.',
  examIntro: 'పరీక్ష: {title}. ఇందులో {n} ప్రశ్నలు ఉన్నాయి. మీకు {min} నిమిషాలు ఉన్నాయి. మీరు సిద్ధమైనప్పుడు ప్రారంభించు అని చెప్పండి.',
  sayStart: 'మీరు సిద్ధమైనప్పుడు ప్రారంభించు అని చెప్పండి.',
  timerStarted: 'సమయం మొదలైంది.',
  questionIntro: 'మొత్తం {total} ప్రశ్నలలో ప్రశ్న {n}.',
  marks: '{marks} మార్కులు.',
  oneMark: 'ఒక మార్కు.',
  speakAnswer: 'మీ జవాబు చెప్పండి.',
  mcqPrompt: 'మీరు ఎంచుకునే అక్షరం లేదా జవాబు చెప్పండి. ఉదాహరణకు, ఆప్షన్ ఎ అని చెప్పండి.',
  confirmNext: 'ఈ జవాబు సరేనా? తదుపరి ప్రశ్నకు వెళ్దామా? అవును లేదా కాదు అని చెప్పండి.',
  sayAgain: 'సరే. మీ జవాబు మళ్ళీ చెప్పండి.',
  stayHere: 'సరే. ఇదే ప్రశ్నలో ఉంటాం.',
  optionsAre: 'ఆప్షన్లు ఇవి:',
  tfPrompt: 'ఒప్పు లేదా తప్పు అని చెప్పండి.',
  wrote: 'నేను రాసింది:',
  chose: 'మీరు ఆప్షన్ {letter} ఎంచుకున్నారు: {option}.',
  choseTF: 'మీరు {value} అని ఎంచుకున్నారు.',
  trueWord: 'ఒప్పు',
  falseWord: 'తప్పు',
  noSpeech: 'నాకు మీ మాట వినిపించలేదు. దయచేసి మళ్ళీ మాట్లాడండి.',
  notUnderstood: 'నాకు అర్థం కాలేదు. దయచేసి మళ్ళీ చెప్పండి.',
  removed: 'నేను తొలగించింది: {text}',
  removedMany: 'చివరి {n} భాగాలను తొలగించాను.',
  nowEnds: 'ఇప్పుడు మీ జవాబు దీనితో ముగుస్తుంది: {text}',
  putBackMany: '{n} భాగాలను తిరిగి పెట్టాను.',
  confirmClear: 'ఈ ప్రశ్నకు మొత్తం జవాబు తొలగించాలా? అవును లేదా కాదు అని చెప్పండి.',
  cleared: 'జవాబు తొలగించాను. తిరిగి పొందడానికి "తిరిగి పెట్టు" అని చెప్పండి.',
  keptAnswer: 'సరే. ఏమీ తొలగించలేదు.',
  nothingToRemove: 'తొలగించడానికి ఏమీ లేదు.',
  putBack: 'దాన్ని తిరిగి పెట్టాను.',
  noAnswerYet: 'ఈ ప్రశ్నకు ఇంకా జవాబు లేదు.',
  yourAnswer: 'మీ జవాబు:',
  lastQuestion: 'ఇది చివరి ప్రశ్న. పూర్తయ్యాక పరీక్ష ముగించు అని చెప్పండి.',
  firstQuestion: 'ఇది మొదటి ప్రశ్న.',
  noSuchQuestion: 'ప్రశ్న {n} లేదు.',
  timeLeft: '{min} నిమిషాలు మిగిలి ఉన్నాయి.',
  fiveMinutes: 'ఐదు నిమిషాలు మిగిలి ఉన్నాయి.',
  timeUp: 'సమయం అయిపోయింది. మీ జవాబులు సేవ్ అయ్యాయి.',
  confirmFinish: 'మీరు పరీక్ష ముగించాలనుకుంటున్నారా? {total} ప్రశ్నల్లో {answered} ప్రశ్నలకు జవాబులు ఉన్నాయి. అవును లేదా కాదు అని చెప్పండి.',
  finished: 'పరీక్ష ముగిసింది. మీ జవాబులు సేవ్ అయ్యాయి. ధన్యవాదాలు, శుభాకాంక్షలు.',
  continueExam: 'సరే. కొనసాగిద్దాం.',
  paused: 'ఆపాము. కొనసాగడానికి కొనసాగించు అని చెప్పండి.',
  resumed: 'నేను మళ్ళీ వింటున్నాను.',
  help:
    'మీరు ఇలా చెప్పవచ్చు: తదుపరి ప్రశ్న, మునుపటి ప్రశ్న, ప్రశ్న 3, ప్రశ్న చదువు, జవాబు చదువు, తొలగించు, తిరిగి పెట్టు, ఎంత సమయం ఉంది, విరామం, లేదా పరీక్ష ముగించు. ఇంగ్లీష్ కమాండ్‌లు కూడా పనిచేస్తాయి. మీరు చెప్పే మిగతావన్నీ మీ జవాబులో రాయబడతాయి.',
  mathMode: 'గణిత మోడ్. మీరు చెప్పేదంతా లెక్కగా రాయబడుతుంది.',
  textMode: 'టెక్స్ట్ మోడ్.',
  sttFailed: 'మాటను గుర్తించడం కుదరలేదు. దయచేసి మళ్ళీ ప్రయత్నించండి.',
  answeredCount: 'మీరు {total} ప్రశ్నలలో {answered} ప్రశ్నలకు సమాధానం ఇచ్చారు. ఇప్పుడు పర్యవేక్షకులు జవాబు పత్రాన్ని డౌన్‌లోడ్ చేయవచ్చు.',
  micBlocked: 'మైక్రోఫోన్ అందుబాటులో లేదు. మైక్రోఫోన్‌కు అనుమతి ఇవ్వమని పర్యవేక్షకులను అడగండి, తర్వాత మళ్ళీ ప్రయత్నించండి.',
  saySpeak: 'నేను వింటున్నాను.',
  yesWord: 'అవును',
  noWord: 'కాదు',
  commandsList: 'మీరు ఈ కమాండ్‌లు చెప్పవచ్చు:',
  micDenied: 'బ్రౌజర్ మైక్రోఫోన్‌ను ఆపేసింది. మైక్రోఫోన్‌కు అనుమతి ఇవ్వమని పర్యవేక్షకుడికి చెప్పండి. మీ సమాధానాలు భద్రంగా ఉన్నాయి. మైక్రోఫోన్ పనిచేసిన వెంటనే పరీక్ష కొనసాగుతుంది.',
  micMissing: 'మైక్రోఫోన్ కనిపించలేదు. మైక్రోఫోన్ పెట్టమని పర్యవేక్షకుడికి చెప్పండి. మీ సమాధానాలు భద్రంగా ఉన్నాయి. మైక్రోఫోన్ పనిచేసిన వెంటనే పరీక్ష కొనసాగుతుంది.',
  micBusy: 'వేరే ప్రోగ్రామ్ మైక్రోఫోన్‌ను వాడుతోంది. దాన్ని మూసేయమని పర్యవేక్షకుడికి చెప్పండి. మీ సమాధానాలు భద్రంగా ఉన్నాయి.',
  micLost: 'మైక్రోఫోన్ కనెక్షన్ పోయింది. మీ సమాధానాలు భద్రంగా ఉన్నాయి. దాన్ని మళ్ళీ పెట్టమని పర్యవేక్షకుడికి చెప్పండి. మైక్రోఫోన్ పనిచేసిన వెంటనే పరీక్ష కొనసాగుతుంది.',
  micBack: 'మైక్రోఫోన్ మళ్ళీ పనిచేస్తోంది. మీరు కొనసాగించవచ్చు.',
  micFallback: 'ఇప్పుడు వేరే మైక్రోఫోన్ వాడుతున్నాము.',
  welcomeBack: 'మళ్ళీ స్వాగతం. మీ సమాధానాలు భద్రంగా ఉన్నాయి. మీరు {total} లో ప్రశ్న {n} లో ఉన్నారు.',
  recovering: 'పేజీ మూసినప్పుడు మీరు మాట్లాడుతున్నారు. సేవ్ చేసిన రికార్డింగ్ నుంచి ఆ భాగం రాస్తున్నాము.',
  englishAlso: 'ఇంగ్లీష్ కమాండ్‌లు కూడా పనిచేస్తాయి.',
};

/** All message tables. Exported for tests. */
export const MESSAGES: Record<Lang, Partial<Record<MsgKey, string>>> = { en: EN, hi: HI, kn: KN, ta: TA, te: TE };

/** Good morning before noon, good afternoon until 4 pm, then good evening. */
export const timeOfDay = (d: Date): MsgKey => (d.getHours() < 12 ? 'goodMorning' : d.getHours() < 16 ? 'goodAfternoon' : 'goodEvening');

/** The message in that language, with {var} parts filled in. Falls back to English. */
export function t(lang: Lang, key: MsgKey, vars?: Record<string, string | number>): string {
  const text = MESSAGES[lang]?.[key] ?? EN[key] ?? key;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

// Names of each language as students say them, and as Whisper writes them.
const LANG_WORDS: [Lang, string[]][] = [
  ['kn', ['kannada', 'kannad', 'kanada', 'canada', 'kannda', 'kanad', 'kannadam', 'ಕನ್ನಡ', 'कन्नड', 'கன்னட', 'కన్నడ']],
  ['ta', ['tamil', 'thamizh', 'tamizh', 'thamil', 'tamel', 'tamul', 'tameel', 'தமிழ', 'तमिल', 'ತಮಿಳು', 'ತಮಿಳ', 'తమిళ']],
  ['te', ['telugu', 'telegu', 'telgu', 'thelugu', 'telagu', 'telungu', 'teluga', 'తెలుగు', 'तेलुगु', 'तेलगु', 'ತೆಲುಗು', 'தெலுங்கு']],
  ['hi', ['hindi', 'hindee', 'hindhi', 'hendi', 'हिंदी', 'हिन्दी', 'ಹಿಂದಿ', 'இந்தி', 'ஹிந்தி', 'హిందీ', 'హింది']],
  ['en', ['english', 'inglish', 'englis', 'angrezi', 'angreji', 'angrezee', 'अंग्रेजी', 'इंग्लिश', 'ಇಂಗ್ಲಿಷ್', 'ಇಂಗ್ಲೀಷ್', 'ಆಂಗ್ಲ', 'ஆங்கில', 'இங்கிலீஷ்', 'ఇంగ్లీష్', 'ఇంగ్లిష్', 'ఆంగ్ల']],
];
const LANG_KEYS: [Lang, string][] = LANG_WORDS.flatMap(([l, ws]) => ws.map((w) => [l, speechWords(w)[0]] as [Lang, string]));

/** Find a language name in a spoken reply ("Hindi", "हिंदी में", "Kannada please", "Canada"). Null when none. */
export function matchLanguage(raw: string): Lang | null {
  for (const w of speechWords(raw)) {
    // Tamil "இந்தியா" (India) is not "இந்தி" (Hindi). "இந்தியில்" (in Hindi) is.
    if (w.startsWith('இந்திய') && !w.startsWith('இந்தியில')) continue;
    for (const [l, k] of LANG_KEYS) {
      if (w === k) return l;
      // Allow case endings: "ಕನ್ನಡದಲ್ಲಿ", "தமிழில்", "తెలుగులో", "hindimein".
      if (w.startsWith(k) && (k.length >= 5 || isIndicWord(k))) return l;
    }
  }
  return null;
}

export type Script = 'latin' | 'devanagari' | 'kannada' | 'tamil' | 'telugu' | 'other';

/** The script of most letters in the text. 'other' when there are no letters or most are in another script. */
export function scriptOf(text: string): Script {
  const counts: Record<Script, number> = { latin: 0, devanagari: 0, kannada: 0, tamil: 0, telugu: 0, other: 0 };
  for (const ch of text) {
    if (!/\p{L}/u.test(ch)) continue;
    const c = ch.codePointAt(0) ?? 0;
    if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || (c >= 0xc0 && c <= 0x24f)) counts.latin++;
    else if (c >= 0x900 && c <= 0x97f) counts.devanagari++;
    else if (c >= 0xc80 && c <= 0xcff) counts.kannada++;
    else if (c >= 0xb80 && c <= 0xbff) counts.tamil++;
    else if (c >= 0xc00 && c <= 0xc7f) counts.telugu++;
    else counts.other++;
  }
  let best: Script = 'other';
  let max = 0;
  for (const s of Object.keys(counts) as Script[]) {
    if (counts[s] > max) {
      max = counts[s];
      best = s;
    }
  }
  return best;
}
