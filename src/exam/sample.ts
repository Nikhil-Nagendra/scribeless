import type { Exam } from './types';

/*
 * Demo papers in Indian board style (CBSE / State board).
 * All content is original. Maths goes between $ signs as LaTeX (KaTeX, no mhchem).
 * Every question with maths or chemistry has a `spoken` field for the voice.
 */

const EN_INSTRUCTIONS =
  'Answer all questions. You can answer by speaking. The app writes your words and reads them back to you. ' +
  'For a multiple choice question, say the option letter. For example, say "B". ' +
  'For a true or false question, say "true" or "false". ' +
  'You can go back and change an answer at any time.';

const MATHS_10: Exam = {
  id: 'cbse-maths-10',
  title: 'Mathematics, Class 10 (sample paper)',
  subject: 'Mathematics',
  level: 'Class 10',
  lang: 'en',
  durationMinutes: 90,
  instructions:
    EN_INSTRUCTIONS +
    ' Show your working for questions in Sections C and D. Say each step clearly. The paper has 10 questions. The total is 24 marks.',
  questions: [
    {
      id: 'a1',
      section: 'Section A: Multiple choice',
      type: 'mcq',
      text: 'What is the HCF of 26 and 91?',
      options: ['13', '7', '26', '91'],
      marks: 1,
    },
    {
      id: 'a2',
      section: 'Section A: Multiple choice',
      type: 'mcq',
      text: 'What is the value of $\\sin 30^{\\circ}$?',
      spoken: 'What is the value of sine 30 degrees?',
      options: ['$0$', '$\\frac{1}{2}$', '$\\frac{\\sqrt{3}}{2}$', '$1$'],
      spokenOptions: ['0', '1 by 2', 'root 3 by 2', '1'],
      marks: 1,
    },
    {
      id: 'b1',
      section: 'Section B: True or false',
      type: 'truefalse',
      text: 'True or false: Every natural number is a whole number.',
      marks: 1,
    },
    {
      id: 'c1',
      section: 'Section C: Short answer',
      text: 'Solve the pair of linear equations $x + y = 14$ and $x - y = 4$.',
      spoken: 'Solve the pair of linear equations x plus y equals 14 and x minus y equals 4.',
      marks: 2,
    },
    {
      id: 'c2',
      section: 'Section C: Short answer',
      text: 'Solve the quadratic equation $x^{2} - 7x + 12 = 0$ by factorisation.',
      spoken: 'Solve the quadratic equation x squared minus 7 x plus 12 equals 0 by factorisation.',
      marks: 3,
    },
    {
      id: 'c3',
      section: 'Section C: Short answer',
      text: 'A ladder is 10 m long. It reaches a window that is 8 m above the ground. How far is the foot of the ladder from the wall?',
      marks: 3,
    },
    {
      id: 'c4',
      section: 'Section C: Short answer',
      text: 'Find the 20th term of the arithmetic progression $3, 7, 11, 15, \\dots$',
      spoken: 'Find the 20th term of the arithmetic progression 3, 7, 11, 15, and so on.',
      marks: 3,
    },
    {
      id: 'c5',
      section: 'Section C: Short answer',
      text: 'A fair die is thrown once. What is the probability of getting an even number?',
      marks: 2,
    },
    {
      id: 'c6',
      section: 'Section C: Short answer',
      text: 'Find the area of a circle of radius 7 cm. Use $\\pi = \\frac{22}{7}$.',
      spoken: 'Find the area of a circle of radius 7 centimetres. Use pi equals 22 by 7.',
      marks: 3,
    },
    {
      id: 'd1',
      section: 'Section D: Long answer',
      text: 'Prove that $\\sqrt{3}$ is irrational.',
      spoken: 'Prove that root 3 is irrational.',
      marks: 5,
    },
  ],
};

