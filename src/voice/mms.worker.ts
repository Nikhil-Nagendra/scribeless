/// <reference lib="webworker" />
// Indian-language voice worker. It runs Meta MMS-TTS (open weights, VITS) in the browser.
import { pipeline, env } from '@huggingface/transformers';
import { MMS_MODELS, MMS_REVISION, type MmsRequest, type MmsResponse } from './types';
import type { Lang } from '../lib/i18n';

env.allowLocalModels = false;
if (env.backends.onnx.wasm && !import.meta.env.DEV) env.backends.onnx.wasm.wasmPaths = `${import.meta.env.BASE_URL}ort/`;
if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = 1;

const ctx = self as unknown as DedicatedWorkerGlobalScope;
type Tts = ((text: string) => Promise<{ audio: Float32Array; sampling_rate: number }>) & { dispose(): Promise<void> };
const HELLO: Partial<Record<Lang, string>> = { hi: 'नमस्ते', kn: 'ನಮಸ್ಕಾರ', ta: 'வணக்கம்', te: 'నమస్కారం' };
const voices = new Map<Lang, Tts>();
let lock: Promise<unknown> = Promise.resolve();

const post = (m: MmsResponse, t: Transferable[] = []) => ctx.postMessage(m, t);

async function load(lang: Lang) {
  if (voices.has(lang)) return void post({ type: 'ready', lang });
  // Keep one voice. An exam uses one language, and each voice holds about 100-350 MB.
  for (const [l, v] of voices) {
    await v.dispose().catch(() => undefined);
    voices.delete(l);
  }
  const model = MMS_MODELS[lang];
  if (!model) throw new Error(`No voice for ${lang}`);
  const files = new Map<string, { loaded: number; total: number }>();
  const make = pipeline as unknown as (t: string, m: string, o: unknown) => Promise<Tts>;
  // These repos do not all have the same files. Try full precision first (clearest voice), then 8-bit.
  let tts: Tts | null = null;
  let err: unknown;
  // WebGPU does not run this model (int64 GatherND), so use the processor.
  // Full precision is about 108 MB, 8-bit about 36 MB. 8-bit first would save memory, but its voice
  // quality is not tested yet. The Telugu repo has no 8-bit file.
  const plans: [string, string][] = [['wasm', 'fp32'], ['wasm', 'q8']];
  for (const [device, dtype] of plans) {
    try {
      tts = await make('text-to-speech', model, {
        // Repos owned by one person are pinned to a reviewed commit, so a later push cannot change the voice.
        revision: MMS_REVISION[lang] ?? 'main',
        dtype,
        device,
        progress_callback: (x: { status: string; file?: string; loaded?: number; total?: number }) => {
          if (x.status !== 'progress' || !x.file) return;
          files.set(x.file, { loaded: x.loaded ?? 0, total: x.total ?? 0 });
          let loaded = 0;
          let total = 0;
          for (const f of files.values()) {
            loaded += f.loaded;
            total += f.total;
          }
          post({ type: 'progress', loaded, total });
        },
      });
      // Warm up, and find GPU faults now, not in the exam.
      await tts(HELLO[lang] ?? 'नमस्ते');
      break;
    } catch (e) {
      tts = null;
      err = e;
    }
  }
  if (!tts) throw err instanceof Error ? err : new Error(String(err));
  voices.set(lang, tts);
  post({ type: 'ready', lang });
}

async function speak(id: number, lang: Lang, text: string) {
  const tts = voices.get(lang);
  if (!tts) throw new Error('Voice is not loaded');
  const job = lock.then(() => tts(text));
  lock = job.catch(() => undefined);
  const out = await job;
  const pcm = out.audio;
  post({ type: 'audio', id, audio: pcm, sampleRate: out.sampling_rate }, [pcm.buffer]);
}

ctx.onmessage = async (e: MessageEvent<MmsRequest>) => {
  const m = e.data;
  try {
    if (m.type === 'load') await load(m.lang);
    else await speak(m.id, m.lang, m.text);
  } catch (err) {
    post({ type: 'error', id: m.type === 'speak' ? m.id : undefined, message: String((err as Error)?.message ?? err) });
  }
};
