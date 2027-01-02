import './theme.js';
import './studio/studio.css';
import './studio/studio-v2.css';
import { tools, byId } from './catalog.js';
import { esc, symbol, storage, emptyArt } from './studio/ui.js';
import { Workspace } from './studio/workspace.js';
let active, revision = 0;
const main = document.querySelector('#main');
const modules = {
  images: () => import('./studio/images.js'),
  txt: () => import('./studio/writing.js'), markdown: () => import('./studio/writing.js'), html: () => import('./studio/writing.js'),
  organize: () => import('./studio/pages.js'), merge: () => import('./studio/pages.js'), split: () => import('./studio/pages.js'), rotate: () => import('./studio/pages.js'), viewer: () => import('./studio/pages.js'), 'pdf-image': () => import('./studio/pages.js'), extract: () => import('./studio/pages.js'),
  editor: () => import('./studio/editing.js'), sign: () => import('./studio/editing.js'), redact: () => import('./studio/editing.js'), watermark: () => import('./studio/editing.js'), 'page-numbers': () => import('./studio/editing.js'), form: () => import('./studio/forms.js'), signature: () => import('./studio/signature.js'),
  protect: () => import('./studio/security.js'), compress: () => import('./studio/security.js'),
  'ai-pdf': () => import('./studio/ai.js'), refine: () => import('./studio/ai.js'), chat: () => import('./studio/ai.js'), summary: () => import('./studio/ai.js'),
};
async function route() {
  const version = ++revision; active?.dispose(); active = null;
  const legacy = new URLSearchParams(location.search).get('tool');
  if (legacy && byId(legacy)) history.replaceState({}, '', `/tools/${legacy}/`);
  const match = location.pathname.match(/^\/tools\/([^/]+)\/?$/), tool = match && byId(match[1]);
  if (tool) {
    document.title = `${tool[1]} — AI PDF Toolkit`;
    main.innerHTML = '<div class="loading-route" role="status">Opening your workspace…</div>';
    try { const module = await modules[tool[0]](); if (version !== revision) return; active = new Workspace(main, tool); await module.mount(active); }
    catch (error) { if (version === revision) { console.error('Workspace load failed', error); main.innerHTML = '<div class="route-error"><h1>Workspace could not load</h1><p>Check your connection and reload this page.</p><a class="primary" href="/app.html">All tools</a></div>'; } }
  } else if (location.pathname.startsWith('/tools/') || location.pathname === '/404.html') {
    main.innerHTML = `<section class="route-error">${emptyArt()}<h1>We couldn’t find that tool</h1><p>Choose from the tools in your document studio.</p><a class="primary" href="/app.html" data-nav>Explore all tools</a></section>`;
  } else catalog();
  main.focus({ preventScroll: true }); window.scrollTo(0, 0);
}
const groupMeta = {
  Convert: ['01', '#0EA5E9'],
  Organize: ['02', '#6D4AFF'],
  Edit: ['03', '#FF5A36'],
  Security: ['04', '#10B981'],
  AI: ['05', '#EC4899'],
};
function catalog() {
  document.title = 'Your document workspace — AI PDF Toolkit';
  main.innerHTML = `<section class="catalog-shell">
    <div class="catalog-hero">
      <div class="catalog-hero-ghost" aria-hidden="true">STUDIO</div>
      <div class="catalog-hero-copy">
        <span class="catalog-hero-eyebrow">✦ VALIXIS DOCUMENT STUDIO · ₹0 FOREVER</span>
        <h1>All 24 tools.<br><em>Zero limits.</em></h1>
        <p>Pick any tool below. Edit, organize, convert, secure, or command PDFs with live AI — right inside your browser with zero uploads.</p>
      </div>
      <div class="catalog-hero-side">
        <div class="catalog-stat-pills">
          <span><b>20</b> Local Engines</span>
          <span><b>4</b> Optional AI</span>
          <span><b>0%</b> Uploads</span>
        </div>
        <a class="catalog-android-btn" href="https://play.google.com/store/apps/details?id=com.valixis.aipdf" target="_blank" rel="noopener">Get Android App ↗</a>
      </div>
    </div>
    <div class="catalog-controls">
      <label class="search-control"><input id="toolSearch" type="search" placeholder="Search 24 tools (e.g. merge, sign, chat)…" aria-label="Find a tool"></label>
      <div id="filters" class="filter-row" aria-label="Tool categories"></div>
    </div>
    <div id="catalog"></div>
    <section class="recent">
      <div class="recent-head">
        <div><h2>Recently finished</h2><p class="muted">Activity names only. Your documents aren’t stored on any server.</p></div>
        <button id="clearHistory" class="quiet">Clear activity</button>
      </div>
      <div id="recentList"></div>
    </section>
  </section>`;
  let filter = 'All tools';
  const render = () => {
    const query = document.querySelector('#toolSearch').value.toLowerCase();
    const filtered = tools.filter(t => (filter === 'All tools' || t[3] === filter) && `${t[1]} ${t[2]} ${t[3]}`.toLowerCase().includes(query));
    document.querySelector('#catalog').innerHTML = filtered.length ? [...new Set(filtered.map(t => t[3]))].map(group => {
      const [idx, color] = groupMeta[group] || ['•', '#FF5A36'];
      const items = filtered.filter(t => t[3] === group);
      return `<section class="catalog-group" style="--group-accent:${color}">
        <div class="catalog-group-head">
          <span class="catalog-group-idx">${idx}</span>
          <h2>${esc(group)} <span>${items.length}</span></h2>
        </div>
        <div class="tool-grid">${items.map(t => `<a class="tool-tile${t[3] === 'AI' ? ' is-ai' : ''}" data-tool="${t[0]}" data-nav href="/tools/${t[0]}/" style="--accent:${t[5]}"><div class="tile-head"><span class="tile-icon">${symbol(t[4])}</span><span class="tile-badge${t[3] === 'AI' ? ' ai' : ''}">${t[3] === 'AI' ? '✦ OPTIONAL AI' : 'LOCAL'}</span></div><h3>${esc(t[1])}</h3><p>${esc(t[2])}</p><div class="tile-foot"><span>Open in studio</span><span class="tile-arrow" aria-hidden="true">→</span></div></a>`).join('')}</div>
      </section>`;
    }).join('') : '<p class="empty-search">No tools match. Try “merge”, “sign”, or “chat”.</p>';
  };
  const filters = document.querySelector('#filters');
  filters.innerHTML = ['All tools', ...new Set(tools.map(t => t[3]))].map((name, i) => `<button class="chip ${i ? '' : 'selected'}" aria-pressed="${!i}">${name}</button>`).join('');
  filters.onclick = event => { if (event.target.tagName !== 'BUTTON') return; filter = event.target.textContent; [...filters.children].forEach(b => { b.classList.toggle('selected', b === event.target); b.setAttribute('aria-pressed', String(b === event.target)); }); render(); };
  document.querySelector('#toolSearch').oninput = render;
  const recent = () => { const items = storage.get('aipdf-recent', []); document.querySelector('#recentList').innerHTML = items.length ? items.slice(0, 8).map(item => `<span class="recent-item">${esc(typeof item === 'string' ? item : item.name || item.tool || 'Document')} <small>${item.date ? esc(new Date(item.date).toLocaleDateString()) : ''}</small></span>`).join('') : '<p class="muted">Your completed work will appear here.</p>'; };
  document.querySelector('#clearHistory').onclick = () => { storage.set('aipdf-recent', []); recent(); }; recent(); render();
}
document.addEventListener('click', event => { const link = event.target.closest('a[data-nav]'); if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return; event.preventDefault(); history.pushState({}, '', link.href); route(); });
window.addEventListener('popstate', route); route();
