# Scribeless

Scribeless is a web app. A blind or low-vision student — or any student who cannot write, for example after an accident — uses it to write an exam by talking to it, in English, Hindi, Kannada, Tamil or Telugu.

- The student speaks. The app writes the words down **exactly as spoken**.
- The app reads the words back, so the student can check them.
- Spoken maths becomes LaTeX by **fixed rules**. The same words always give the same LaTeX.
- The app **never rewrites, corrects or improves** the student's words. It is a scribe, not an assistant.

**Live demo:** https://nikhil-nagendra.github.io/scribeless/

**Demo video:** https://youtu.be/19tILpP2bqY

**Pitch deck:** [docs/pitch-deck.pdf](docs/pitch-deck.pdf) (13 pages; source: [docs/pitch-deck.html](docs/pitch-deck.html))

## Start the app

### With Docker (one command)

```bash
docker compose up --build
```

Open http://localhost:3000. The app needs no secret keys and no `.env` file.

### With Node.js 20 or later

```bash
npm ci --ignore-scripts
npm run dev
```

Open http://localhost:5173.

### Run the tests

```bash
npm test
```

## How it works: a conversation, not a keyboard

The student does not learn any keys. A helper picks the paper and presses **Start** once. Then the app and the student talk:

```
App:  Welcome to Scribeless. Which language do you want to use? English, Hindi, Kannada, Tamil, or Telugu?
You:  Hindi.
App:  आपने हिन्दी चुनी। आपका नाम क्या है?
You:  मेरा नाम सागर है।
App:  मैंने सागर सुना। क्या यह सही है? हाँ या ना बोलिए।
You:  हाँ।
App:  ... प्रश्न 1 ... अपना उत्तर बोलिए।
You:  (answer)            -> written word for word, then read back
You:  अगला प्रश्न          -> a command: goes to question 2
```

1. **Listen (hands-free).** A voice detector finds the start of speech and ends the take after a pause (2 s by default, so the student can think).

   | Sound | Meaning |
   | --- | --- |
   | the app's voice | the app is talking — wait |
   | bright **"ting"** (two high notes) | your turn — speak now |
   | soft low blip | the app hears you |
   | falling two notes | got it — writing now |

   **Always listening:** the microphone stays on while the app speaks and while it writes. If the student starts talking while the app speaks, the app stops speaking at once, and the take keeps the first words. A take that ends while the app is still writing the previous one waits in a queue, so nothing is lost. While the app speaks, only a loud sound of 300 ms starts a take, so the app's own voice (echo) does not. (Best with a headset; it can be turned off. When off, the app listens only after it stops speaking.)
   **No waiting:** the speech model starts downloading when the page opens. After Start, the conversation begins at once and the model finishes loading during the welcome. Later visits load from the browser cache.
