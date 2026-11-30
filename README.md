# Scribeless

Scribeless is a web app. A blind or low-vision student uses it to write an exam by voice.

- The student speaks. The app writes the words down **exactly as spoken**.
- The app reads the words back, so the student can check them.
- Spoken maths becomes LaTeX by **fixed rules**. The same words always give the same LaTeX.
- The app **never rewrites, corrects or improves** the student's words. It is a scribe, not an assistant.

**Live demo:** https://nikhil-nagendra.github.io/scribeless/
**Pitch deck:** [docs/pitch-deck.pdf](docs/pitch-deck.pdf)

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

## How it works

1. **Record.** The app records the microphone while the student holds the space bar. The app keeps the audio of each part, so a person can listen to it again.
2. **Prepare.** The app removes silence at the start and the end. It changes the audio to 16 kHz. If the audio has no speech, the app writes nothing. (Whisper can invent words from silence. This step stops that.)
3. **Transcribe.** Open-source **Whisper** changes the speech to text. It runs in the browser with [transformers.js](https://github.com/huggingface/transformers.js), on the graphics card (WebGPU) or on the processor (WebAssembly). The audio does not leave the device.
4. **Format.** A rule-based formatter ([src/lib/math](src/lib/math)) finds maths and changes it to LaTeX. It does not use AI. Text outside maths stays the same, character for character.
5. **Read back.** Open-source **Kokoro-82M** reads the result aloud. Maths is read from the LaTeX, so the student hears what the app **wrote**, not what it heard. If Kokoro is not available, the system voice is used.

| Part | Tool | Licence |
| --- | --- | --- |
| Speech-to-text | Whisper base.en / small.en / large-v3-turbo (ONNX) | MIT |
| Text-to-speech | Kokoro-82M v1.0 (ONNX, 8-bit) | Apache-2.0 |
| Model runtime | transformers.js 3, ONNX Runtime Web | Apache-2.0 / MIT |
| Maths display | KaTeX (HTML and MathML) | MIT |
| UI | React 19, Vite | MIT |

## Use it in an exam

| Key | Action |
| --- | --- |
| Hold **Space** | Speak. Release to stop. Or tap Space to start, and tap again to stop. |
| **M** | Change between text mode and maths mode. |
| **R** | Read the full answer. |
| **L** | Read the last part. |
| **Q** | Read the question. |
| **U** / **Y** | Remove the last part / put it back. |
| **A** | Play the last recording. |
| **N** / **P** | Next / previous question. |
| **T** | Time left. |
| **Esc** | Stop the voice. |
| **H** | Help. |
| **E** | Finish the exam (press two times). |

**Text mode:** say "math" before maths and "end math" after it. Say "equation" … "end equation" for display maths.
**Maths mode:** all that you say is maths.

**Voice commands:** say only the command, for example "next question" or "read back". If the full part matches a command, the app does the action and writes nothing. You can turn this off.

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

## Security and privacy

- No server receives audio or text. All processing is in the browser.
- No secret keys. No accounts. No tracking.
- A strict Content Security Policy allows only this site, Hugging Face (model download) and jsDelivr (ONNX Runtime files).
- The Docker image runs nginx as a non-root user, with a read-only file system and no Linux capabilities.
- Exam files from teachers are checked for type and size before use.

See [SECURITY.md](SECURITY.md).

## Project layout

```
src/lib/math/      fixed rules: spoken maths to LaTeX, and LaTeX to speech (with tests)
src/lib/commands.ts voice commands (whole-part match only)
src/voice/         recorder, Whisper worker, Kokoro worker, earcons
src/store/         session autosave, audio storage (IndexedDB), export
src/ui/            setup, exam and finish screens
deploy/nginx.conf  web server with security headers
docs/              pitch deck
```

## Limits (prototype)

- English only.
- The first start downloads the models (about 230 MB to 660 MB). After that, they load from the browser cache.
- On a slow device without WebGPU, use Whisper base.
