import './theme.js';

const prefersReduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Staggered reveal observer for all landing cards & sections
const revealTargets = [...document.querySelectorAll('.lp-reveal,.feature,.step-grid article,.privacy,.suite-card,.numbers,.section-head,.section-head-row')];
revealTargets.forEach((el, idx) => {
  if (!el.style.getPropertyValue('--stagger')) {
    el.style.setProperty('--stagger', `${(idx % 6) * 60}ms`);
  }
});

const revealVisibleInView = () => {
  const vh = window.innerHeight || document.documentElement.clientHeight;
  for (const el of revealTargets) {
    if (el.classList.contains('visible')) continue;
    const r = el.getBoundingClientRect();
    if (r.top < vh + 40 && r.bottom > -40) {
      el.classList.add('visible');
      observer.unobserve(el);
    }
  }
};

const observer = new IntersectionObserver(
  entries => entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
      observer.unobserve(entry.target);
    }
  }),
  { threshold: 0.01, rootMargin: '0px 0px 40px 0px' }
);
revealTargets.forEach(el => observer.observe(el));
revealVisibleInView();

const header = document.querySelector('.site-header');
const progressBar = document.querySelector('.scroll-progress');
const body = document.body;

if (!prefersReduced) {
  const heroStage = document.querySelector('.doc3d-stage');
  const explodeBand = document.querySelector('.lp-indigo-band');
  const ghostWords = [...document.querySelectorAll('[data-ghost-speed]')];
  const bentoCards = [...document.querySelectorAll('.lp-bento-card,.suite-card,.feature')];
  const magnetics = [...document.querySelectorAll('.btn-magnetic')];

  let targetPx = 0;
  let targetPy = 0;
  let currentPx = 0;
  let currentPy = 0;
  let currentExplode = 0.25;
  let targetExplode = 0.25;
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
    currentPx += (targetPx - currentPx) * 0.12;
    currentPy += (targetPy - currentPy) * 0.12;
    currentExplode += (targetExplode - currentExplode) * 0.1;

    body.style.setProperty('--pointer-x', currentPx.toFixed(2));
    body.style.setProperty('--pointer-y', currentPy.toFixed(2));
    body.style.setProperty('--lp-explode', currentExplode.toFixed(3));

    const moving =
      Math.abs(targetPx - currentPx) > 0.05 ||
      Math.abs(targetPy - currentPy) > 0.05 ||
      Math.abs(targetExplode - currentExplode) > 0.004;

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

  if (heroStage) {
    window.addEventListener('pointermove', e => {
      targetPx = ((e.clientX / Math.max(1, window.innerWidth)) - 0.5) * 24;
      targetPy = ((e.clientY / Math.max(1, window.innerHeight)) - 0.5) * 18;
      schedule();
    }, { passive: true });
  }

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
