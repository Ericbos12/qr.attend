/**
 * Reusable AttendLoop brand logo mark and wordmark component.
 */
import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { EASE_OUT, SPRING_MICRO } from '../motion';

const BRACKETS = [
  { d: 'M12 24V18C12 14.686 14.686 12 18 12H24', stroke: '#2563eb', delay: 0.03 },
  { d: 'M40 12H46C49.314 12 52 14.686 52 18V24', stroke: '#2563eb', delay: 0.08 },
  { d: 'M12 40V46C12 49.314 14.686 52 18 52H24', stroke: '#10c96f', delay: 0.13 },
  { d: 'M40 52H46C49.314 52 52 49.314 52 46V40', stroke: '#10c96f', delay: 0.18 },
];

const PIXELS = [
  { x: 34.5, y: 34.5, fill: '#10c96f', delay: 0.2 },
  { x: 40.6, y: 34.5, fill: '#10c96f', delay: 0.25 },
  { x: 34.5, y: 40.6, fill: '#10c96f', delay: 0.3 },
  { x: 40.6, y: 40.6, fill: '#2563eb', delay: 0.35 },
];

export function BrandMark({ size = 34, animated = false }) {
  const prefersReduced = useReducedMotion();
  const shouldAnimate = animated && !prefersReduced;

  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="brand-mark-svg"
      style={{ flexShrink: 0, display: 'block', borderRadius: Math.round(size * 0.25) }}
      whileHover={prefersReduced ? undefined : { scale: 1.04 }}
      transition={SPRING_MICRO}
    >
      <rect width="64" height="64" rx="16" fill="#ffffff" />
      {BRACKETS.map((b, idx) => (
        <motion.path
          key={idx}
          d={b.d}
          stroke={b.stroke}
          strokeWidth="4.5"
          strokeLinecap="round"
          initial={shouldAnimate ? { pathLength: 0, opacity: 0.2 } : false}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.48, delay: b.delay, ease: EASE_OUT }}
        />
      ))}
      <motion.g
        style={{ transformOrigin: '32px 32px' }}
        initial={shouldAnimate ? { opacity: 0, scale: 0.88 } : false}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.36, delay: 0.12, ease: EASE_OUT }}
      >
        <rect x="19" y="19" width="10.5" height="10.5" rx="2.2" stroke="#0f2b5b" strokeWidth="2.8" />
        <rect x="22.8" y="22.8" width="3" height="3" rx="0.8" fill="#0f2b5b" />
        <rect x="34.5" y="19" width="10.5" height="10.5" rx="2.2" stroke="#0f2b5b" strokeWidth="2.8" />
        <rect x="38.3" y="22.8" width="3" height="3" rx="0.8" fill="#0f2b5b" />
        <rect x="19" y="34.5" width="10.5" height="10.5" rx="2.2" stroke="#0f2b5b" strokeWidth="2.8" />
        <rect x="22.8" y="38.3" width="3" height="3" rx="0.8" fill="#0f2b5b" />
      </motion.g>
      <g>
        {PIXELS.map((px, idx) => (
          <motion.rect
            key={idx}
            x={px.x}
            y={px.y}
            width="4.4"
            height="4.4"
            rx="1"
            fill={px.fill}
            style={{ transformOrigin: `${px.x + 2.2}px ${px.y + 2.2}px` }}
            initial={shouldAnimate ? { opacity: 0, scale: 0.3 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ ...SPRING_MICRO, delay: px.delay }}
          />
        ))}
      </g>
    </motion.svg>
  );
}

export default function BrandLogo({ size = 34, dark = false, showText = true, animated = false }) {
  const prefersReduced = useReducedMotion();
  const shouldAnimate = animated && !prefersReduced;
  const fontSize = Math.max(15, Math.round(size * 0.56));

  return (
    <span
      className="brand-logo-wrap"
      style={{ display: 'inline-flex', alignItems: 'center', gap: Math.round(size * 0.3) }}
    >
      <BrandMark size={size} animated={animated} />
      {showText && (
        <span
          className="brand-wordmark-mask"
          style={{
            fontWeight: 800,
            fontSize: `${fontSize}px`,
            letterSpacing: '-0.03em',
            lineHeight: 1.08,
            display: 'inline-flex',
            alignItems: 'baseline',
          }}
        >
          <motion.span
            style={{ display: 'inline-flex', alignItems: 'baseline' }}
            initial={shouldAnimate ? { opacity: 0, y: '90%' } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.44, delay: 0.16, ease: EASE_OUT }}
          >
            <span style={{ color: dark ? '#ffffff' : 'var(--ink)' }}>attend</span>
            <span style={{ color: '#10c96f', marginLeft: 1 }}>loop</span>
          </motion.span>
        </span>
      )}
    </span>
  );
}
