export function job(action, payload, signal, progress = () => {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Cancelled','AbortError'));
    const worker = new Worker(new URL('./processing.worker.js', import.meta.url), {type:'module'});
    const cleanup = () => { worker.terminate(); signal?.removeEventListener('abort', abort); };
    const abort = () => { cleanup(); reject(new DOMException('Cancelled','AbortError')); };
    signal?.addEventListener('abort', abort, {once:true});
    worker.onmessage = ({data}) => { if (data.progress !== undefined) { progress(data.progress, data.message); return; } cleanup(); data.error ? reject(new Error(data.error)) : resolve(data.result); };
    worker.onerror = () => { cleanup(); reject(new Error('Processing stopped. Try a smaller document or reload this page.')); };
    worker.postMessage({action,payload});
  });
}
