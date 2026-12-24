import './theme.js';

const prefersReduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const observer = new IntersectionObserver(
  entries => entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
      observer.unobserve(entry.target);
    }
  }),
  { threshold: 0.1 }
);
document.querySelectorAll('.feature,.step-grid article,.privacy,.suite-card,.numbers').forEach(el => observer.observe(el));

if (!prefersReduced) {
  const parallaxNodes = [...document.querySelectorAll('[data-parallax]')];
  const heroArt = document.querySelector('.hero-art');
  let targetScroll = window.scrollY;
  let currentScroll = targetScroll;
  let pointerX = 0;
  let pointerY = 0;
  let rafId = 0;

  const tick = () => {
    currentScroll += (targetScroll - currentScroll) * 0.12;
    for (const node of parallaxNodes) {
      const speed = parseFloat(node.dataset.parallax || '0');
      const rect = node.getBoundingClientRect();
      const centerOffset = (rect.top + rect.height / 2) - window.innerHeight / 2;
      const y = Math.max(-42, Math.min(42, centerOffset * speed));
      const x = node.dataset.parallaxMouse ? pointerX * parseFloat(node.dataset.parallaxMouse) : 0;
      const py = node.dataset.parallaxMouse ? pointerY * parseFloat(node.dataset.parallaxMouse) : 0;
      node.style.transform = `translate3d(${x.toFixed(2)}px, ${(y + py).toFixed(2)}px, 0)`;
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
    schedule();
  }, { passive: true });

  if (heroArt) {
    heroArt.addEventListener('pointermove', e => {
      const r = heroArt.getBoundingClientRect();
      pointerX = ((e.clientX - r.left) / r.width - 0.5) * 24;
      pointerY = ((e.clientY - r.top) / r.height - 0.5) * 24;
      schedule();
    });
    heroArt.addEventListener('pointerleave', () => {
      pointerX = 0;
      pointerY = 0;
      schedule();
    });
  }
  schedule();
}
