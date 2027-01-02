const key = 'aipdf-theme';
const button = document.querySelector('.theme-toggle');
const metaTheme = document.querySelector('meta[name="theme-color"]');

function preferred() {
  try { return localStorage.getItem(key) || 'light'; }
  catch { return 'light'; }
}

function apply(value) {
  document.documentElement.dataset.theme = value;
  if (metaTheme) metaTheme.setAttribute('content', value === 'dark' ? '#09090D' : '#F8F6F1');
  if (button) {
    button.textContent = value === 'dark' ? '☀ Light mode' : '☾ Dark mode';
    button.setAttribute('aria-label', value === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  }
}

apply(preferred());
button?.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(key, next); } catch { /* private browsing can disable storage */ }
  apply(next);
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
