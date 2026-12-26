import { icon } from '../icons.js';
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const symbol = name => `<span class="material-symbols-rounded" aria-hidden="true">${icon(name)}</span>`;
export const storage = { get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }, set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } } };
export function emptyArt(kind = 'document') { return `<svg class="empty-art" viewBox="0 0 220 164" fill="none" aria-hidden="true"><rect x="30" y="38" width="118" height="104" rx="12" fill="currentColor" opacity=".07" transform="rotate(-10 30 38)"/><rect x="66" y="19" width="107" height="126" rx="12" fill="var(--surface)" stroke="currentColor" stroke-width="2"/><path d="M140 19v26h33" stroke="currentColor" stroke-width="2"/><path d="M85 64h47M85 78h66M85 92h53" stroke="currentColor" stroke-width="5" stroke-linecap="round" opacity=".25"/><circle cx="161" cy="119" r="25" fill="currentColor"/><path d="M149 119h24M161 107v24" stroke="white" stroke-width="3" stroke-linecap="round"/>${kind === 'images' ? '<rect x="83" y="103" width="39" height="26" rx="3" stroke="currentColor"/><path d="m86 123 10-12 8 8 6-6 9 10" stroke="currentColor"/>' : ''}</svg>`; }
export function field(id, label, value = '', type = 'text', attrs = '') { return `<label class="field"><span>${esc(label)}</span><input id="${id}" type="${type}" value="${esc(value)}" ${attrs}></label>`; }
export function select(id, label, options, value) { return `<label class="field"><span>${esc(label)}</span><select id="${id}">${options.map(o => { const [v, title] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(title)}</option>`; }).join('')}</select></label>`; }
export function check(id, label, checked = false) { return `<label class="check"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''}><span>${esc(label)}</span></label>`; }
export function button(id, text, cls = 'secondary') { return `<button type="button" id="${id}" class="${cls}">${text}</button>`; }
export const bytesLabel = size => size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
export function download(data, filename, type) { const url = URL.createObjectURL(new Blob([data], {type})); const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); }
export function paperControls() { return select('paper', 'Paper size', [['a4','A4'],['letter','US Letter']]) + select('orientation', 'Orientation', [['portrait','Portrait'],['landscape','Landscape']]) + field('margin', 'Margins (pt)', 36, 'number', 'min="0" max="100"'); }
export function getPaper(ws) { return {paper: ws.value('paper'), orientation: ws.value('orientation'), margin: ws.number('margin')}; }
export function showPopup(message, title = 'Selection required') {
  document.querySelector('#studioAlertModal')?.remove();
  const backdrop = document.createElement('div');
  backdrop.id = 'studioAlertModal';
  backdrop.className = 'studio-modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'studioAlertTitle');
  backdrop.innerHTML = `<div class="studio-modal studio-alert-modal"><div class="studio-modal-head"><h2 id="studioAlertTitle">${esc(title)}</h2><button type="button" class="quiet modal-close" aria-label="Close">×</button></div><p class="studio-alert-body">${esc(message)}</p><div class="studio-modal-foot"><button type="button" class="primary modal-ok">OK</button></div></div>`;
  const close = () => { backdrop.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  backdrop.onclick = e => { if (e.target === backdrop) close(); };
  backdrop.querySelector('.modal-close').onclick = close;
  backdrop.querySelector('.modal-ok').onclick = close;
  document.addEventListener('keydown', onKey);
  document.body.append(backdrop);
  backdrop.querySelector('.modal-ok').focus();
}