const MATHS_12: Exam = {
  id: 'cbse-maths-12',
  title: 'Mathematics, Class 12 (sample paper)',
  subject: 'Mathematics',
  level: 'Class 12',
  lang: 'en',
  durationMinutes: 90,
  instructions: EN_INSTRUCTIONS + ' Show your working for Sections B and C. The paper has 8 questions. The total is 21 marks.',
  questions: [
    {
      id: 'a1',
      section: 'Section A: Multiple choice',
      type: 'mcq',
      text: 'What is the derivative of $e^{2x}$ with respect to $x$?',
      spoken: 'What is the derivative of e to the power 2 x with respect to x?',
      options: ['$e^{2x}$', '$2e^{2x}$', '$\\frac{1}{2}e^{2x}$', '$2x\\,e^{2x-1}$'],
      spokenOptions: [
        'e to the power 2 x',
        '2 e to the power 2 x',
        'half e to the power 2 x',
        '2 x times e to the power 2 x minus 1',
      ],
      marks: 1,
    },
    {
      id: 'a2',
      section: 'Section A: Multiple choice',
      type: 'mcq',
      text: 'If $A = \\begin{bmatrix} 2 & 3 \\\\ 1 & 4 \\end{bmatrix}$, what is $|A|$?',
      spoken: 'If A is the 2 by 2 matrix with first row 2, 3 and second row 1, 4, what is the determinant of A?',
      options: ['5', '11', '8', '$-5$'],
      spokenOptions: ['5', '11', '8', 'minus 5'],
      marks: 1,
    },
    {
      id: 'a3',
      section: 'Section A: True or false',
      type: 'truefalse',
      text: 'True or false: Every differentiable function is continuous.',
      marks: 1,
    },
    {
      id: 'b1',
      section: 'Section B: Short answer',
      text: 'Find $\\frac{dy}{dx}$ if $y = x^{3} \\sin x$.',
      spoken: 'Find d y by d x if y equals x cubed sine x.',
      marks: 3,
    },
    {
      id: 'b2',
      section: 'Section B: Short answer',
      text: 'Evaluate $\\int (3x^{2} + 2x)\\,dx$.',
      spoken: 'Evaluate the integral of 3 x squared plus 2 x, d x.',
      marks: 3,
    },
    {
      id: 'b3',
      section: 'Section B: Short answer',
      text: 'Evaluate $\\lim_{x \\to 2} \\frac{x^{2} - 4}{x - 2}$.',
      spoken: 'Evaluate the limit as x tends to 2 of x squared minus 4, over x minus 2.',
      marks: 3,
    },
    {
      id: 'b4',
      section: 'Section B: Short answer',
      text: 'Find $k$ if $\\begin{vmatrix} k & 2 \\\\ 3 & 4 \\end{vmatrix} = 10$.',
      spoken: 'Find k if the determinant of the 2 by 2 matrix with first row k, 2 and second row 3, 4 equals 10.',
      marks: 3,
    },
    {
      id: 'c1',
      section: 'Section C: Long answer',
      text: 'Evaluate $\\int_{0}^{1} x e^{x}\\,dx$ using integration by parts.',
      spoken: 'Evaluate the integral from 0 to 1 of x e to the power x, d x, using integration by parts.',
      marks: 6,
    },
  ],
};

