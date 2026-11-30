export type SttModelId =
  | 'onnx-community/whisper-base.en'
  | 'onnx-community/whisper-small.en'
  | 'onnx-community/whisper-large-v3-turbo';

export const STT_MODELS: { id: SttModelId; label: string; size: string; gpuOnly: boolean }[] = [
  { id: 'onnx-community/whisper-base.en', label: 'Whisper base (fast)', size: 'about 140 MB', gpuOnly: false },
  { id: 'onnx-community/whisper-small.en', label: 'Whisper small (accurate)', size: 'about 250 to 330 MB', gpuOnly: false },
  { id: 'onnx-community/whisper-large-v3-turbo', label: 'Whisper large v3 turbo (most accurate, needs GPU)', size: 'about 570 MB', gpuOnly: true },
];

export type SttRequest =
  | { type: 'load'; model: SttModelId; preferGpu: boolean }
  | { type: 'transcribe'; id: number; audio: Float32Array; model: SttModelId };

export type SttResponse =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; model: SttModelId; device: 'webgpu' | 'wasm' }
  | { type: 'result'; id: number; text: string; ms: number }
  | { type: 'error'; id?: number; message: string };

export type TtsRequest =
  | { type: 'load'; preferGpu: boolean }
  | { type: 'speak'; id: number; text: string; voice: string; speed: number };

export type TtsResponse =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; device: 'webgpu' | 'wasm' }
  | { type: 'chunk'; id: number; audio: Float32Array; sampleRate: number }
  | { type: 'done'; id: number }
  | { type: 'error'; id?: number; message: string };
