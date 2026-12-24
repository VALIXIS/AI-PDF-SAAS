import './workflow-layout.css';

const workflows = {
  images: ['Image studio', 'Arrange your images', 'Page sources', 'Create PDF', 'board'],
  txt: ['Document writer', 'Write your document', 'Import text', 'Export PDF', 'writing'],
  markdown: ['Markdown studio', 'Write and preview', 'Import Markdown', 'Export PDF', 'writing'],
  html: ['HTML studio', 'Source and safe preview', 'Import HTML', 'Export PDF', 'writing'],
  extract: ['Text extraction', 'Inspect your document', 'Extraction settings', 'Extract text', 'document'],
  'pdf-image': ['Page exporter', 'Preview your pages', 'Source document', 'Export PNG archive', 'document'],
  organize: ['Page organizer', 'Your page board', 'Document and order', 'Save arranged PDF', 'board'],
  merge: ['Document assembler', 'Combine your documents', 'Files in output order', 'Merge PDFs', 'board'],
  split: ['Page selector', 'Choose pages to keep', 'Source and selection', 'Export selected pages', 'board'],
  rotate: ['Rotation studio', 'Inspect page orientation', 'Rotation controls', 'Save rotated PDF', 'document'],
  viewer: ['Reading room', 'Read your document', 'Navigation', 'Refresh preview', 'document'],
  editor: ['Annotation studio', 'Place your annotation', 'Text and placement', 'Save annotated PDF', 'document'],
  sign: ['Signing desk', 'Place your signature', 'Signature and stamp', 'Save signed PDF', 'document'],
  redact: ['Redaction desk', 'Mark sensitive content', 'Region settings', 'Export redacted PDF', 'document'],
  watermark: ['Watermark studio', 'Review source document', 'Watermark appearance', 'Apply watermark', 'document'],
  form: ['Form workspace', 'Complete document fields', 'Source document', 'Save completed form', 'document'],
  signature: ['Signature studio', 'Draw your signature', 'Saved on this device', 'Download signature PNG', 'signature'],
  protect: ['Document protection', 'Choose your document', 'Passwords and confirmation', 'Encrypt PDF', 'security'],
  compress: ['Compression desk', 'Review your document', 'Compression settings', 'Compress and compare', 'security'],
  'ai-pdf': ['AI document studio', 'Describe your document', 'AI sharing consent', 'Generate PDF', 'writing'],
  refine: ['Writing assistant', 'Polish your draft', 'Writing style and consent', 'Refine draft', 'writing'],
  chat: ['Document conversation', 'Ask about your PDF', 'Document and consent', 'Ask question', 'ai'],
  summary: ['Briefing desk', 'Choose your summary focus', 'Document and consent', 'Generate brief', 'ai'],
};

export function layoutWorkflow(id) {
  const [label, heading, settings, action, kind] = workflows[id];
  const form = document.querySelector('.tool-form');
  const children = [...form.children];
  form.classList.add('workflow-grid');
  document.querySelector('#toolPage').dataset.workflow = kind;
  document.querySelector('#dialogCategory').textContent = label;
  document.querySelector('#run').textContent = action;
  const primary = document.createElement('section');
  const aside = document.createElement('aside');
  primary.className = 'workflow-main'; aside.className = 'workflow-settings';
  primary.innerHTML = `<h2>${heading}</h2>`;
  aside.innerHTML = `<h2>${settings}</h2>`;
  for (const child of children) {
    const visual = child.matches('.editor-shell,.page-stage,.page-strip,.page-picker,.visual-preview,.signature-block');
    const aiQuestion = kind === 'ai' && (child.querySelector('#question') || child.matches('.prompt-chips'));
    (visual || aiQuestion ? primary : aside).append(child);
  }
  form.replaceChildren(primary, aside);
  document.title = `${document.querySelector('#dialogTitle').textContent} — AI PDF Toolkit`;
}
