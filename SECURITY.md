# Security

## Threat model

Scribeless is used in exams. These are the main risks:

1. **Answer change.** Software must not change the student's words. The formatter uses fixed rules only. Text outside maths is not changed. Tests check this. Each part keeps the exact words from speech-to-text and the audio, so a reviewer can check them.
2. **Data leak.** Audio and answers stay on the device (localStorage and IndexedDB). The app sends no data to a server. The Content Security Policy blocks connections to other hosts.
3. **Unsafe input.** Exam files from teachers are JSON. The app checks their type, size and length. Question text is escaped. Maths is drawn by KaTeX with `trust: false`, so LaTeX cannot add links, HTML or scripts.
4. **Supply chain.** Models load from Hugging Face over HTTPS. ONNX Runtime files load from jsDelivr. For a locked exam centre, host these files on the local server.

## Headers (Docker / nginx)

- `Content-Security-Policy` (self, Hugging Face, jsDelivr only; `object-src 'none'`; `frame-ancestors 'none'`)
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`
- `Permissions-Policy: microphone=(self)`, all other devices off
- nginx runs as a non-root user, read-only file system, `cap_drop: ALL`, `no-new-privileges`

GitHub Pages cannot set headers, so the build also adds the policy as a `<meta>` tag.

## Known items

- `npm audit` reports `sharp` (a dependency of transformers.js). The app does not use `sharp`: it is for Node.js image work and is not in the browser bundle.

## Report a problem

Open an issue on GitHub. Do not put student data in the issue.
