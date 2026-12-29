import { selectionRange } from './document.js';
import { job } from './jobs.js';

const TOOL_LABELS = {
  editor: 'PDF Editor',
  sign: 'Sign & Stamp PDF',
  signature: 'E-Signature Pad',
  form: 'Form Filler',
  redact: 'Redact PDF',
  merge: 'Merge PDF',
  images: 'Images to PDF',
  extract: 'PDF to Text',
  'pdf-image': 'PDF to Image',
  viewer: 'PDF Viewer',
  summary: 'AI Summarizer',
  refine: 'AI Refine',
  'ai-pdf': 'AI to PDF',
  organize: 'Organize Pages',
  split: 'Split PDF',
  rotate: 'Rotate PDF',
  compress: 'Compress PDF',
  watermark: 'Watermark PDF',
  'page-numbers': 'Page Numbers',
  protect: 'Protect PDF',
};

function parseIndexes(pages, count) {
  if (!pages || String(pages).trim().toLowerCase() === 'all') {
    return Array.from({ length: count }, (_, i) => i);
  }
  return selectionRange(String(pages), count);
}

function clamp(n, min, max, fallback) {
  const v = Number(n);
  return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
}

export function describeToolCall(toolCall) {
  const name = String(toolCall?.name || '');
  const a = toolCall?.args && typeof toolCall.args === 'object' ? toolCall.args : {};
  switch (name) {
    case 'merge_pdfs':
      return { title: 'Merge Attached PDFs', details: [['Mode', 'Combine all attached PDFs in order locally']], kind: 'run', destructive: false };
    case 'extract_text':
      return { title: 'Extract Text to TXT', details: [['Output', 'Downloadable plain-text (.txt) file']], kind: 'run', destructive: false };
    case 'compress_pdf':
      return { title: 'Compress PDF', details: [['Mode', 'Local loss-aware optimization']], kind: 'run', destructive: false };
    case 'extract_pages':
      return { title: 'Extract Pages', details: [['Pages', String(a.pages || '1')], ['Output', a.separate ? 'Separate PDFs (ZIP)' : 'Single PDF']], kind: 'run', destructive: false };
    case 'rotate_pages':
      return { title: 'Rotate Pages', details: [['Pages', String(a.pages || 'all')], ['Angle', `${Number(a.degrees) || 90}° clockwise`]], kind: 'run', destructive: false };
    case 'delete_pages':
      return { title: 'Delete Pages', details: [['Pages to remove', String(a.pages || '')]], kind: 'run', destructive: true };
    case 'add_watermark':
      return { title: 'Add Watermark', details: [['Text', String(a.text || 'CONFIDENTIAL')], ['Pages', String(a.pages || 'all')], ['Opacity', String(clamp(a.opacity, 0.05, 1, 0.25))]], kind: 'run', destructive: false };
    case 'remove_watermark':
      return { title: 'Remove Watermark', details: [['Target', a.text ? String(a.text) : 'Detected watermarks'], ['Pages', String(a.pages || 'all')]], kind: 'run', destructive: true };
    case 'add_page_numbers':
      return { title: 'Add Page Numbers', details: [['Position', String(a.position || 'bottom-center')], ['Format', String(a.format || 'number')], ['Start at', String(a.start || 1)]], kind: 'run', destructive: false };
    case 'protect_pdf':
      return { title: 'Protect PDF with Password', details: [['Privacy', 'Passwords stay strictly on your device']], kind: 'protect', destructive: false };
    case 'create_pdf_from_text':
      return { title: 'Create New PDF', details: [['Title', String(a.title || 'AI Document')], ['Length', `${String(a.text || '').length} characters`]], kind: 'run', destructive: false };
    case 'open_tool': {
      const id = TOOL_LABELS[a.toolId] ? a.toolId : 'editor';
      return { title: `Open ${TOOL_LABELS[id]}`, details: [['Why', String(a.reason || 'This step uses our interactive local editor.')]], kind: 'link', toolId: id, label: `Open ${TOOL_LABELS[id]} ↗` };
    }
    default:
      return null;
  }
}

