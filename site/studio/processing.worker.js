import { processPdf } from './pdf-actions.js';
self.onmessage = async ({data}) => {
  try { const result = await processPdf(data.action, data.payload, (progress,message) => self.postMessage({progress,message})); self.postMessage({result}); }
  catch (error) { self.postMessage({error: error.message || 'This PDF could not be processed.'}); }
};
