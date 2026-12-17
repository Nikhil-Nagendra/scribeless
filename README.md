# Scribeless

Scribeless is a web app. A blind or low-vision student — or any student who cannot write, for example after an accident — uses it to write an exam by talking to it, in English, Hindi, Kannada, Tamil or Telugu.

- The student speaks. The app writes the words down **exactly as spoken**.
- The app reads the words back, so the student can check them.
- Spoken maths becomes LaTeX by **fixed rules**. The same words always give the same LaTeX.
- The app **never rewrites, corrects or improves** the student's words. It is a scribe, not an assistant.

**Live demo:** https://scribeless.me/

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
App:  आपने हिन्दी चुनी। अपने नाम की स्पेलिंग बोलिए। एक बार में एक अक्षर बोलिए।
You:  एस ए जी ए आर
App:  मैंने सुना S, A, G, A, R। आपका नाम Sagar है। क्या यह सही है? हाँ या नहीं बोलिए।
You:  हाँ।
App:  अपना रोल नंबर बोलिए। एक बार में एक अंक या अक्षर बोलिए।
You:  एक दो तीन ए
App:  मैंने सुना 1, 2, 3, A। क्या यह सही है? हाँ या नहीं बोलिए।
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

   **No waiting:** the speech model starts downloading when the page opens. After Start, the conversation begins at once and the model finishes loading during the welcome. Later visits load from the browser cache.
2. **Transcribe.** Open-source Whisper runs in the browser (WebGPU or WebAssembly). For each language the app picks the best model:

   Defaults were chosen by testing clips spoken by Indian voices (Rishi en-IN, Lekha hi-IN, Soumya kn-IN, Vani ta-IN, Geeta te-IN):

   | Language | Default model (in the browser) | Test result |
   | --- | --- | --- |
   | English (India) | Whisper small.en + Indian-names prompt | "My name is Sagar." (without the prompt: "Saga"), ~0.9 s |
   | Hindi | Whisper small Hindi (vasista22, IIT Madras) | "मेरा नाम सागर है", full science sentence exact, 1–3 s |
   | Kannada | Whisper base Kannada (vasista22, IIT Madras) | "ಮುಂದಿನ ಪ್ರಶ್ನೆ" exact, ~0.6 s |
   | Tamil | AI4Bharat IndicConformer Tamil (runs in the browser, about 200 MB). Whisper small is the other choice | On FLEURS test clips the word error rate is 22.7%, against 74.8% for Whisper small. About 0.1x real time on one thread |
   | Telugu | Whisper base Telugu (IIT Madras fine-tune, converted to ONNX by us and served by this site) | "నా పేరు సాగర్." exact, ~1 s; a 24 s history answer near-exact. Works without a GPU |

   Whisper gets a **context prompt** (the question text, and Indian names during sign-in), so it spells "Sagar", "photosynthesis" or "Lakshmi" correctly. The prompt is never written into the answer.
   **Optional:** Sarvam AI's Saaras v4 (cloud, trained on Indian speech) if the helper pastes an API key. Off by default; the app warns that audio then leaves the device. The local model stays loaded as the backup.
