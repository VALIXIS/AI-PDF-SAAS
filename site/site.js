import './theme.js';

const prefersReduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Sibling-scoped stagger so every band (like Coral Stats) animates cleanly in sequence
const revealTargets = [...document.querySelectorAll('.lp-reveal,.feature,.step-grid article,.privacy,.suite-card,.numbers,.section-head,.section-head-row')];
const staggerCounts = new Map();
revealTargets.forEach(el => {
  if (!el.style.getPropertyValue('--stagger')) {
    const parent = el.parentElement || document.body;
    const idx = staggerCounts.get(parent) || 0;
    staggerCounts.set(parent, idx + 1);
    el.style.setProperty('--stagger', `${Math.min(idx, 5) * 65}ms`);
  }
});

// Lightweight count-up animation for stat numbers (> 0)
const countTargets = [...document.querySelectorAll('[data-count]')];
const animateCount = el => {
  if (el.dataset.counted) return;
  el.dataset.counted = '1';
  const target = Number(el.dataset.count || '0');
  const prefix = el.dataset.prefix || '';
  const suffix = el.dataset.suffix || '';
  if (prefersReduced || target === 0) {
    el.textContent = `${prefix}${target}${suffix}`;
    return;
  }
  const start = performance.now();
  const duration = 700;
  const step = now => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = `${prefix}${Math.round(target * eased)}${suffix}`;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};

const revealVisibleInView = () => {
  const vh = window.innerHeight || document.documentElement.clientHeight;
  for (const el of revealTargets) {
    if (el.classList.contains('visible')) continue;
    const r = el.getBoundingClientRect();
    if (r.top < vh + 40 && r.bottom > -40) {
      el.classList.add('visible');
      el.querySelectorAll('[data-count]').forEach(animateCount);
      observer.unobserve(el);
    }
  }
};

const observer = new IntersectionObserver(
  entries => entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
      entry.target.querySelectorAll('[data-count]').forEach(animateCount);
      observer.unobserve(entry.target);
    }
  }),
  { threshold: 0.01, rootMargin: '0px 0px 40px 0px' }
);
revealTargets.forEach(el => observer.observe(el));
revealVisibleInView();
countTargets.forEach(el => {
  if (prefersReduced) animateCount(el);
});

const header = document.querySelector('.site-header');
const progressBar = document.querySelector('.scroll-progress');
const body = document.body;

if (!prefersReduced) {
  const heroBand = document.querySelector('.lp-hero-band');
  const explodeBand = document.querySelector('.lp-indigo-band');
  const ghostWords = [...document.querySelectorAll('[data-ghost-speed]')];
  const bentoCards = [...document.querySelectorAll('.lp-bento-card,.suite-card,.feature')];
  const magnetics = [...document.querySelectorAll('.btn-magnetic')];

  let currentExplode = 0.25;
  let targetExplode = 0.25;
  let currentDrift = 0;
  let targetDrift = 0;
  let rafId = 0;

  const updateScrollTargets = () => {
    const scrollY = window.scrollY;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    if (progressBar) {
      progressBar.style.transform = `scaleX(${Math.min(1, Math.max(0, scrollY / maxScroll)).toFixed(4)})`;
    }
    if (header) {
      header.classList.toggle('scrolled', scrollY > 24);
    }
    if (heroBand) {
      const heroH = Math.max(1, heroBand.offsetHeight);
      targetDrift = Math.max(0, Math.min(1, scrollY / heroH));
    }
    if (explodeBand) {
      const r = explodeBand.getBoundingClientRect();
      const total = r.height + window.innerHeight * 0.4;
      const raw = (window.innerHeight * 0.85 - r.top) / Math.max(1, total);
      targetExplode = Math.max(0, Math.min(1, raw * 1.35));
    }
    for (const gw of ghostWords) {
      const speed = parseFloat(gw.dataset.ghostSpeed || '0.05');
      const r = gw.parentElement?.getBoundingClientRect();
      if (!r) continue;
      const offset = (window.innerHeight / 2 - (r.top + r.height / 2)) * speed * 1.8;
      gw.style.setProperty('--ghost-x', `${Math.max(-140, Math.min(140, offset)).toFixed(1)}px`);
    }
  };

  const tick = () => {
    currentExplode += (targetExplode - currentExplode) * 0.1;
    currentDrift += (targetDrift - currentDrift) * 0.14;
    body.style.setProperty('--lp-explode', currentExplode.toFixed(3));
    body.style.setProperty('--hero-drift', currentDrift.toFixed(3));

    const moving =
      Math.abs(targetExplode - currentExplode) > 0.004 ||
      Math.abs(targetDrift - currentDrift) > 0.003;

    if (moving) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = 0;
    }
  };

  const schedule = () => {
    if (!rafId) rafId = requestAnimationFrame(tick);
  };

  window.addEventListener('scroll', () => {
    updateScrollTargets();
    revealVisibleInView();
    schedule();
  }, { passive: true });

  window.addEventListener('resize', () => {
    updateScrollTargets();
    schedule();
  }, { passive: true });

  for (const card of bentoCards) {
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
      card.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
    });
  }

  for (const btn of magnetics) {
    btn.addEventListener('pointermove', e => {
      const r = btn.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) * 0.18;
      const dy = (e.clientY - (r.top + r.height / 2)) * 0.24;
      btn.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    });
    btn.addEventListener('pointerleave', () => {
      btn.style.transform = '';
    });
  }

  updateScrollTargets();
  schedule();
}
