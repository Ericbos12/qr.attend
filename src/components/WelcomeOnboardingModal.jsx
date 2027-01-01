/**
 * First-run onboarding modal introducing instructors to QR attendance workflows.
 */
import React from 'react';
import { QrCode, BookOpen, Download, ShieldCheck, ArrowRight, X } from 'lucide-react';
import { MotionModal, StaggerGroup, StaggerItem } from '../motion';
import BrandLogo from './BrandLogo';

const STEPS = [
  {
    icon: BookOpen,
    title: '1. Add your courses',
    desc: 'Save your course codes, titles, and rooms once so starting a lecture takes one click.',
  },
  {
    icon: QrCode,
    title: '2. Project a rotating QR code',
    desc: 'Codes refresh automatically every 5–30 seconds. Students scan with their phone camera (no app or student login required) and check in immediately.',
  },
  {
    icon: ShieldCheck,
    title: '3. Prevent proxy check-ins automatically',
    desc: 'One-device-per-session locking and rotating single-use tickets help stop students from signing in for absent classmates.',
  },
  {
    icon: Download,
    title: '4. Export attendance reports anytime',
    desc: 'Review Present and Late arrivals live and download clean CSV sheets for your records.',
  },
];

export default function WelcomeOnboardingModal({ open, teacherName, onClose }) {
  const firstName = String(teacherName || '').trim().split(/\s+/)[0] || 'there';

  return (
    <MotionModal
      open={open}
      onClose={onClose}
      className="welcome-modal"
      ariaLabelledBy="welcome-modal-title"
    >
      <div className="welcome-modal-top">
        <BrandLogo size={30} animated />
        <button
          type="button"
          className="btn btn-ghost icon-btn"
          onClick={onClose}
          aria-label="Close welcome guide"
        >
          <X size={16} strokeWidth={1.75} />
        </button>
      </div>

      <div className="welcome-modal-hero">
        <span className="welcome-badge">Welcome to AttendLoop</span>
        <h2 id="welcome-modal-title" className="welcome-modal-title">
          Hi {firstName}, here&apos;s what AttendLoop does for your classes
        </h2>
        <p className="welcome-modal-sub">
          AttendLoop by Ricloop is a real-time QR code classroom attendance platform. Instead of passing paper
          sign-in sheets around class, you project a secure rotating QR code and watch verified
          student check-ins arrive live.
        </p>
      </div>

      <StaggerGroup className="welcome-steps">
        {STEPS.map((step) => {
          const Icon = step.icon;
          return (
            <StaggerItem key={step.title} className="welcome-step">
              <div className="welcome-step-icon">
                <Icon size={17} strokeWidth={1.9} />
              </div>
              <div>
                <strong>{step.title}</strong>
                <p>{step.desc}</p>
              </div>
            </StaggerItem>
          );
        })}
      </StaggerGroup>

      <div className="welcome-modal-actions">
        <button
          type="button"
          className="auth-wati-primary-btn welcome-cta-btn"
          onClick={onClose}
        >
          <span>Go to my dashboard</span>
          <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </MotionModal>
  );
}