export async function executeToolCall(toolCall, session, signal, progress, extra = {}) {
  const name = String(toolCall?.name || '');
  const a = toolCall?.args && typeof toolCall.args === 'object' ? toolCall.args : {};

  if (name === 'merge_pdfs') {
    const docs = Array.isArray(extra.docs) ? extra.docs : [];
    if (docs.length < 2) throw Error('Attach at least 2 PDFs to merge them.');
    const files = docs.map(d => d.session.bytes);
    const out = await job('merge', { files }, signal, progress);
    return { bytes: out, filename: 'merged.pdf', type: 'application/pdf', note: `Merged ${docs.length} PDFs locally.` };
  }

  if (name === 'create_pdf_from_text') {
    const title = String(a.title || 'AI Document').slice(0, 120);
    const text = String(a.text || '').trim();
    if (!text) throw Error('No document text provided to export.');
    const bytes = await job('write', { paper: 'a4', orientation: 'portrait', margin: 40, title, text }, signal, progress);
    return { bytes, filename: 'ai-document.pdf', type: 'application/pdf', note: `Created "${title}" locally.` };
  }

  if (!session?.bytes) throw Error('Choose a PDF first before running document actions.');
  const bytes = session.bytes;
  const count = session.count;

  switch (name) {
    case 'extract_text': {
      const pieces = [];
      for (let n = 1; n <= count; n++) {
        signal.throwIfAborted();
        const t = await session.text(n);
        pieces.push(`--- Page ${n} ---\n${t || '[No selectable text]'}`);
      }
      const text = pieces.join('\n\n');
      return { bytes: new TextEncoder().encode(text), filename: 'extracted-text.txt', type: 'text/plain', note: `Extracted text from ${count} page(s).` };
    }
    case 'compress_pdf': {
      const res = await job('compress', { bytes }, signal, progress);
      const saved = Math.max(0, res.before - res.bytes.length);
      return { bytes: res.bytes, filename: 'compressed.pdf', type: 'application/pdf', note: saved > 0 ? `Saved ${(saved / 1024).toFixed(1)} KB locally.` : 'PDF is already well-optimized.' };
    }
    case 'extract_pages': {
      const indexes = parseIndexes(a.pages, count);
      const separate = Boolean(a.separate);
      const out = await job('split', { bytes, indexes, separate }, signal, progress);
      return { bytes: out, filename: separate ? 'extracted-pages.zip' : 'extracted-pages.pdf', type: separate ? 'application/zip' : 'application/pdf', note: `Extracted ${indexes.length} page(s) locally.` };
    }
    case 'rotate_pages': {
      const deg = [90, 180, 270].includes(Number(a.degrees)) ? Number(a.degrees) : 90;
      const targets = new Set(parseIndexes(a.pages || 'all', count));
      const pages = Array.from({ length: count }, (_, i) => ({ index: i, rotation: targets.has(i) ? deg : 0 }));
      const out = await job('arrange', { bytes, pages }, signal, progress);
      return { bytes: out, filename: 'rotated.pdf', type: 'application/pdf', note: `Rotated ${targets.size} page(s) by ${deg}°.` };
    }
    case 'delete_pages': {
      const toDrop = new Set(parseIndexes(a.pages, count));
      const pages = Array.from({ length: count }, (_, i) => i).filter(i => !toDrop.has(i)).map(index => ({ index, rotation: 0 }));
      if (!pages.length) throw Error('Cannot delete every page from the PDF.');
      const out = await job('arrange', { bytes, pages }, signal, progress);
      return { bytes: out, filename: 'trimmed.pdf', type: 'application/pdf', note: `Removed ${toDrop.size} page(s) locally.` };
    }
    case 'add_watermark': {
      const text = String(a.text || '').trim();
      if (!text) throw Error('Watermark text is required.');
      const indexes = parseIndexes(a.pages || 'all', count);
      const out = await job('watermark', {
        bytes,
        text,
        indexes,
        x: 0.5,
        y: 0.5,
        size: clamp(a.size, 8, 96, 42),
        opacity: clamp(a.opacity, 0.05, 1, 0.25),
        angle: clamp(a.angle, -90, 90, -35),
        color: /^#[a-f\d]{6}$/i.test(String(a.color || '')) ? String(a.color) : '#64748b',
      }, signal, progress);
      return { bytes: out, filename: 'watermarked.pdf', type: 'application/pdf', note: `Added "${text}" watermark on ${indexes.length} page(s).` };
    }
    case 'remove_watermark': {
      const indexes = parseIndexes(a.pages || 'all', count);
      const out = await job('removeWatermark', { bytes, indexes, text: String(a.text || '') }, signal, progress);
      return { bytes: out, filename: 'watermark-removed.pdf', type: 'application/pdf', note: `Processed watermark removal on ${indexes.length} page(s).` };
    }
    case 'add_page_numbers': {
      const validPos = ['bottom-center', 'bottom-right', 'bottom-left', 'top-center', 'top-right', 'top-left'];
      const validFmt = ['number', 'page', 'slash', 'page-of'];
      const indexes = Array.from({ length: count }, (_, i) => i);
      const out = await job('pageNumbers', {
        bytes,
        indexes,
        mode: 'add',
        position: validPos.includes(a.position) ? a.position : 'bottom-center',
        format: validFmt.includes(a.format) ? a.format : 'number',
        start: Math.max(1, Math.round(Number(a.start) || 1)),
        size: 11,
        color: '#334155',
      }, signal, progress);
      return { bytes: out, filename: 'numbered.pdf', type: 'application/pdf', note: `Added page numbers to ${indexes.length} page(s).` };
    }
    case 'protect_pdf': {
      const user = String(extra.user || '');
      const owner = String(extra.owner || '');
      if (!user || !owner) throw Error('Enter both an open password and an owner password.');
      if (user === owner) throw Error('Use different open and owner passwords.');
      const out = await job('protect', { bytes, user, owner }, signal, progress);
      return { bytes: out, filename: 'protected.pdf', type: 'application/pdf', note: 'PDF encrypted locally on your device.' };
    }
    default:
      throw Error(`Unsupported AI action: ${name}`);
  }
}