const SCIENCE_10: Exam = {
  id: 'cbse-science-10',
  title: 'Science, Class 10 (sample paper)',
  subject: 'Science',
  level: 'Class 10',
  lang: 'en',
  durationMinutes: 90,
  instructions: EN_INSTRUCTIONS + ' The paper has no diagrams. Give units in numerical answers. The paper has 8 questions. The total is 20 marks.',
  questions: [
    {
      id: 'a1',
      section: 'Section A: Multiple choice',
      type: 'mcq',
      text: 'What is the pH of pure water at 25 degrees Celsius?',
      options: ['0', '7', '10', '14'],
      marks: 1,
    },
    {
      id: 'a2',
      section: 'Section A: Multiple choice',
      type: 'mcq',
      text: 'What is the SI unit of electric current?',
      options: ['Volt', 'Ohm', 'Ampere', 'Watt'],
      marks: 1,
    },
    {
      id: 'b1',
      section: 'Section B: True or false',
      type: 'truefalse',
      text: 'True or false: Arteries carry blood away from the heart.',
      marks: 1,
    },
    {
      id: 'b2',
      section: 'Section B: True or false',
      type: 'truefalse',
      text: 'True or false: Plants give out carbon dioxide during photosynthesis.',
      marks: 1,
    },
    {
      id: 'c1',
      section: 'Section C: Short answer',
      text: 'A bus starts from rest. It accelerates at $2\\,\\mathrm{m/s^2}$ for $5\\,\\mathrm{s}$. Find its final velocity. Use $v = u + at$.',
      spoken:
        'A bus starts from rest. It accelerates at 2 metres per second squared for 5 seconds. Find its final velocity. Use v equals u plus a t.',
      marks: 3,
    },
    {
      id: 'c2',
      section: 'Section C: Short answer',
      text: 'A current of $0.5\\,\\mathrm{A}$ flows through a resistor. The potential difference across it is $6\\,\\mathrm{V}$. Find the resistance. Use $V = IR$.',
      spoken:
        'A current of 0.5 ampere flows through a resistor. The potential difference across it is 6 volts. Find the resistance. Use V equals I R.',
      marks: 3,
    },
    {
      id: 'c3',
      section: 'Section C: Short answer',
      text: 'Balance this chemical equation: $\\mathrm{Fe + H_2O \\rightarrow Fe_3O_4 + H_2}$',
      spoken: 'Balance this chemical equation: F e plus H 2 O gives F e 3 O 4 plus H 2.',
      marks: 3,
    },
    {
      id: 'd1',
      section: 'Section D: Long answer',
      text:
        'Explain the process of photosynthesis. Name the raw materials and the products. Say where in the plant it happens. ' +
        'The overall equation is $\\mathrm{6CO_2 + 6H_2O \\rightarrow C_6H_{12}O_6 + 6O_2}$.',
      spoken:
        'Explain the process of photosynthesis. Name the raw materials and the products. Say where in the plant it happens. ' +
        'The overall equation is 6 C O 2 plus 6 H 2 O gives C 6 H 12 O 6 plus 6 O 2.',
      marks: 7,
    },
  ],
};

const PASSAGE =
  'Every evening, Meena walked to the small library near the bus stand in her village. The library had only two shelves, ' +
  'but it was her favourite place. One day she noticed that many children stood outside and looked at the books, but they ' +
  'did not come in. Some felt shy. Others could not read well. Meena spoke to the librarian, Mr. Rao, and together they ' +
  'started a reading club on Sundays. Older children read stories aloud, and younger children listened and asked questions. ' +
  'Within three months, the club had forty members. Mr. Rao said the library had never been so noisy, and he smiled when he ' +
  'said it. Meena learned that a place becomes useful only when people feel welcome in it.';

const ENGLISH_10: Exam = {
  id: 'cbse-english-10',
  title: 'English, Class 10 (sample paper)',
  subject: 'English',
  level: 'Class 10',
  lang: 'en',
  durationMinutes: 120,
  instructions:
    EN_INSTRUCTIONS +
    ' Question 1 has a passage. Questions 2, 3 and 4 are about the same passage. You can go back to question 1 to hear the passage again. The paper has 8 questions. The total is 25 marks.',
  questions: [
    {
      id: 'r1',
      section: 'Section A: Reading',
      text: `Read the passage. Then answer the question.\n\n${PASSAGE}\n\nQuestion: Why did the children not come into the library?`,
      marks: 2,
    },
    {
      id: 'r2',
      section: 'Section A: Reading',
      text: 'This question is about the passage in question 1. How did the reading club work?',
      marks: 2,
    },
    {
      id: 'r3',
      section: 'Section A: Reading',
      type: 'truefalse',
      text: 'This question is about the passage in question 1. True or false: The library had five shelves.',
      marks: 1,
    },
    {
      id: 'r4',
      section: 'Section A: Reading',
      text: 'This question is about the passage in question 1. What lesson did Meena learn? Answer in one or two sentences.',
      marks: 2,
    },
    {
      id: 'g1',
      section: 'Section B: Grammar and vocabulary',
      text:
        'Fill in each blank with the correct form of the verb in brackets. Say the full sentence.\n' +
        '(a) She ____ (go) to school every day.\n' +
        '(b) Yesterday we ____ (watch) a cricket match.',
      marks: 2,
    },
    {
      id: 'g2',
      section: 'Section B: Grammar and vocabulary',
      type: 'mcq',
      text: 'Choose the word that is closest in meaning to "brave".',
      options: ['Courageous', 'Lazy', 'Careless', 'Angry'],
      marks: 1,
    },
    {
      id: 'w1',
      section: 'Section C: Writing',
      text:
        'You are a student of Class 10. You will write your board exam by voice. Write a formal letter to your Principal. ' +
        'Ask for permission to use a scribe or a voice writing app in the exam. Give your reasons. Use the correct format of a formal letter.',
      marks: 7,
    },
    {
      id: 'w2',
      section: 'Section C: Writing',
      text: 'Write a short essay of 150 to 200 words on the topic "How technology can help people with disabilities".',
      marks: 8,
    },
  ],
};

