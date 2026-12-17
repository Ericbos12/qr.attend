import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { animate, MotionConfig, useReducedMotion } from 'motion/react';

const REVEAL_SELECTORS = [
  '.topbar-inner > *',
  '.hero-grid > *',
  '.page-hero .wrap > *',
  '.section-header',
  '.product-showcase > *',
  '.feature-box',
  '.roadmap-banner > *',
  '.roadmap-card > *',
  '.service-item',
  '.contact-grid > *',
  '.contact-meta > *',
  '.contact-highlight-item',
  '.section-actions > *',
  '.product-actions > *',
  '.legal-card > *',
  '.footer-inner > *',
];

const HOVER_SELECTORS = [
  '.hero-card',
  '.product-showcase',
  '.feature-box',
  '.roadmap-banner',
  '.roadmap-card',
  '.service-item',
  '.contact-card',
  '.contact-highlight-item',
];

const EASE_OUT = [0.22, 1, 0.36, 1];

function MotionController() {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (prefersReducedMotion || !('IntersectionObserver' in window)) return undefined;

    const playback = [];
    const revealTargets = document.querySelectorAll(REVEAL_SELECTORS.join(', '));
    const siblingOrder = new Map();
    const targetOrder = new Map();

    revealTargets.forEach((target) => {
      const parent = target.parentElement;
      const order = siblingOrder.get(parent) || 0;
      siblingOrder.set(parent, order + 1);
      targetOrder.set(target, order);
      target.dataset.motionReveal = '';
    });

    if (revealTargets.length > 0) {
      document.documentElement.classList.add('motion-ready');
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;

          const target = entry.target;
          const isHeroColumn = target.parentElement?.classList.contains('hero-grid');
          const order = targetOrder.get(target) || 0;
          const startX = isHeroColumn ? (order === 0 ? -48 : 48) : 0;
          const startRotate = isHeroColumn ? (order === 0 ? -1.5 : 1.5) : 0;

          playback.push(
            animate(
              target,
              {
                opacity: [0, 1],
                x: [startX, 0],
                y: [26, 0],
                scale: [0.975, 1],
                rotate: [startRotate, 0],
              },
              {
                duration: 0.78,
                delay: Math.min(order * 0.09, 0.36),
                ease: EASE_OUT,
              }
            )
          );
          observer.unobserve(target);
        });
      },
      { threshold: 0.1, rootMargin: '0px 0px -32px 0px' }
    );

    revealTargets.forEach((target) => observer.observe(target));

    const removeListeners = [];
    const canHover = window.matchMedia('(hover: hover)').matches;
    if (canHover) {
      document.querySelectorAll(HOVER_SELECTORS.join(', ')).forEach((element) => {
        const onEnter = () => {
          playback.push(
            animate(element, { y: -8, scale: 1.018 }, { type: 'spring', stiffness: 420, damping: 30 })
          );
        };
        const onLeave = () => {
          playback.push(
            animate(element, { y: 0, scale: 1 }, { type: 'spring', stiffness: 420, damping: 30 })
          );
        };
        element.addEventListener('pointerenter', onEnter);
        element.addEventListener('pointerleave', onLeave);
        removeListeners.push(() => {
          element.removeEventListener('pointerenter', onEnter);
          element.removeEventListener('pointerleave', onLeave);
        });
      });

      document.querySelectorAll('.btn, .hero-card-link, .menu-btn, .logo').forEach((element) => {
        const onEnter = () =>
          playback.push(
            animate(element, { y: -2, scale: 1.025 }, { type: 'spring', stiffness: 500, damping: 28 })
          );
        const onLeave = () =>
          playback.push(
            animate(element, { y: 0, scale: 1 }, { type: 'spring', stiffness: 500, damping: 28 })
          );
        const onDown = () => playback.push(animate(element, { scale: 0.96 }, { duration: 0.09 }));
        const onUp = () => playback.push(animate(element, { scale: 1 }, { type: 'spring', stiffness: 600, damping: 30 }));
        element.addEventListener('pointerenter', onEnter);
        element.addEventListener('pointerleave', onLeave);
        element.addEventListener('pointerdown', onDown);
        element.addEventListener('pointerup', onUp);
        element.addEventListener('pointercancel', onUp);
        removeListeners.push(() => {
          element.removeEventListener('pointerenter', onEnter);
          element.removeEventListener('pointerleave', onLeave);
          element.removeEventListener('pointerdown', onDown);
          element.removeEventListener('pointerup', onUp);
          element.removeEventListener('pointercancel', onUp);
        });
      });
    }

    const statusDot = document.querySelector('.status-dot');
    if (statusDot) {
      playback.push(
        animate(
          statusDot,
          { scale: [1, 1.35, 1], opacity: [1, 0.72, 1] },
          { duration: 2.2, ease: 'easeInOut', repeat: Infinity }
        )
      );
    }

    const mobileNav = document.getElementById('mobile-nav');
    const onMobileMenu = (event) => {
      if (!mobileNav) return;
      const links = Array.from(mobileNav.querySelectorAll('a'));
      links.forEach((link, index) => {
        playback.push(
          animate(
            link,
            event.detail?.open
              ? { opacity: [0, 1], x: [-14, 0] }
              : { opacity: 0, x: -10 },
            { duration: event.detail?.open ? 0.32 : 0.16, delay: event.detail?.open ? index * 0.055 : 0, ease: EASE_OUT }
          )
        );
      });
    };
    window.addEventListener('ricloop:mobile-menu', onMobileMenu);

    return () => {
      observer.disconnect();
      removeListeners.forEach((remove) => remove());
      window.removeEventListener('ricloop:mobile-menu', onMobileMenu);
      playback.forEach((controls) => controls.stop());
      document.documentElement.classList.remove('motion-ready');
      revealTargets.forEach((target) => {
        delete target.dataset.motionReveal;
      });
    };
  }, [prefersReducedMotion]);

  return null;
}

const mount = document.createElement('div');
mount.id = 'motion-controller';
mount.hidden = true;
document.body.appendChild(mount);

createRoot(mount).render(
  <MotionConfig reducedMotion="user">
    <MotionController />
  </MotionConfig>
);
