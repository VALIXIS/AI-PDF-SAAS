import './theme.js';

const prefersReduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Staggered intersection reveal for cards, steps, numbers, and privacy section
const revealTargets = [...document.querySelectorAll('.feature,.step-grid article,.privacy,.suite-card,.numbers,.section-head,.section-head-row')];
revealTargets.forEach((el, idx) => {
  if (!el.style.getPropertyValue('--stagger')) {
    el.style.setProperty('--stagger', `${(idx % 6) * 55}ms`);
  }
});

const observer = new IntersectionObserver(
  entries => entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
      observer.unobserve(entry.target);
    }
  }),
  { threshold: 0.08 }
);
revealTargets.forEach(el => observer.observe(el));

// Header scroll elevation + reading progress bar
const header = document.querySelector('.site-header');
const progressBar = document.querySelector('.scroll-progress');

if (!prefersReduced) {
  const parallaxNodes = [...document.querySelectorAll('[data-parallax]')];
  const heroArt = document.querySelector('.hero-art');
  const tiltCards = [...document.querySelectorAll('.suite-card,.feature')];

  let targetScroll = window.scrollY;
  let currentScroll = targetScroll;
  let pointerX = 0;
  let pointerY = 0;
  let rafId = 0;

  const updateScrollEffects = () => {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    if (progressBar) {
      progressBar.style.transform = `scaleX(${Math.min(1, Math.max(0, window.scrollY / maxScroll)).toFixed(4)})`;
    }
    if (header) {
      header.classList.toggle('scrolled', window.scrollY > 24);
    }
  };

  const tick = () => {
    currentScroll += (targetScroll - currentScroll) * 0.14;
    for (const node of parallaxNodes) {
      const speed = parseFloat(node.dataset.parallax || '0');
      const rect = node.getBoundingClientRect();
      const centerOffset = (rect.top + rect.height / 2) - window.innerHeight / 2;
      const y = Math.max(-56, Math.min(56, centerOffset * speed));
      const x = node.dataset.parallaxMouse ? pointerX * parseFloat(node.dataset.parallaxMouse) : 0;
      const py = node.dataset.parallaxMouse ? pointerY * parseFloat(node.dataset.parallaxMouse) : 0;
      const rx = node.dataset.parallaxTilt ? (-pointerY * 0.35).toFixed(2) : '0';
      const ry = node.dataset.parallaxTilt ? (pointerX * 0.35).toFixed(2) : '0';
      node.style.transform = `perspective(1200px) rotateX(${rx}deg) rotateY(${ry}deg) translate3d(${x.toFixed(2)}px, ${(y + py).toFixed(2)}px, 0)`;
    }
    if (Math.abs(targetScroll - currentScroll) > 0.25) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = 0;
    }
  };

  const schedule = () => {
    if (!rafId) rafId = requestAnimationFrame(tick);
  };

  window.addEventListener('scroll', () => {
    targetScroll = window.scrollY;
    updateScrollEffects();
    schedule();
  }, { passive: true });

  if (heroArt) {
    heroArt.addEventListener('pointermove', e => {
      const r = heroArt.getBoundingClientRect();
      pointerX = ((e.clientX - r.left) / r.width - 0.5) * 26;
      pointerY = ((e.clientY - r.top) / r.height - 0.5) * 26;
      schedule();
    });
    heroArt.addEventListener('pointerleave', () => {
      pointerX = 0;
      pointerY = 0;
      schedule();
    });
  }

  for (const card of tiltCards) {
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
      card.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
    });
  }

  updateScrollEffects();
  schedule();
}
