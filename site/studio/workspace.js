import { esc, symbol, emptyArt, field, bytesLabel, download, storage, showPopup, bindColorPickers } from './ui.js';
export class Workspace {
  constructor(root, tool) {
    this.root = root; this.tool = tool; this.id = tool[0]; this.cleanups = []; this.alive = true; this.serial = 0;
    root.innerHTML = `<div class="workspace-shell${tool[3] === 'AI' ? ' is-ai-tool' : ''}" style="--accent:${tool[5]}"><div class="tool-hero-band"><div class="tool-hero-ghost" aria-hidden="true">${esc(tool[3])}</div><div class="workspace-heading"><a class="back-link" data-nav href="/app.html">← All 24 tools</a><span class="local-badge">${symbol('lock')} ${tool[3] === 'AI' ? 'You choose what to share' : 'Processed on your device'}</span></div><div class="tool-heading"><span class="heading-icon">${symbol(tool[4])}</span><div><p class="eyebrow">${esc(tool[3])} / DOCUMENT STUDIO</p><h1>${esc(tool[1])}</h1><p>${esc(tool[2])}</p></div></div></div><div class="flow-steps" aria-label="Workflow"><span class="active">01 <b>Prepare</b></span><span>02 <b>Make it yours</b></span><span>03 <b>Save your work</b></span></div><div id="toolContent"></div><div class="operation-bar"><div id="status" role="status" aria-live="polite">Ready when you are.</div><progress id="operationProgress" hidden></progress><button id="cancelOperation" class="quiet" hidden>Cancel</button></div><section id="result" class="result-panel" hidden aria-label="Finished output"></section></div>`;
    this.el('cancelOperation').onclick = () => this.cancel();
  }
  el(id) { return this.root.querySelector(`#${id}`); }
  value(id) { return this.el(id)?.value ?? ''; }
  number(id) { return Number(this.value(id)); }
  layout(kind, main, aside = '', footer = '') { this.el('toolContent').innerHTML = `<div class="tool-workbench ${kind}"><section class="work-surface">${main}</section>${aside ? `<aside class="inspector">${aside}</aside>` : ''}</div>${footer ? `<div class="action-bar">${footer}</div>` : ''}`; const unbindColors = bindColorPickers(this.el('toolContent')); if (unbindColors) this.cleanups.push(unbindColors); }
  status(text, error = false) { if (!this.alive) return; this.el('status').textContent = text; this.el('status').classList.toggle('status-error', error); if (error && text) showPopup(text, 'Action needed'); }
  on(id, event, fn) { this.el(id)?.addEventListener(event, (...args) => { try { Promise.resolve(fn(...args)).catch(e => this.status(e.message, true)); } catch (e) { this.status(e.message, true); } }); }
  progress(value, text) { if (!this.alive) return; if (text) this.status(text); const p = this.el('operationProgress'); p.hidden = false; if (Number.isFinite(value)) { p.max = 1; p.value = value; } else p.removeAttribute('value'); }
  async task(label, fn) {
    this.cancel(); const serial = ++this.serial; const controller = this.controller = new AbortController(); this.busy = true;
    this.el('cancelOperation').hidden = false; this.el('result').hidden = true; this.el('cancelOperation').parentElement?.classList.add('busy'); this.progress(null, label);
    this.root.querySelectorAll('[data-process]').forEach(b => b.disabled = true);
    try { const result = await fn(controller.signal, (value, text) => { if (serial === this.serial) this.progress(value, text); }); if (!this.alive || serial !== this.serial) return; return result; }
    catch (e) { if (this.alive && serial === this.serial && e.name !== 'AbortError') this.status(e.message || 'Unable to process this document. Try a different file.', true); }
    finally { if (this.alive && serial === this.serial) { this.busy = false; this.el('operationProgress').hidden = true; this.el('cancelOperation').hidden = true; this.el('cancelOperation').parentElement?.classList.remove('busy'); this.root.querySelectorAll('[data-process]').forEach(b => b.disabled = false); } }
  }
  cancel() { this.controller?.abort(); this.serial++; if (this.alive && this.busy) { this.busy = false; this.el('operationProgress').hidden = true; this.el('cancelOperation').hidden = true; this.el('cancelOperation').parentElement?.classList.remove('busy'); this.root.querySelectorAll('[data-process]').forEach(b => b.disabled = false); this.status('Cancelled. Your inputs are still available.'); } }
  result(data, name, type = 'application/pdf', note = '') {
    if (!this.alive) return; const panel = this.el('result'); panel.hidden = false;
    panel.innerHTML = `<div class="result-heading"><span class="success-mark">✓</span><div><h2>Your file is ready</h2><p>${esc(note || 'Review the result, then save it to your device.')} · ${bytesLabel(data.byteLength ?? new Blob([data]).size)}</p></div></div><div class="result-actions">${field('outputName','Filename',name)}<button id="downloadResult" class="primary">Download ${type === 'application/pdf' ? 'PDF' : type === 'application/zip' ? 'ZIP' : 'file'} ↓</button>${type === 'application/pdf' ? '<button id="reviewResult" class="secondary">Review PDF</button>' : ''}<button id="startAgain" class="quiet">Start again</button></div><div id="resultPreview"></div>`;
    this.el('downloadResult').onclick = () => { const ext = name.slice(name.lastIndexOf('.')); const n = this.value('outputName').trim().replace(/[\\/:*?"<>|]/g, '-') || name; download(data, n.toLowerCase().endsWith(ext) ? n : n + ext, type); this.status('Downloaded. Your document stays on this device.'); const items = storage.get('aipdf-recent', []); storage.set('aipdf-recent', [{name:this.tool[1],date:Date.now()}, ...items].slice(0,12)); };
    this.el('reviewResult')?.addEventListener('click', async () => { try { const { DocumentSession, Stage } = await import('./document.js'); if (!this.alive) return; this.outputSession?.dispose(); const session = this.outputSession = new DocumentSession(); await session.open(new File([data], name, {type})); if (!this.alive) { session.dispose(); return; } const stage = new Stage(this.el('resultPreview'), session); this.cleanups.push(() => stage.dispose()); await stage.show(1); } catch (e) { this.status(e.message, true); } });
    this.el('startAgain').onclick = () => window.dispatchEvent(new PopStateEvent('popstate'));
    this.status('Done. Review your output and download when ready.');
    this.root.querySelectorAll('.flow-steps span').forEach(s => s.classList.add('active'));
  }
  dispose() { this.alive = false; this.controller?.abort(); this.outputSession?.dispose(); this.cleanups.forEach(fn => fn()); }
}
export function uploader(ws, {accept='.pdf,application/pdf', multiple=false, label='Choose a PDF', help='Up to 50 MB per file', id='upload'} = {}) {
  return `<div class="upload-zone" id="${id}Zone">${emptyArt(accept.includes('image')?'images':'document')}<h2>${esc(label)}</h2><p>${esc(help)}</p><label class="primary file-label">Browse files<input id="${id}" type="file" accept="${accept}" ${multiple?'multiple':''}></label><small>or drop ${multiple?'files':'a file'} here</small></div>`;
}
export function bindUpload(ws, handler, id='upload') {
  const input = ws.el(id), zone = ws.el(`${id}Zone`);
  const receive = async files => { if (!files.length) return; ws.cancel(); for (const file of files) if (file.size > 50*1024*1024) throw Error('The 50 MB browser limit was exceeded.'); await handler(files); input.value = ''; };
  ws.on(id, 'change', () => receive([...input.files]));
  zone.ondragover = e => { e.preventDefault(); zone.classList.add('dragging'); }; zone.ondragleave = () => zone.classList.remove('dragging');
  zone.ondrop = e => { e.preventDefault(); zone.classList.remove('dragging'); receive([...e.dataTransfer.files]).catch(err => ws.status(err.message,true)); };
}
export function sourcePassword() { return '<details class="source-options"><summary>Open a protected PDF</summary><label class="field"><span>Source password</span><input type="password" id="sourcePassword" autocomplete="off"></label><p class="help">Enter the password before selecting the file.</p></details>'; }
