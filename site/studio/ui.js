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
export async function saveAs(data, filename, type) {
  if (typeof window.showSaveFilePicker !== 'function') { download(data, filename, type); return 'downloaded'; }
  const dot = filename.lastIndexOf('.');
  const ext = dot >= 0 ? filename.slice(dot) : '';
  try {
    const handle = await window.showSaveFilePicker({ suggestedName: filename, types: ext ? [{ description: ext.slice(1).toUpperCase() + ' file', accept: { [type || 'application/octet-stream']: [ext] } }] : undefined });
    const writable = await handle.createWritable();
    await writable.write(new Blob([data], { type }));
    await writable.close();
    return 'saved';
  } catch (err) {
    if (err?.name === 'AbortError') return 'cancelled';
    download(data, filename, type);
    return 'downloaded';
  }
}
export function suggestedFilename(sourceName, defaultName) {
  if (!sourceName || !defaultName) return defaultName;
  const srcBase = sourceName.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '-').trim();
  const dot = defaultName.lastIndexOf('.');
  const ext = dot >= 0 ? defaultName.slice(dot) : '';
  const suffix = dot >= 0 ? defaultName.slice(0, dot) : defaultName;
  if (!srcBase || suffix.toLowerCase().startsWith(srcBase.toLowerCase()) || ['merged', 'images', 'signature', 'txt-document', 'markdown-document', 'html-document'].includes(suffix)) return defaultName;
  return `${srcBase}-${suffix}${ext}`;
}
export function paperControls() { return select('paper', 'Paper size', [['a4','A4'],['letter','US Letter']]) + select('orientation', 'Orientation', [['portrait','Portrait'],['landscape','Landscape']]) + field('margin', 'Margins (pt)', 36, 'number', 'min="0" max="100"'); }
export function getPaper(ws) { return {paper: ws.value('paper'), orientation: ws.value('orientation'), margin: ws.number('margin')}; }
export const SWATCH_COLORS = [['#15233d','Navy'],['#000000','Black'],['#e03131','Red'],['#2563eb','Blue'],['#10b981','Green'],['#d97706','Amber'],['#7c3aed','Purple'],['#db2777','Pink'],['#475569','Slate'],['#ffffff','White']];
export function colorField(id, label, value = '#15233d', extraAttr = '') {
  const found = SWATCH_COLORS.find(([c]) => c.toLowerCase() === String(value).toLowerCase());
  const text = found ? found[1] : 'Custom';
  return `<div class="field"><span>${esc(label)}</span><div class="color-dropdown" data-color-dropdown><button type="button" class="secondary color-trigger" id="${id}Trigger" aria-expanded="false"><span class="color-swatch-dot" style="background:${esc(value)}"></span><span class="color-label">${esc(text)}</span><span aria-hidden="true">▾</span></button><div class="color-menu" id="${id}Menu" hidden><div class="color-grid">${SWATCH_COLORS.map(([hex, name]) => `<button type="button" class="color-swatch-btn" data-swatch="${hex}" title="${name}" aria-label="${name}" style="background:${hex}"></button>`).join('')}</div><label class="color-custom-row"><span>Custom</span><input id="${id}" type="color" value="${esc(value)}" ${extraAttr}></label></div></div></div>`;
}
export function syncColorDropdown(input) {
  const wrap = input?.closest('[data-color-dropdown]');
  if (!wrap) return;
  const hex = input.value;
  const found = SWATCH_COLORS.find(([c]) => c.toLowerCase() === String(hex).toLowerCase());
  wrap.querySelector('.color-swatch-dot').style.background = hex;
  wrap.querySelector('.color-label').textContent = found ? found[1] : 'Custom';
}
export function bindColorPickers(root) {
  const drops = [...root.querySelectorAll('[data-color-dropdown]')];
  if (!drops.length) return () => {};
  for (const wrap of drops) {
    const trigger = wrap.querySelector('.color-trigger');
    const menu = wrap.querySelector('.color-menu');
    const input = wrap.querySelector('input[type="color"]');
    trigger.onclick = e => {
      e.stopPropagation();
      const open = menu.hidden;
      drops.forEach(d => { d.querySelector('.color-menu').hidden = true; d.querySelector('.color-trigger').setAttribute('aria-expanded', 'false'); });
      menu.hidden = !open;
      trigger.setAttribute('aria-expanded', String(open));
    };
    menu.querySelectorAll('.color-swatch-btn').forEach(btn => {
      btn.onclick = () => {
        input.value = btn.dataset.swatch;
        syncColorDropdown(input);
        menu.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };
    });
    input.addEventListener('input', () => syncColorDropdown(input));
  }
  const onDocClick = e => {
    for (const wrap of drops) {
      if (!wrap.contains(e.target)) {
        wrap.querySelector('.color-menu').hidden = true;
        wrap.querySelector('.color-trigger').setAttribute('aria-expanded', 'false');
      }
    }
  };
  document.addEventListener('click', onDocClick);
  return () => document.removeEventListener('click', onDocClick);
}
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
