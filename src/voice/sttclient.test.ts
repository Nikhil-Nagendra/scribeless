import { describe, expect, it } from 'vitest';
import { SttClient, type WorkerLike } from './engine';

/** A fake speech worker. Tests read what the client sent and answer by hand. */
class FakeWorker implements WorkerLike {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: ((e: MessageEvent) => void) | null = null;
  sent: { type: string; id?: number; model?: string }[] = [];
  terminated = false;
  postMessage(msg: unknown) {
    this.sent.push(msg as never);
  }
  terminate() {
    this.terminated = true;
  }
  reply(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }
  crash(message = 'out of memory') {
    this.onerror?.({ message, preventDefault() {} } as ErrorEvent);
  }
}

function setup() {
  const workers: FakeWorker[] = [];
  const client = new SttClient(() => {
    const w = new FakeWorker();
    workers.push(w);
    return w;
  });
  return { client, workers, last: () => workers[workers.length - 1] };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

async function ready(c: ReturnType<typeof setup>, model = 'm1') {
  const p = c.client.load(model, false);
  await tick();
  c.last().reply({ type: 'ready', model, device: 'wasm' });
  await p;
}

describe('SttClient', () => {
  it('shares one load for the same model (preload, then Start)', async () => {
    const c = setup();
    const a = c.client.load('m1', false);
    const b = c.client.load('m1', false);
    expect(a).toBe(b);
    await tick();
    expect(c.last().sent.filter((m) => m.type === 'load')).toHaveLength(1);
    c.last().reply({ type: 'ready', model: 'm1', device: 'wasm' });
    await a;
    expect(c.client.model).toBe('m1');
  });

  it('returns results in order and matches them by id', async () => {
    const c = setup();
    await ready(c);
    const p1 = c.client.transcribe(new Float32Array(10), 'en');
    const p2 = c.client.transcribe(new Float32Array(10), 'en');
    await tick();
    // Only one job is in the worker at a time.
    const jobs = () => c.last().sent.filter((m) => m.type === 'transcribe');
    expect(jobs()).toHaveLength(1);
    c.last().reply({ type: 'result', id: jobs()[0].id, text: 'one', ms: 5 });
    expect((await p1).text).toBe('one');
    await tick();
    expect(jobs()).toHaveLength(2);
    c.last().reply({ type: 'result', id: jobs()[1].id, text: 'two', ms: 5 });
    expect((await p2).text).toBe('two');
  });

  it('rejects one take on a worker error and goes on with the next take', async () => {
    const c = setup();
    await ready(c);
    const p1 = c.client.transcribe(new Float32Array(10));
    await tick();
    const id = c.last().sent.find((m) => m.type === 'transcribe')!.id;
    c.last().reply({ type: 'error', id, message: 'bad audio' });
    await expect(p1).rejects.toThrow('bad audio');
    const p2 = c.client.transcribe(new Float32Array(10));
    await tick();
    const id2 = c.last().sent.filter((m) => m.type === 'transcribe')[1].id;
    c.last().reply({ type: 'result', id: id2, text: 'ok', ms: 1 });
    expect((await p2).text).toBe('ok');
  });

  it('does not hang when the worker crashes: it fails the take, starts a new worker and loads the model again', async () => {
    const c = setup();
    await ready(c);
    const first = c.last();
    const p = c.client.transcribe(new Float32Array(10));
    await tick();
    first.crash();
    await expect(p).rejects.toThrow(/speech worker stopped/);
    expect(first.terminated).toBe(true);
    expect(c.workers).toHaveLength(2);
    expect(c.client.model).toBeNull();
    // The new worker gets the same model again by itself.
    await tick();
    expect(c.last().sent).toEqual([{ type: 'load', model: 'm1', preferGpu: false }]);
    // A take that comes during the reload waits for it.
    const p2 = c.client.transcribe(new Float32Array(10));
    await tick();
    c.last().reply({ type: 'ready', model: 'm1', device: 'wasm' });
    await tick();
    await tick();
    const job = c.last().sent.find((m) => m.type === 'transcribe');
    expect(job).toBeDefined();
    c.last().reply({ type: 'result', id: job!.id, text: 'back', ms: 1 });
    expect((await p2).text).toBe('back');
  });

  it('ignores late messages from a crashed worker', async () => {
    const c = setup();
    await ready(c);
    const old = c.last();
    old.crash();
    old.reply({ type: 'ready', model: 'zombie', device: 'webgpu' });
    expect(c.client.model).not.toBe('zombie');
  });

  it('does not load again in a loop when the worker crashes during the load', async () => {
    const c = setup();
    const p = c.client.load('huge', false);
    await tick();
    c.last().crash();
    await expect(p).rejects.toThrow();
    await tick();
    expect(c.workers).toHaveLength(2);
    expect(c.last().sent).toEqual([]);
  });

  it('starts a new worker when the model changes, to free the old model memory', async () => {
    const c = setup();
    await ready(c, 'hindi');
    const old = c.last();
    const p = c.client.load('english', false);
    await tick();
    expect(old.terminated).toBe(true);
    expect(c.workers).toHaveLength(2);
    expect(c.last().sent).toEqual([{ type: 'load', model: 'english', preferGpu: false }]);
    c.last().reply({ type: 'ready', model: 'english', device: 'wasm' });
    await p;
    expect(c.client.model).toBe('english');
  });

  it('keeps the worker when only the GPU choice changes for the same model', async () => {
    const c = setup();
    await ready(c, 'm1');
    const p = c.client.load('m1', true);
    await tick();
    expect(c.workers).toHaveLength(1);
    c.last().reply({ type: 'ready', model: 'm1', device: 'webgpu' });
    await p;
  });

  it('rejects a take when no model was ever loaded', async () => {
    const c = setup();
    await expect(c.client.transcribe(new Float32Array(10))).rejects.toThrow('not loaded');
  });
});