const SOCIAL_10: Exam = {
  id: 'cbse-social-science-10',
  title: 'Social Science, Class 10 (sample paper)',
  subject: 'Social Science',
  level: 'Class 10',
  lang: 'en',
  durationMinutes: 90,
  instructions: EN_INSTRUCTIONS + ' The paper has 8 questions. The total is 20 marks.',
  questions: [
    {
      id: 'a1',
      section: 'Section A: Multiple choice',
      type: 'mcq',
      text: 'Which soil is best for growing cotton?',
      options: ['Alluvial soil', 'Black soil', 'Laterite soil', 'Desert soil'],
      marks: 1,
    },
    {
      id: 'a2',
      section: 'Section A: Multiple choice',
      type: 'mcq',
      text: 'Who started the Non-Cooperation Movement in 1920?',
      options: ['Bhagat Singh', 'Subhas Chandra Bose', 'Mahatma Gandhi', 'Jawaharlal Nehru'],
      marks: 1,
    },
    {
      id: 'b1',
      section: 'Section B: True or false',
      type: 'truefalse',
      text: 'True or false: In India, the minimum age to vote is 18 years.',
      marks: 1,
    },
    {
      id: 'b2',
      section: 'Section B: True or false',
      type: 'truefalse',
      text: 'True or false: The Revolt of 1857 began at Meerut.',
      marks: 1,
    },
    {
      id: 'c1',
      section: 'Section C: Short answer',
      text: 'What is GDP? Explain in simple words.',
      marks: 3,
    },
    {
      id: 'c2',
      section: 'Section C: Short answer',
      text: 'Name any three Fundamental Rights given by the Constitution of India.',
      marks: 3,
    },
    {
      id: 'c3',
      section: 'Section C: Short answer',
      text: 'Why is the monsoon important for farmers in India? Give three reasons.',
      marks: 3,
    },
    {
      id: 'd1',
      section: 'Section D: Long answer',
      text: 'Describe the main causes of the Revolt of 1857. Give political, economic and military causes.',
      marks: 7,
    },
  ],
};

