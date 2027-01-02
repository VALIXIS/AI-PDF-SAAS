import { processPdf } from './pdf-actions.js';

function collectTransferables(value) {
  if (value instanceof Uint8Array && value.buffer && value.byteLength === value.buffer.byteLength) {
    return [value.buffer];
  }
  if (value && typeof value === 'object' && value.bytes instanceof Uint8Array && value.bytes.byteLength === value.bytes.buffer.byteLength) {
    return [value.bytes.buffer];
  }
  return [];
}

self.onmessage = async ({ data }) => {
  const { id, action, payload } = data;
  try {
    const result = await processPdf(action, payload, (progress, message) => {
      self.postMessage({ id, progress, message });
    });
    const transfer = collectTransferables(result);
    self.postMessage({ id, result }, transfer);
  } catch (error) {
    self.postMessage({ id, error: error.message || 'This PDF could not be processed.' });
  }
};