2. **Transcribe.** Open-source Whisper runs in the browser (WebGPU or WebAssembly). For each language the app picks the best model:

   Defaults were chosen by testing clips spoken by Indian voices (Rishi en-IN, Lekha hi-IN, Soumya kn-IN, Vani ta-IN, Geeta te-IN):

   | Language | Default model (in the browser) | Test result |
   | --- | --- | --- |
   | English (India) | Whisper small.en + Indian-names prompt | "My name is Sagar." (without the prompt: "Saga"), ~0.9 s |
   | Hindi | Whisper small Hindi (vasista22, IIT Madras) | "मेरा नाम सागर है", full science sentence exact, 1–3 s |
   | Kannada | Whisper base Kannada (vasista22, IIT Madras) | "ಮುಂದಿನ ಪ್ರಶ್ನೆ" exact, ~0.6 s |
   | Tamil | Whisper small + Tamil-script prompt | "என் பெயர் சாகர." ~1 s |
   | Telugu | Whisper base Telugu (IIT Madras fine-tune, converted to ONNX by us and served by this site) | "నా పేరు సాగర్." exact, ~1 s; a 24 s history answer near-exact. Works without a GPU |

   The times above were measured with a graphics card (WebGPU). Without one, the app runs Whisper on one processor thread, and each piece of audio takes longer: see [Hardware](#hardware).

   Whisper gets a **context prompt** (the question text, and Indian names during sign-in), so it spells "Sagar", "photosynthesis" or "Lakshmi" correctly. The prompt is never written into the answer.
   **Optional:** Sarvam AI's Saaras v4 (cloud, trained on Indian speech) if the helper pastes an API key. Off by default; the app warns that audio then leaves the device. The local model stays loaded as the backup.
3. **Decide: command or answer.** A take is a command **only if the whole take is a command phrase** ("next question", "अगला प्रश्न", "ಮುಂದಿನ ಪ್ರಶ್ನೆ"). "Next, we add 5 to both sides" is an answer. Rules: [src/lib/commands.ts](src/lib/commands.ts).
4. **Write.** Written questions: the exact words, with spoken maths turned into LaTeX by fixed rules ([src/lib/math](src/lib/math)). Multiple choice: "option B" / "बी" / "ಬಿ", or the option itself ("Ohm", "Black soil", "Bose" for "Subhas Chandra Bose"). A bare number that can be a position or a value ("1" when an option is 1) makes the app ask for the letter. True/false: "true" / "सही" / "ತಪ್ಪು". After a multiple-choice or true/false answer, the app says the choice and goes to the next question (a helper can turn this off). At the end of the paper it names the questions with no answer.
5. **Read back.** English: Kokoro-82M or the system voice (can be Indian English). Hindi, Kannada, Tamil, Telugu: Meta MMS-TTS in the browser, the system voice, or Sarvam Bulbul (opt-in). Mixed text is split by script, so English words and digits inside a Hindi sentence are still spoken.

| Part | Tool | Licence |
| --- | --- | --- |
| Speech-to-text | Whisper large-v3-turbo / small / base (OpenAI); Hindi, Kannada, Telugu fine-tunes by vasista22 / IIT Madras (ONNX) | MIT / Apache-2.0 |
| Text-to-speech | Kokoro-82M (English); MMS-TTS hin/kan/tam/tel (Indian languages) | Apache-2.0 / CC-BY-NC-4.0 |
| Optional cloud | Sarvam Saaras v4 (STT), Bulbul v3 (TTS) — only with the helper's own key | commercial API |
| Model runtime | transformers.js 3, ONNX Runtime Web | Apache-2.0 / MIT |
| Maths display | KaTeX (HTML and MathML) | MIT |
| UI | React 19, Vite | MIT |

## Use it in an exam

1. **Helper:** open the app, choose the paper (10 demo papers: Maths 10 and 12, Science, English, Social Science, Hindi, Kannada, Tamil, Telugu, and a 3-question quick demo) and the language. Optionally type the student's name and roll number. Press **Start**.
2. **Student:** from here on, only talk. The app asks the language, the name and the roll number, and confirms each with yes / no. If the name is still wrong after two tries, it asks the student to spell it.
3. An optional spoken guide (about one minute) with a practice answer and a practice command.
4. The student says **"start"**. The timer starts and the app reads question 1.

### Things the student can say during the exam

| Say (English — Hindi, Kannada, Tamil and Telugu phrases also work) | Action |
| --- | --- |
| anything else | Written in the answer, word for word, then read back |
| "read the question" | Reads the question again |
| "read my answer" | Reads the full answer |
| "next question" / "previous question" / "go to question 3" | Moves between questions |
| "submit" | Keeps the answer and goes to the next question ("submit exam" ends the exam) |
| "undo" / "put it back" | Removes the last part / restores it |
| "maths mode" / "text mode" | All speech is maths / say "math … end math" around maths |
| "how much time" | Time left |
| "pause" / "resume" | Stop listening for a moment |
| "help" | Lists the commands |
| "finish exam" | Asks "are you sure?" — say yes or no |

### Optional keys

No keys are needed. In a noisy room a student or helper can still use: hold **Space** = this take is an answer; hold **Ctrl** = this take is a command; **Escape** stops the voice. A helper panel has buttons for everything.

### Spoken maths examples

| You say | The app writes |
| --- | --- |
| x squared plus 2 x equals 5 | `x^{2}+2x=5` |
| a plus b all over c | `\frac{a+b}{c}` |
| square root of b squared minus 4 a c end root | `\sqrt{b^{2}-4ac}` |
| integral from 0 to 1 of x squared d x | `\int_{0}^{1} x^{2} \,dx` |
| d y by d x | `\frac{dy}{dx}` |

The app shows the full rule table under "Show the spoken maths rules".

### Teacher exam files

A teacher can load an exam as a JSON file. See [public/sample-exam.json](public/sample-exam.json). Put maths between `$` signs. Add `spoken` to set the words that the voice reads.

### After the exam

The invigilator can download:

- the answer sheet as LaTeX (`.tex`) or HTML (with MathML),
- an **audit log** (`.json`): each part with the exact words heard, the LaTeX, the time, the model, and all removed parts and actions.

## Accuracy

- Use **Whisper small** or **large v3 turbo** for the best accuracy. They need more download and a faster device.
- Use a headset microphone in a quiet room.
- Speak maths in short parts. Use "end root", "end power", "end fraction" to close long groups.
- Each part shows the exact words heard, so a reviewer can find speech-to-text errors.

## Hardware

Whisper always reads 30 s of audio for each piece, so a short answer costs about the same as a long one. Without a graphics card, the app uses one processor thread.

Measured on an Intel i5-1135G7 (4 cores, 2020), one thread, ONNX Runtime Web 1.22 in Node:

| | Encoder time for each piece | Memory of the speech worker |
| --- | --- | --- |
| Whisper base (Kannada, Telugu) | 3.4 s | 540 MB (Telugu) |
| Whisper small (English, Hindi, Tamil) | 8.4 s | 935 MB (English) |

English cuts answers into pieces of 28 s, and the other languages into pieces of 10 s. Estimated wait after a 28 s answer, without a graphics card: English about 10 s, Telugu about 11 s, Kannada 12–15 s, Hindi and Tamil about 28 s.

| Path | RAM (minimum / advised) | First download |
| --- | --- | --- |
| English, Telugu (processor) | 4 GB / 8 GB | about 350–375 MB |
| Kannada, Tamil (processor) | 6 GB / 8 GB | about 455–600 MB |
| Hindi (processor) | 8 GB / 12 GB | about 605 MB |
| Whisper large v3 turbo (graphics card) | 8 GB / 16 GB, and 2–4 GB graphics memory | about 870–1065 MB |

- Processor: 4 cores with AVX2 (2020 or newer) is the minimum. Apple M1 or AMD Zen 3 is better.
- Graphics card path: WebGPU with `shader-f16` (Chrome or Edge 113 or later). For example Intel Iris Xe, Apple M1, NVIDIA GTX 1650.
- Browser: WebAssembly SIMD is necessary (Chrome 91, Firefox 89, Safari 16.4 or later).
- Phones and 4 GB Chromebooks: the processor path is too slow, and the browser can close the tab. Use Sarvam and the system voices on these devices.
- The memory figures for Hindi, Kannada and Tamil, and all waits for a full answer, are estimates.

## Security and privacy

- By default no server receives audio or text. All processing is in the browser.
- No secret keys are needed. No accounts. No tracking. The optional Sarvam key is typed by the helper, kept only in that browser tab (sessionStorage, deleted when the tab closes), and sent only to api.sarvam.ai.
- A strict Content Security Policy allows only this site, Hugging Face (model download) and api.sarvam.ai (only used when turned on).
- The Docker image runs nginx as a non-root user, with a read-only file system and no Linux capabilities.
- Exam files from teachers are checked for type and size before use.
- The LaTeX answer sheet writes out TeX commands that read or write files (`\input`, `\write`, `\catcode` and others) as visible text, so compiling it is safe.
- Voice models from repositories that one person owns are pinned to a tested commit.
- If the browser cannot save the exam (storage full or blocked), the app shows a warning on the screen.

See [SECURITY.md](SECURITY.md).

## Project layout

```
src/lib/math/      fixed rules: spoken maths to LaTeX, and LaTeX to speech (with tests)
src/lib/commands.ts voice commands in 5 languages (fixed rules; strict whole-take match)
src/lib/i18n.ts     spoken prompts in English, Hindi, Kannada, Tamil, Telugu
src/lib/options.ts  multiple-choice and true/false answers
src/lib/fields.ts   clean spoken name and roll number (sign-in only)
src/voice/         voice detector + recorder, turn-taking, Whisper / Kokoro / MMS workers, Sarvam client
src/exam/          exam format (written, multiple choice, true/false) and 10 demo papers
src/store/         session autosave, audio storage (IndexedDB), export
src/ui/            setup + voice sign-in, guide, exam and finish screens
deploy/nginx.conf  web server with security headers
docs/              pitch deck
```

## Limits (prototype)

- Spoken maths rules are English only. Answers in Indian languages are written as text.
- The Hindi, Kannada, Tamil and Telugu prompts were written by the team and need review by native-speaker teachers.
- Accuracy for Tamil without a graphics card is lower (Whisper small). Sarvam or a GPU helps.
- The Telugu model (`public/models/scribeless/whisper-telugu-base`, about 160 MB) is in this repository, because no browser-ready copy is on Hugging Face. We converted `vasista22/whisper-telugu-base` (Apache-2.0) with `optimum-cli export onnx` and 8-bit quantization of the decoder. It sometimes writes ప్రశ్న as ప్రచ్ఛన; the command words accept both.
- Long answers in Indian languages are cut into pieces of about 10 s at pauses. Whisper writes many tokens per word in these scripts, and without the cut it stopped before the end of a long answer.
- The Hindi model sometimes leaves out numbers said inside a long sentence ("उन्नीस सौ सैंतालीस"). A number said alone is correct. Read-back lets the student hear this and say it again.
- MMS-TTS voices are CC-BY-NC (non-commercial). A commercial launch needs another voice (system voices, AI4Bharat Indic-TTS, or Sarvam).
- The first start downloads the models (about 250 MB to 900 MB). After that, they load from the browser cache.