const HINDI_10: Exam = {
  id: 'hindi-10',
  title: 'हिन्दी, कक्षा 10 (नमूना प्रश्न पत्र)',
  subject: 'हिन्दी',
  level: 'कक्षा 10',
  lang: 'hi',
  durationMinutes: 90,
  instructions:
    'सभी प्रश्नों के उत्तर दीजिए। आप बोलकर उत्तर दे सकते हैं। ऐप आपके शब्द लिखता है और आपको पढ़कर सुनाता है। ' +
    'बहुविकल्पीय प्रश्न में विकल्प का अक्षर बोलिए, जैसे "ए" या "बी"। ' +
    'सही या गलत वाले प्रश्न में "सही" या "गलत" बोलिए। आप कभी भी उत्तर बदल सकते हैं।',
  questions: [
    {
      id: 'a1',
      section: 'खंड क: बहुविकल्पीय प्रश्न',
      type: 'mcq',
      text: '"मोहन दौड़ता है।" इस वाक्य में संज्ञा शब्द कौन-सा है?',
      options: ['दौड़ता', 'मोहन', 'है', 'वह'],
      marks: 1,
    },
    {
      id: 'a2',
      section: 'खंड क: बहुविकल्पीय प्रश्न',
      type: 'mcq',
      text: '"वह बाज़ार गया।" इस वाक्य में सर्वनाम शब्द कौन-सा है?',
      options: ['बाज़ार', 'गया', 'वह', 'था'],
      marks: 1,
    },
    {
      id: 'b1',
      section: 'खंड ख: सही या गलत',
      type: 'truefalse',
      text: 'सही या गलत: "सुंदर" एक विशेषण शब्द है।',
      marks: 1,
    },
    {
      id: 'c1',
      section: 'खंड ग: लघु उत्तरीय प्रश्न',
      text: 'पेड़ हमारे लिए क्यों ज़रूरी हैं? तीन बातें लिखिए।',
      marks: 3,
    },
    {
      id: 'c2',
      section: 'खंड ग: लघु उत्तरीय प्रश्न',
      text: '"दिन" शब्द का विलोम शब्द लिखिए। उस विलोम शब्द से एक वाक्य बनाइए।',
      marks: 2,
    },
    {
      id: 'd1',
      section: 'खंड घ: लेखन',
      text: 'अपने विद्यालय के प्रधानाचार्य को एक पत्र लिखिए। पत्र में दो दिन की छुट्टी माँगिए, क्योंकि आपकी बड़ी बहन की शादी है।',
      marks: 5,
    },
    {
      id: 'd2',
      section: 'खंड घ: लेखन',
      text:
        '"मेरा प्रिय त्योहार" विषय पर 150 से 200 शब्दों में निबंध लिखिए। ' +
        'इन बातों पर लिखिए: त्योहार का नाम, यह कब मनाया जाता है, आप इसे कैसे मनाते हैं, और यह आपको क्यों अच्छा लगता है।',
      marks: 7,
    },
  ],
};

const KANNADA_10: Exam = {
  id: 'kannada-10',
  title: 'ಕನ್ನಡ, 10ನೇ ತರಗತಿ (ಮಾದರಿ ಪ್ರಶ್ನೆ ಪತ್ರಿಕೆ)',
  subject: 'ಕನ್ನಡ',
  level: '10ನೇ ತರಗತಿ',
  lang: 'kn',
  durationMinutes: 90,
  instructions:
    'ಎಲ್ಲಾ ಪ್ರಶ್ನೆಗಳಿಗೆ ಉತ್ತರಿಸಿ. ನೀವು ಮಾತನಾಡಿ ಉತ್ತರ ನೀಡಬಹುದು. ಆ್ಯಪ್ ನಿಮ್ಮ ಮಾತುಗಳನ್ನು ಬರೆದು ನಿಮಗೆ ಓದಿ ಹೇಳುತ್ತದೆ. ' +
    'ಬಹು ಆಯ್ಕೆ ಪ್ರಶ್ನೆಗೆ ಆಯ್ಕೆಯ ಅಕ್ಷರವನ್ನು ಹೇಳಿ, ಉದಾಹರಣೆಗೆ "ಎ" ಅಥವಾ "ಬಿ". ' +
    'ಸರಿ ಅಥವಾ ತಪ್ಪು ಪ್ರಶ್ನೆಗೆ "ಸರಿ" ಅಥವಾ "ತಪ್ಪು" ಎಂದು ಹೇಳಿ.',
  questions: [
    {
      id: 'a1',
      section: 'ವಿಭಾಗ ಎ: ಬಹು ಆಯ್ಕೆ ಪ್ರಶ್ನೆಗಳು',
      type: 'mcq',
      text: '"ಮರ" ಪದದ ಬಹುವಚನ ರೂಪ ಯಾವುದು?',
      options: ['ಮರವು', 'ಮರಗಳು', 'ಮರದ', 'ಮರಕ್ಕೆ'],
      marks: 1,
    },
    {
      id: 'a2',
      section: 'ವಿಭಾಗ ಎ: ಬಹು ಆಯ್ಕೆ ಪ್ರಶ್ನೆಗಳು',
      type: 'mcq',
      text: '"ಹಗಲು" ಪದದ ವಿರುದ್ಧ ಪದ ಯಾವುದು?',
      options: ['ಬೆಳಿಗ್ಗೆ', 'ಸೂರ್ಯ', 'ರಾತ್ರಿ', 'ಮಧ್ಯಾಹ್ನ'],
      marks: 1,
    },
    {
      id: 'b1',
      section: 'ವಿಭಾಗ ಬಿ: ಸರಿ ಅಥವಾ ತಪ್ಪು',
      type: 'truefalse',
      text: 'ಸರಿ ಅಥವಾ ತಪ್ಪು: "ಸುಂದರ" ಎಂಬುದು ಗುಣವಾಚಕ ಪದ.',
      marks: 1,
    },
    {
      id: 'c1',
      section: 'ವಿಭಾಗ ಸಿ: ಕಿರು ಉತ್ತರ ಪ್ರಶ್ನೆಗಳು',
      text: 'ಮರಗಳು ನಮಗೆ ಏಕೆ ಮುಖ್ಯ? ಮೂರು ಕಾರಣಗಳನ್ನು ಬರೆಯಿರಿ.',
      marks: 3,
    },
    {
      id: 'c2',
      section: 'ವಿಭಾಗ ಸಿ: ಕಿರು ಉತ್ತರ ಪ್ರಶ್ನೆಗಳು',
      text: '"ಶಾಲೆ" ಪದವನ್ನು ಬಳಸಿ ಒಂದು ವಾಕ್ಯ ರಚಿಸಿ.',
      marks: 1,
    },
    {
      id: 'c3',
      section: 'ವಿಭಾಗ ಸಿ: ಕಿರು ಉತ್ತರ ಪ್ರಶ್ನೆಗಳು',
      text: 'ನಿಮ್ಮ ಊರಿನ ಬಗ್ಗೆ ನಾಲ್ಕು ವಾಕ್ಯಗಳನ್ನು ಬರೆಯಿರಿ.',
      marks: 2,
    },
    {
      id: 'd1',
      section: 'ವಿಭಾಗ ಡಿ: ಪ್ರಬಂಧ',
      text:
        '"ನನ್ನ ಶಾಲೆ" ಕುರಿತು 150ರಿಂದ 200 ಪದಗಳಲ್ಲಿ ಪ್ರಬಂಧ ಬರೆಯಿರಿ. ' +
        'ಈ ಅಂಶಗಳನ್ನು ಬಳಸಿ: ಶಾಲೆಯ ಹೆಸರು ಮತ್ತು ಸ್ಥಳ, ಶಿಕ್ಷಕರು, ಸ್ನೇಹಿತರು, ನಿಮಗೆ ಇಷ್ಟವಾದ ವಿಷಯ.',
      marks: 6,
    },
  ],
};

