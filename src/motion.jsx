/**
 * Shared Motion animation primitives, easing constants, and accessible wrappers.
 */
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';

/* ==========================================
   CRISP STUDIO SAAS MOTION TOKENS
   Calibrated for fast, tactile, zero-clutter UI
   ========================================== */

export const EASE_OUT = [0.22, 1, 0.36, 1];
export const EASE_IN_OUT = [0.4, 0, 0.2, 1];

export const SPRING_SNAPPY = {
  type: 'spring',
  stiffness: 520,
  damping: 36,
  mass: 0.8,
};

export const SPRING_SMOOTH = {
  type: 'spring',
  stiffness: 380,
  damping: 32,
  mass: 0.85,
};

export const SPRING_MICRO = {
  type: 'spring',
  stiffness: 600,
  damping: 34,
  mass: 0.6,
};

export const SPRING_GENTLE = {
  type: 'spring',
  stiffness: 280,
  damping: 28,
  mass: 0.9,
};

export const TWEEN_FAST = {
  duration: 0.18,
  ease: EASE_OUT,
};

export const TWEEN_STANDARD = {
  duration: 0.24,
  ease: EASE_OUT,
};

/* ==========================================
   PAGE TRANSITION WRAPPER
   ========================================== */
export function PageTransition({ children, className = '', style }) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      className={className}
      style={style}
      initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
      transition={{ duration: prefersReduced ? 0.1 : 0.2, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  );
}

/* ==========================================
   STAGGERED CONTAINER & ITEM
   ========================================== */
export const staggerContainerVariants = {
  hidden: {},
  show: {
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.02,
    },
  },
};

export const staggerItemVariants = {
  hidden: { opacity: 0, y: 10 },
  show: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.28,
      ease: EASE_OUT,
    },
  },
};

export function StaggerGroup({ children, className = '', style, as = 'div', ...rest }) {
  const prefersReduced = useReducedMotion();
  const Comp = motion[as] || motion.div;
  return (
    <Comp
      className={className}
      style={style}
      variants={staggerContainerVariants}
      initial={prefersReduced ? false : 'hidden'}
      animate="show"
      {...rest}
    >
      {children}
    </Comp>
  );
}

export function StaggerItem({ children, className = '', style, as = 'div', hoverLift = false, ...rest }) {
  const prefersReduced = useReducedMotion();
  const Comp = motion[as] || motion.div;
  return (
    <Comp
      className={className}
      style={style}
      variants={staggerItemVariants}
      whileHover={hoverLift && !prefersReduced ? { y: -2, transition: SPRING_MICRO } : undefined}
      {...rest}
    >
      {children}
    </Comp>
  );
}

/* ==========================================
   SMOOTH HEIGHT / PRESENCE COLLAPSE
   ========================================== */
export function PresenceCollapse({ show, children, className = '', style }) {
  const prefersReduced = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          className={className}
          style={{ overflow: 'hidden', ...style }}
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
          animate={prefersReduced ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
          transition={{ duration: prefersReduced ? 0.12 : 0.22, ease: EASE_OUT }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ==========================================
   PORTAL MODAL WITH REAL ENTER & EXIT MOTION
   ========================================== */
export function MotionModal({
  open,
  onClose,
  children,
  className = '',
  style,
  role = 'dialog',
  ariaLabelledBy,
  ariaLabel,
  usePortal = true,
}) {
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const content = (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          onClick={onClose}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
        >
          <motion.div
            className={`modal ${className}`.trim()}
            style={style}
            onClick={(e) => e.stopPropagation()}
            role={role}
            aria-modal="true"
            aria-labelledby={ariaLabelledBy}
            aria-label={ariaLabel}
            initial={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: 10 }
            }
            animate={
              prefersReduced
                ? { opacity: 1 }
                : { opacity: 1, scale: 1, y: 0 }
            }
            exit={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.97, y: 6 }
            }
            transition={prefersReduced ? { duration: 0.12 } : SPRING_SMOOTH}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (!usePortal || typeof document === 'undefined') {
    return content;
  }

  return createPortal(content, document.body);
}

/* ==========================================
   ANIMATED TABULAR NUMBER (KPI & ROLL CALL)
   ========================================== */
export function AnimatedNumber({ value, suffix = '', prefix = '', className = '' }) {
  const prefersReduced = useReducedMotion();
  const numericValue = Number.isFinite(Number(value)) ? Number(value) : 0;
  const mv = useMotionValue(numericValue);
  const spring = useSpring(mv, { stiffness: 260, damping: 28, mass: 0.7 });
  const display = useTransform(spring, (latest) => `${prefix}${Math.round(latest).toLocaleString()}${suffix}`);
  const firstRunRef = useRef(true);

  useEffect(() => {
    if (prefersReduced) {
      mv.jump(numericValue);
      return;
    }
    if (firstRunRef.current) {
      firstRunRef.current = false;
      mv.jump(numericValue);
      return;
    }
    mv.set(numericValue);
  }, [numericValue, mv, prefersReduced]);

  if (prefersReduced) {
    return (
      <span className={`tnum ${className}`.trim()}>
        {prefix}
        {Math.round(numericValue).toLocaleString()}
        {suffix}
      </span>
    );
  }

  return <motion.span className={`tnum ${className}`.trim()}>{display}</motion.span>;
}

/* ==========================================
   ANIMATED CHECKMARK (SVG PATH DRAW)
   ========================================== */
export function AnimatedCheckmark({ size = 18, strokeWidth = 2.6, color = 'currentColor' }) {
  const prefersReduced = useReducedMotion();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <motion.path
        d="M5 13l4.5 4.5L19 7.5"
        initial={prefersReduced ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.4 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.36, delay: 0.08, ease: EASE_OUT }}
      />
    </svg>
  );
}
