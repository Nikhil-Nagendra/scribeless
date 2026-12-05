# Security

## Threat model

Scribeless is used in exams. These are the main risks:

1. **Answer change.** Software must not change the student's words. The formatter uses fixed rules only. Text outside maths is not changed. Tests check this. Each part keeps the exact words from speech-to-text and the audio, so a reviewer can check them.
2. **Data leak.** Audio and answers stay on the device (localStorage and IndexedDB). By default the app sends no data to a server. The exception is Sarvam: when the helper types a Sarvam key and turns it on, audio and text go to api.sarvam.ai. The key is kept in sessionStorage, so the browser deletes it when the tab closes. The Content Security Policy blocks connections to other hosts.
3. **Unsafe input.** Exam files from teachers are JSON. The app checks their type, size and length. Question text is escaped. Maths is drawn by KaTeX with `trust: false`, so LaTeX cannot add links, HTML or scripts. The LaTeX answer sheet writes out TeX commands that read or write files or change how TeX reads input (`\input`, `\write`, `\def`, `\catcode`, `^^` and others) as visible text, so an invigilator can compile it safely. Tests: `src/store/export.test.ts`.
4. **Supply chain.** ONNX Runtime files are served by this site (`public/ort`, copied from the npm package at build time). Models load from Hugging Face over HTTPS. Voice models from repositories that one person owns (Tamil and Telugu MMS) are pinned to a tested commit (`MMS_REVISION` in `src/voice/types.ts`). Models from the `onnx-community` and `Xenova` organisations load from `main`. For a locked exam centre, host all model files on the local server.
5. **Lost answers.** The session is saved after each change. If the browser refuses (storage full or blocked), the app shows a warning on the screen. If the speech worker crashes, the app starts it again and loads the model again, so the conversation does not stop.

## Headers (Docker / nginx)

- `Content-Security-Policy` (self, Hugging Face and api.sarvam.ai only; `object-src 'none'`; `frame-ancestors 'none'`)
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`
- `Permissions-Policy: microphone=(self)`, all other devices off
- nginx runs as a non-root user, read-only file system, `cap_drop: ALL`, `no-new-privileges`

GitHub Pages cannot set headers, so the build also adds the policy as a `<meta>` tag.

## Known items

- `npm audit` reports `sharp` and `tar` (through transformers.js and `onnxruntime-node`). The app does not use them: they are for Node.js and are not in the browser bundle. `npm ci --ignore-scripts` stops their install scripts.
- `style-src` allows `'unsafe-inline'`, because KaTeX writes inline styles.

## Report a problem

Open an issue on GitHub. Do not put student data in the issue.
