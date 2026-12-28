/**
 * GSAP + ScrollTrigger registration helper for scroll-driven animations.
 */
import { useEffect, useLayoutEffect } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Runs a GSAP animation setup inside a scoped gsap.context() and reverts it on unmount/deps change.
 * Automatically skips animations when the user prefers reduced motion unless `runOnReducedMotion` is true.
 */
export function useGsapContext(scopeRef, setup, deps = [], options = {}) {
  const { runOnReducedMotion = false } = options;

  useIsomorphicLayoutEffect(() => {
    const scope = scopeRef?.current;
    if (!scope) return undefined;
    if (!runOnReducedMotion && prefersReducedMotion()) return undefined;

    const ctx = gsap.context((self) => {
      setup(gsap, self);
    }, scope);

    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export { gsap, ScrollTrigger };