const TAMIL_10: Exam = {
  id: 'tamil-10',
  title: 'தமிழ், பத்தாம் வகுப்பு (மாதிரி வினாத்தாள்)',
  subject: 'தமிழ்',
  level: 'பத்தாம் வகுப்பு',
  lang: 'ta',
  durationMinutes: 60,
  instructions:
    'எல்லா வினாக்களுக்கும் விடை அளிக்கவும். நீங்கள் பேசி விடை சொல்லலாம். செயலி உங்கள் சொற்களை எழுதி, உங்களுக்குப் படித்துக் காட்டும். ' +
    'தேர்வு வினாவுக்கு விடையின் எழுத்தைச் சொல்லுங்கள், எடுத்துக்காட்டாக "ஏ" அல்லது "பி". ' +
    'சரியா தவறா வினாவுக்கு "சரி" அல்லது "தவறு" என்று சொல்லுங்கள்.',
  questions: [
    {
      id: 'a1',
      section: 'பகுதி அ: சரியான விடையைத் தேர்ந்தெடு',
      type: 'mcq',
      text: '"மரம்" என்ற சொல்லின் பன்மை வடிவம் எது?',
      options: ['மரத்தில்', 'மரங்கள்', 'மரத்தை', 'மரமே'],
      marks: 1,
    },
    {
      id: 'a2',
      section: 'பகுதி அ: சரியான விடையைத் தேர்ந்தெடு',
      type: 'mcq',
      text: '"பகல்" என்ற சொல்லின் எதிர்ச்சொல் எது?',
      options: ['காலை', 'சூரியன்', 'மதியம்', 'இரவு'],
      marks: 1,
    },
    {
      id: 'b1',
      section: 'பகுதி ஆ: சரியா தவறா',
      type: 'truefalse',
      text: 'சரியா தவறா: திருக்குறளை எழுதியவர் திருவள்ளுவர்.',
      marks: 1,
    },
    {
      id: 'c1',
      section: 'பகுதி இ: சிறு வினாக்கள்',
      text: 'மரங்கள் நமக்கு ஏன் முக்கியம்? மூன்று காரணங்களை எழுதுக.',
      marks: 3,
    },
    {
      id: 'd1',
      section: 'பகுதி ஈ: கட்டுரை',
      text:
        '"என் கிராமம்" என்ற தலைப்பில் 150 முதல் 200 சொற்களில் கட்டுரை எழுதுக. ' +
        'குறிப்புகள்: ஊரின் பெயர், மக்கள், தொழில், திருவிழா.',
      marks: 6,
    },
  ],
};

