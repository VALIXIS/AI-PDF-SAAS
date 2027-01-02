import { esc, symbol, emptyArt, field, bytesLabel, download, saveAs, suggestedFilename, storage, showPopup, bindColorPickers } from './ui.js';
export class Workspace {
  constructor(root, tool) {
    this.root = root; this.tool = tool; this.id = tool[0]; this.cleanups = []; this.alive = true; this.serial = 0; this.sourceName = '';
    root.innerHTML = `<div class="workspace-shell${tool[3] === 'AI' ? ' is-ai-tool' : ''}" style="--accent:${tool[5]}"><div class="tool-hero-band"><div class="tool-hero-ghost" aria-hidden="true">${esc(tool[3])}</div><div class="tool-bar-row"><a class="back-link" data-nav href="/app.html">← Tools</a><span class="heading-icon">${symbol(tool[4])}</span><div class="tool-bar-title"><h1>${esc(tool[1])}</h1><p>${esc(tool[2])} · <span class="tool-bar-cat">${esc(tool[3])}</span></p></div><div class="flow-steps" aria-label="Workflow"><span class="active">01 <b>Prepare</b></span><span>02 <b>Edit</b></span><span>03 <b>Save</b></span></div><span class="local-badge">${symbol('lock')} ${tool[3] === 'AI' ? 'Opt-in AI' : 'On-device'}</span></div></div><div id="toolContent" class="tool-content-host"></div><div class="operation-bar"><div id="status" role="status" aria-live="polite">Ready when you are.</div><progress id="operationProgress" hidden></progress><button id="cancelOperation" class="quiet" hidden>Cancel</button></div><section id="result" class="result-panel" hidden aria-label="Finished output"></section></div>`;
    this.el('cancelOperation').onclick = () => this.cancel();
    const onKey = e => {
      if (!this.alive) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !this.el('result').hidden) {
        e.preventDefault();
        this.el('downloadResult')?.click();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        const tag = document.activeElement?.tagName;
        if (tag === 'TEXTAREA' && this.id === 'chat') return;
        const runBtn = this.el('run');
        if (runBtn && !runBtn.disabled) { e.preventDefault(); runBtn.click(); }
      }
    };
    document.addEventListener('keydown', onKey);
    this.cleanups.push(() => document.removeEventListener('keydown', onKey));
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
    const finalName = suggestedFilename(this.sourceName, name);
    const hasPicker = typeof window.showSaveFilePicker === 'function';
    const ext = name.slice(name.lastIndexOf('.'));
    const resolveName = () => { const n = this.value('outputName').trim().replace(/[\\/:*?"<>|]/g, '-') || finalName; return n.toLowerCase().endsWith(ext) ? n : n + ext; };
    const recordRecent = () => { const items = storage.get('aipdf-recent', []); storage.set('aipdf-recent', [{name:this.tool[1],date:Date.now()}, ...items].slice(0,12)); };
    panel.innerHTML = `<div class="result-heading"><span class="success-mark">✓</span><div><h2>Your file is ready</h2><p>${esc(note || 'Review the result, then save it to your device.')} · <b>${bytesLabel(data.byteLength ?? new Blob([data]).size)}</b></p></div></div><div class="result-actions">${field('outputName','Filename',finalName)}<button id="downloadResult" class="primary">Download ${type === 'application/pdf' ? 'PDF' : type === 'application/zip' ? 'ZIP' : 'file'} ↓</button>${hasPicker ? '<button id="saveAsResult" class="secondary">Save As…</button>' : ''}${type === 'application/pdf' ? '<button id="reviewResult" class="secondary">Review PDF</button>' : ''}<button id="startAgain" class="quiet">Start again</button></div><div id="resultPreview"></div>`;
    this.el('downloadResult').onclick = () => { download(data, resolveName(), type); this.status('Downloaded! Press Ctrl+S anytime to save again.'); recordRecent(); };
    this.el('saveAsResult')?.addEventListener('click', async () => { const outcome = await saveAs(data, resolveName(), type); if (outcome === 'saved') { this.status('Saved to your chosen folder.'); recordRecent(); } else if (outcome === 'downloaded') { this.status('Downloaded to your device.'); recordRecent(); } });
    this.el('reviewResult')?.addEventListener('click', async () => { try { const { DocumentSession, Stage } = await import('./document.js'); if (!this.alive) return; this.outputSession?.dispose(); const session = this.outputSession = new DocumentSession(); await session.open(new File([data], finalName, {type})); if (!this.alive) { session.dispose(); return; } const stage = new Stage(this.el('resultPreview'), session); this.cleanups.push(() => stage.dispose()); await stage.show(1); panel.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { this.status(e.message, true); } });
    this.el('startAgain').onclick = () => window.dispatchEvent(new PopStateEvent('popstate'));
    this.status('Done! Press Ctrl+S to save or review below.');
    this.root.querySelectorAll('.flow-steps span').forEach(s => s.classList.add('active'));
    setTimeout(() => { if (this.alive) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 60);
  }
  dispose() { this.alive = false; this.controller?.abort(); this.outputSession?.dispose(); this.cleanups.forEach(fn => fn()); }
}
export function uploader(ws, {accept='.pdf,application/pdf', multiple=false, label='Choose a PDF', help='Up to 50 MB per file', id='upload'} = {}) {
  return `<div class="upload-zone" id="${id}Zone">${emptyArt(accept.includes('image')?'images':'document')}<h2>${esc(label)}</h2><p>${esc(help)}</p><label class="primary file-label">Browse files<input id="${id}" type="file" accept="${accept}" ${multiple?'multiple':''}></label><small>or drop ${multiple?'files':'a file'} here</small></div>`;
}
export function bindUpload(ws, handler, id='upload') {
  const input = ws.el(id), zone = ws.el(`${id}Zone`);
  const receive = async files => { if (!files.length) return; ws.cancel(); for (const file of files) if (file.size > 50*1024*1024) throw Error('The 50 MB browser limit was exceeded.'); ws.sourceName = files[0].name || ''; await handler(files); input.value = ''; };
  ws.on(id, 'change', () => receive([...input.files]));
  zone.ondragover = e => { e.preventDefault(); zone.classList.add('dragging'); }; zone.ondragleave = () => zone.classList.remove('dragging');
  zone.ondrop = e => { e.preventDefault(); zone.classList.remove('dragging'); receive([...e.dataTransfer.files]).catch(err => ws.status(err.message,true)); };
}
export function sourcePassword() { return '<details class="source-options"><summary>Open a protected PDF</summary><label class="field"><span>Source password</span><input type="password" id="sourcePassword" autocomplete="off"></label><p class="help">Enter the password before selecting the file.</p></details>'; }