3. **Decide: command or answer.** A take is a command **only if the whole take is a command phrase** ("next question", "अगला प्रश्न", "ಮುಂದಿನ ಪ್ರಶ್ನೆ"). "Next, we add 5 to both sides" is an answer. Rules: [src/lib/commands.ts](src/lib/commands.ts).
4. **Write.** Written questions: the exact words, with spoken maths turned into LaTeX by fixed rules ([src/lib/math](src/lib/math)). Multiple choice: "option B" / "बी" / "ಬಿ". True/false: "true" / "सही" / "ತಪ್ಪು".
5. **Read back.** English: Kokoro-82M (default, American), Kokoro with a Hindi voice (`hf_alpha`, speaks English with an Indian accent), Piper Indian English (`en_IN-spicor`), or the system voice. The helper chooses on the setup page. The app downloads the chosen voice there the first time. Later it loads from the browser cache and works offline. If an Indian voice fails, Kokoro `af_heart` speaks instead. Hindi, Kannada, Tamil, Telugu: Meta MMS-TTS in the browser, Piper (a female voice, helper's choice), the system voice, or Sarvam Bulbul (opt-in). If Piper fails, MMS speaks. If MMS fails too, the system voice speaks (only if the device has one). Mixed text is split by script, so English words and digits inside a Hindi sentence are still spoken.

| Part | Tool | Licence |
| --- | --- | --- |
| Speech-to-text | Whisper large-v3-turbo / small / base (OpenAI); Hindi, Kannada, Telugu fine-tunes by vasista22 / IIT Madras (ONNX) | MIT / Apache-2.0 |
| Speech-to-text (Hindi, Kannada, Tamil, Telugu) | AI4Bharat IndicConformer, int8 ONNX files from [parismitaglobalsolutions/indicconformer-sherpa-onnx](https://huggingface.co/parismitaglobalsolutions/indicconformer-sherpa-onnx) (about 200 MB per language; the revision is pinned). The default for Tamil. An option for the other three. The audio features come from `nemo80.onnx` (from the Python package onnx-asr), served by this site from `public/models/scribeless/nemo80` | AI4Bharat model MIT; the ONNX export repo Apache-2.0; onnx-asr MIT. Attribution: model by AI4Bharat, int8 export by parismitaglobalsolutions, preprocessor by onnx-asr (istupakov). |
| Speech-to-text (English, optional) | NVIDIA Parakeet TDT 0.6B v2, int8 ONNX files from [istupakov/parakeet-tdt-0.6b-v2-onnx](https://huggingface.co/istupakov/parakeet-tdt-0.6b-v2-onnx) (about 670 MB). The helper chooses it on the setup page. Not the default. Decoding code ported from the Python package onnx-asr (MIT) | **CC-BY-4.0**. Attribution: model by NVIDIA, ONNX conversion by istupakov. |
| Text-to-speech | Kokoro-82M (English, and its Hindi voice `hf_alpha` for Indian-accent English); MMS-TTS hin/kan/tam/tel (Indian languages) | Apache-2.0 / CC-BY-NC-4.0 |
| Text-to-speech (Indian English) | Piper `en_IN-spicor` voice from [navgurukul-ai-labs/text-to-speech-en-IN-piper](https://huggingface.co/navgurukul-ai-labs/text-to-speech-en-IN-piper); espeak-ng phonemizer (`@diffusionstudio/piper-wasm`, MIT build of espeak-ng, GPL-3.0 code) | **AGPL-3.0** (model card). The project owner accepted this licence for this voice. Source stays open and linked here. |
| Text-to-speech (Piper, Indian languages) | Piper voices from [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices), same espeak-ng phonemizer. Hindi `hi_IN-priyamvada-medium` (64 MB). Kannada `kn_IN-google-medium` (77 MB, female speaker `knf_09696`). Tamil `ta_IN-google-medium` (77 MB, female speaker `taf_04125`). Telugu `te_IN-padmavathi-medium` (64 MB) | Hindi **CC-BY-NC-SA-4.0** (non-commercial use only). Kannada and Tamil CC-BY-SA-4.0 (OpenSLR 79 and 65). Telugu CC-BY-4.0 (IndicVoices-R). From each MODEL_CARD. |
| Optional cloud | Sarvam Saaras v4 (STT), Bulbul v3 (TTS) — only with the helper's own key | commercial API |
| Model runtime | transformers.js 3, ONNX Runtime Web | Apache-2.0 / MIT |
| Maths display | KaTeX (HTML and MathML) | MIT |
| UI | React 19, Vite | MIT |

## Use it in an exam

1. **Helper:** open the app, choose the paper (10 demo papers: Maths 10 and 12, Science, English, Social Science, Hindi, Kannada, Tamil, Telugu, and a 3-question quick demo) and the language. Optionally type the student's name and roll number. Press **Start**.
2. **Student:** from here on, only talk. The app asks the language. Then it asks the student to spell the name, one letter at a time, and to say "space" between two names. Then it asks for the roll number, one digit or letter at a time. The app reads each value back once. Example: "I heard S, A, G, A, R. Your name is Sagar. Is that correct?" The student says "yes", "okay", "next" or "correct" to continue. The same words in Hindi, Kannada, Tamil and Telugu also work. "No" asks again. The student can also spell a new value instead.
3. An optional spoken guide (about one minute) with a practice answer and a practice command.
4. The student says **"start"**. The timer starts and the app reads question 1.

### Things the student can say during the exam

| Say (English — Hindi, Kannada, Tamil and Telugu phrases also work) | Action |
| --- | --- |
| anything else | Written in the answer, word for word, then read back |
| "read the question" | Reads the question again |
| "read my answer" | Reads the full answer |
| "read it again" / "pardon" | Repeats what the app said last |
| "next question" / "previous question" / "go to question 3" | Moves between questions |
| "undo" / "put it back" | Removes the last part / restores it |
| "maths mode" / "text mode" | All speech is maths / say "math … end math" around maths |
| "how much time" | Time left |
| "help" | Lists the commands |
| "finish exam" | Says which questions have no answer, then asks once: finish? Yes finishes. No asks "which question?" and goes to the number you say. "Go to question 3" also works. Silence keeps going |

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

## Works on

Use Chrome, Edge, Brave or Chromium on Windows, macOS, Linux or ChromeOS. The admin page has a "This device" card. It checks your computer and shows the exact fix for any problem.

- **Firefox and Safari:** they work, but Chrome or Edge is better. They lack WebGPU (fast models) and folder saving.
- **Linux:** the models run on the processor if there is no graphics driver. To use the graphics card, install the Vulkan driver. Then start the browser with `--enable-unsafe-webgpu --enable-features=Vulkan`. Put the flags in `~/.config/chromium-flags.conf` or `~/.config/chrome-flags.conf`.
- **Linux voices:** the backup voice is silent without a speech service. Install `speech-dispatcher` and `espeak-ng` (`sudo apt install ...`, `sudo pacman -S ...` or `sudo dnf install ...`). Then restart the browser.
- **Windows:** if the graphics card is not found, update the browser and the graphics driver. Check `chrome://gpu`. For a voice, open Settings > Time & language > Speech and add one.
- **macOS:** same graphics advice as Windows. For a voice, open System Settings > Accessibility > Spoken Content and choose a System voice.
- **Brave:** to save to a folder, open `brave://flags/#file-system-access-api`, set it to Enabled, and relaunch.

## Accuracy

- Use **Whisper small** or **large v3 turbo** for the best accuracy. They need more download and a faster device.
- Use a headset microphone in a quiet room.
- Speak maths in short parts. Use "end root", "end power", "end fraction" to close long groups.
- Each part shows the exact words heard, so a reviewer can find speech-to-text errors.

## Security and privacy

- By default no server receives audio or text. All processing is in the browser.
- No secret keys are needed. No accounts. No tracking. The optional Sarvam key is typed by the helper, kept only in that browser, and sent only to api.sarvam.ai.
- A strict Content Security Policy allows only this site, Hugging Face (model download) and api.sarvam.ai (only used when turned on).
- The Docker image runs nginx as a non-root user, with a read-only file system and no Linux capabilities.
- Exam files from teachers are checked for type and size before use.

See [SECURITY.md](SECURITY.md).

## Project layout

```
src/lib/math/      fixed rules: spoken maths to LaTeX, and LaTeX to speech (with tests)
src/lib/commands.ts voice commands in 5 languages (fixed rules; strict whole-take match)
src/lib/i18n.ts     spoken prompts in English, Hindi, Kannada, Tamil, Telugu
src/lib/options.ts  multiple-choice and true/false answers
src/lib/fields.ts   read the spelled name and roll number (sign-in only)
src/lib/confirm.ts  read yes / no answers in five languages (sign-in only)
src/voice/         voice detector + recorder, turn-taking, Whisper / Kokoro / Piper / MMS workers, Sarvam client
src/exam/          exam format (written, multiple choice, true/false) and 10 demo papers
src/store/         session autosave, audio storage (IndexedDB), export
src/ui/            setup + voice sign-in, guide, exam and finish screens
deploy/nginx.conf  web server with security headers
docs/              pitch deck
```

## Limits (prototype)

- Spoken maths rules are English only. Answers in Indian languages are written as text.
- The Hindi, Kannada, Tamil and Telugu prompts were written by the team and need review by native-speaker teachers.
- Tamil uses AI4Bharat IndicConformer by default. It is much more accurate than Whisper small, but it writes numbers as words (for example "நாற்பது", not "40"). The Hindi, Kannada and Telugu versions are an option on the setup page; they are about as accurate as the Whisper models. Each model is about 200 MB and downloads on first use.
- The Telugu model (`public/models/scribeless/whisper-telugu-base`, about 160 MB) is in this repository, because no browser-ready copy is on Hugging Face. We converted `vasista22/whisper-telugu-base` (Apache-2.0) with `optimum-cli export onnx` and 8-bit quantization of the decoder. It sometimes writes ప్రశ్న as ప్రచ్ఛన; the command words accept both.
- Long answers in Indian languages are cut into pieces of about 10 s at pauses. Whisper writes many tokens per word in these scripts, and without the cut it stopped before the end of a long answer.
- The Hindi model sometimes leaves out numbers said inside a long sentence ("उन्नीस सौ सैंतालीस"). A number said alone is correct. Read-back lets the student hear this and say it again.
- MMS-TTS voices are CC-BY-NC (non-commercial). A commercial launch needs another voice (system voices, AI4Bharat Indic-TTS, or Sarvam).
- The first start downloads the models (about 250 MB to 900 MB). After that, they load from the browser cache.