const TELUGU_10: Exam = {
  id: 'telugu-10',
  title: 'తెలుగు, 10వ తరగతి (నమూనా ప్రశ్నాపత్రం)',
  subject: 'తెలుగు',
  level: '10వ తరగతి',
  lang: 'te',
  durationMinutes: 60,
  instructions:
    'అన్ని ప్రశ్నలకు సమాధానాలు ఇవ్వండి. మీరు మాట్లాడి సమాధానం చెప్పవచ్చు. యాప్ మీ మాటలను రాసి, మీకు చదివి వినిపిస్తుంది. ' +
    'బహుళైచ్ఛిక ప్రశ్నకు ఎంపిక అక్షరం చెప్పండి, ఉదాహరణకు "ఎ" లేదా "బి". ' +
    'సరైనదా తప్పా ప్రశ్నకు "సరైనది" లేదా "తప్పు" అని చెప్పండి.',
  questions: [
    {
      id: 'a1',
      section: 'విభాగం ఎ: బహుళైచ్ఛిక ప్రశ్నలు',
      type: 'mcq',
      text: '"చెట్టు" అనే పదానికి బహువచనం ఏది?',
      options: ['చెట్టుకు', 'చెట్లు', 'చెట్టుని', 'చెట్టుతో'],
      marks: 1,
    },
    {
      id: 'a2',
      section: 'విభాగం ఎ: బహుళైచ్ఛిక ప్రశ్నలు',
      type: 'mcq',
      text: '"పగలు" అనే పదానికి వ్యతిరేక పదం ఏది?',
      options: ['ఉదయం', 'రాత్రి', 'సూర్యుడు', 'మధ్యాహ్నం'],
      marks: 1,
    },
    {
      id: 'b1',
      section: 'విభాగం బి: సరైనదా తప్పా',
      type: 'truefalse',
      text: 'సరైనదా తప్పా: ఆంధ్రప్రదేశ్ మరియు తెలంగాణ రాష్ట్రాల్లో తెలుగు ప్రధాన భాష.',
      marks: 1,
    },
    {
      id: 'c1',
      section: 'విభాగం సి: చిన్న సమాధాన ప్రశ్నలు',
      text: 'చెట్లు మనకు ఎందుకు ముఖ్యం? మూడు కారణాలు రాయండి.',
      marks: 3,
    },
    {
      id: 'd1',
      section: 'విభాగం డి: వ్యాసం',
      text:
        '"మా ఊరి పండుగ" అనే అంశంపై 150 నుండి 200 పదాలలో వ్యాసం రాయండి. ' +
        'సూచనలు: పండుగ పేరు, ఎప్పుడు జరుపుకుంటారు, ఎలా జరుపుకుంటారు, మీకు ఎందుకు ఇష్టం.',
      marks: 6,
    },
  ],
};

const QUICK_DEMO: Exam = {
  id: 'quick-demo',
  title: 'Quick demo (3 questions)',
  subject: 'General',
  lang: 'en',
  durationMinutes: 10,
  instructions:
    'This is a short demo. It has 3 questions. You can answer by speaking. ' +
    'For the multiple choice question, say the option letter. For example, say "C". ' +
    'For the maths question, say the maths in words. For example, say "y equals 7".',
  questions: [
    {
      id: 'q1',
      type: 'mcq',
      text: 'Which planet is known as the Red Planet?',
      options: ['Mercury', 'Venus', 'Mars', 'Jupiter'],
      marks: 1,
    },
    {
      id: 'q2',
      text: 'Solve for $x$: $2x + 3 = 11$. Show your working.',
      spoken: 'Solve for x: 2 x plus 3 equals 11. Show your working.',
      marks: 2,
    },
    {
      id: 'q3',
      text: 'In two or three sentences, describe your favourite festival.',
      marks: 2,
    },
  ],
};

