// Reusable persistent module worker with sequential queue & clean abort handling.
// Avoids re-parsing qpdf.wasm (2.8 MB) and pdf-lib on every single operation.
let sharedWorker = null;
let jobSeq = 0;
const pending = new Map();

function ensureWorker() {
  if (sharedWorker) return sharedWorker;
  const worker = new Worker(new URL('./processing.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    const entry = pending.get(data.id);
    if (!entry) return;
    if (data.progress !== undefined) {
      entry.progress(data.progress, data.message);
      return;
    }
    pending.delete(data.id);
    entry.cleanup();
    if (data.error) entry.reject(new Error(data.error));
    else entry.resolve(data.result);
  };
  worker.onerror = () => {
    const err = new Error('Processing stopped. Try a smaller document or reload this page.');
    for (const entry of pending.values()) {
      entry.cleanup();
      entry.reject(err);
    }
    pending.clear();
    worker.terminate();
    if (sharedWorker === worker) sharedWorker = null;
  };
  sharedWorker = worker;
  return worker;
}

function resetWorker(reason) {
  if (!sharedWorker) return;
  const worker = sharedWorker;
  sharedWorker = null;
  worker.terminate();
  for (const entry of pending.values()) {
    entry.cleanup();
    entry.reject(reason);
  }
  pending.clear();
}

export function job(action, payload, signal, progress = () => {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Cancelled', 'AbortError'));
    const id = ++jobSeq;
    const worker = ensureWorker();
    const abort = () => resetWorker(new DOMException('Cancelled', 'AbortError'));
    const cleanup = () => signal?.removeEventListener('abort', abort);
    signal?.addEventListener('abort', abort, { once: true });
    pending.set(id, { resolve, reject, progress, cleanup });
    worker.postMessage({ id, action, payload });
  });
}
