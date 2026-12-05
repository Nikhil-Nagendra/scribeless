import { describe, expect, it } from 'vitest';
import { degenerate, mainDevice, plans, salvage } from './sttplan';
import { LOCAL_TELUGU, STT_MODELS } from './types';

describe('degenerate: real answers are not broken output', () => {
  // Each of these was dropped by the old rule, and the student's words were lost.
  it.each([
    '100000000',
    'the answer is 10000000000 rupees',
    'Wait........ then we add',
    'no no no no',
    'x x x x is four x',
    'very very very very good',
    'हाँ हाँ हाँ हाँ',
    'aaaah I see',
    'ఒకటి ఒకటి ఒకటి',
  ])('keeps %j', (t) => {
    expect(degenerate(t)).toBe(false);
  });
});

describe('degenerate: Whisper loops and half characters are found', () => {
  it.each([
    'मेरा नाम ददददददददददददददददद',
    'the the the the the the the the the',
    'next question next question next question next question next question next question next question next question',
    'బాగుంది � ఉంది',
  ])('flags %j', (t) => {
    expect(degenerate(t)).toBe(true);
  });
});

describe('salvage keeps the words before a loop', () => {
  it('cuts a letter loop after one letter', () => {
    expect(salvage('मेरा नाम दददददददददददददददद')).toBe('मेरा नाम द');
  });
  it('cuts a phrase loop after one copy', () => {
    expect(salvage('so the area is is is is is is is is is is')).toBe('so the area is');
    expect(salvage('a b c a b c a b c a b c a b c a b c a b c a b c a b c')).toBe('a b c');
  });
  it('removes half characters only', () => {
    expect(salvage('బాగుంది� ఉంది')).toBe('బాగుంది ఉంది');
  });
  it('gives clean output back unchanged', () => {
    expect(salvage('x squared plus 2 x')).toBe('x squared plus 2 x');
  });
  it('gives output that is not degenerate', () => {
    for (const t of ['the the the the the the the the the', 'ददददददददददददददद', 'ok �� ok']) {
      expect(degenerate(salvage(t))).toBe(false);
    }
  });
});

describe('plans', () => {
  const noGpu = { ok: false, f16: false };
  const gpu = { ok: true, f16: false };
  const gpu16 = { ok: true, f16: true };

  it('uses only the processor without a GPU, for every model except large', () => {
    for (const m of STT_MODELS.filter((x) => !x.gpuOnly)) {
      const p = plans(m.id, noGpu, true);
      expect(p).toHaveLength(1);
      expect(mainDevice(p[0])).toBe('wasm');
    }
  });

  it('uses the processor when the helper turns the GPU off', () => {
    expect(plans('onnx-community/whisper-small', gpu16, false).map(mainDevice)).toEqual(['wasm']);
  });

  it('serves the local Telugu model as fp32 encoder + q8 decoder only', () => {
    for (const p of [...plans(LOCAL_TELUGU, noGpu, true), ...plans(LOCAL_TELUGU, gpu16, true)]) {
      expect(p.dtype).toEqual({ encoder_model: 'fp32', decoder_model_merged: 'q8' });
    }
    // The 8-bit decoder is slow on WebGPU, so only the encoder goes to the GPU.
    expect(plans(LOCAL_TELUGU, gpu, true)[0].device).toEqual({ encoder_model: 'webgpu', decoder_model_merged: 'wasm' });
  });

  it('never gives a fine-tune a half-precision encoder', () => {
    for (const m of ['onnx-community/whisper-hindi-small-ONNX', 'onnx-community/whisper-kannada-base-ONNX']) {
      for (const p of plans(m, gpu16, true)) expect(p.dtype.encoder_model).not.toBe('fp16');
    }
  });

  it('tries fp16 first for original models on an f16 GPU, then falls back to the processor', () => {
    const p = plans('onnx-community/whisper-small', gpu16, true);
    expect(p[0].dtype.encoder_model).toBe('fp16');
    expect(mainDevice(p.at(-1)!)).toBe('wasm');
  });

  it('never runs large on the processor', () => {
    for (const g of [gpu, gpu16]) {
      for (const p of plans('onnx-community/whisper-large-v3-turbo', g, true)) expect(mainDevice(p)).toBe('webgpu');
    }
  });

  it('uses an fp32 encoder for base models and q8 for small models on the processor', () => {
    expect(plans('onnx-community/whisper-base.en', noGpu, true)[0].dtype.encoder_model).toBe('fp32');
    expect(plans('onnx-community/whisper-small.en', noGpu, true)[0].dtype.encoder_model).toBe('q8');
  });
});