// Multiple choice only, with an answer key: the app scores it at the end.
// 2 easy, 7 medium and 1 hard question.
const GK_MCQ: Exam = {
  id: 'gk-mcq-10',
  title: 'General knowledge: multiple choice (10 questions)',
  subject: 'General knowledge',
  lang: 'en',
  durationMinutes: 20,
  instructions:
    'This paper has 10 multiple choice questions. Each question has 4 options. Only one option is correct. ' +
    'Say the option letter, for example "option C", or say the option. Each question is 1 mark. The total is 10 marks. ' +
    'The app gives your score at the end.',
  questions: [
    { id: 'q1', section: 'Multiple choice', type: 'mcq', difficulty: 'easy', text: 'How many days are there in a leap year?', options: ['365', '366', '364', '367'], answer: 'B', marks: 1 },
    { id: 'q2', section: 'Multiple choice', type: 'mcq', difficulty: 'easy', text: 'Which is the largest ocean on Earth?', options: ['Atlantic Ocean', 'Indian Ocean', 'Arctic Ocean', 'Pacific Ocean'], answer: 'D', marks: 1 },
    {
      id: 'q3', section: 'Multiple choice', type: 'mcq', difficulty: 'medium', text: 'Who wrote "Jana Gana Mana", the national anthem of India?',
      options: ['Bankim Chandra Chatterjee', 'Rabindranath Tagore', 'Sarojini Naidu', 'Muhammad Iqbal'], answer: 'B', marks: 1,
    },
    {
      id: 'q4', section: 'Multiple choice', type: 'mcq', difficulty: 'medium', text: 'Which gas do plants take in from the air to make their food?',
      options: ['Oxygen', 'Nitrogen', 'Carbon dioxide', 'Hydrogen'], answer: 'C', marks: 1,
    },
    { id: 'q5', section: 'Multiple choice', type: 'mcq', difficulty: 'medium', text: 'What is the capital of Australia?', options: ['Sydney', 'Melbourne', 'Canberra', 'Perth'], answer: 'C', marks: 1 },
    { id: 'q6', section: 'Multiple choice', type: 'mcq', difficulty: 'medium', text: 'Which is the longest river in India?', options: ['Ganga', 'Godavari', 'Yamuna', 'Narmada'], answer: 'A', marks: 1 },
    {
      id: 'q7', section: 'Multiple choice', type: 'mcq', difficulty: 'medium', text: 'Who was the first Indian to travel to space?',
      options: ['Kalpana Chawla', 'Rakesh Sharma', 'Sunita Williams', 'Vikram Sarabhai'], answer: 'B', marks: 1,
    },
    {
      id: 'q8', section: 'Multiple choice', type: 'mcq', difficulty: 'medium', text: 'What is the chemical symbol for gold?',
      options: ['Ag', 'Au', 'Gd', 'Go'], spokenOptions: ['A G', 'A U', 'G D', 'G O'], answer: 'B', marks: 1,
    },
    { id: 'q9', section: 'Multiple choice', type: 'mcq', difficulty: 'medium', text: 'In which year did India become independent?', options: ['1942', '1947', '1950', '1952'], answer: 'B', marks: 1 },
    {
      id: 'q10', section: 'Multiple choice', type: 'mcq', difficulty: 'hard', text: 'In which year was the Battle of Plassey fought?',
      options: ['1757', '1764', '1857', '1761'], answer: 'A', marks: 1,
    },
  ],
};

export const SAMPLE_EXAMS: Exam[] = [
  MATHS_10,
  MATHS_12,
  SCIENCE_10,
  ENGLISH_10,
  SOCIAL_10,
  HINDI_10,
  KANNADA_10,
  TAMIL_10,
  TELUGU_10,
  GK_MCQ,
  QUICK_DEMO,
];

export const SAMPLE_EXAM: Exam = SAMPLE_EXAMS[0];
