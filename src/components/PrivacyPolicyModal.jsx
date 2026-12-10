import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, ShieldCheck, ArrowLeft } from 'lucide-react';
import BrandLogo from './BrandLogo';

function PrivacyPolicyBody() {
  return (
    <div className="privacy-content">
      <p className="privacy-updated">Effective: December 2026 · Service Operator: AttendQR</p>

      <p>
        AttendQR is a classroom attendance register operated to help instructors verify live in-class
        attendance with minimal personal data. We collect only what is strictly necessary to run the
        service and process paid passes.
      </p>

      <h3>1. Only Necessary Data Collected</h3>
      <ul>
        <li>
          <strong>Instructor accounts:</strong> Full name, email address, and either a one-way salted
          cryptographic password hash (scrypt) or verified Google account name/email when you choose{' '}
          <strong>Continue with Google</strong>.
        </li>
        <li>
          <strong>Course &amp; attendance records:</strong> Course code, course title, lecture room,
          session timestamps, and student check-in entries (Student ID, full name, timestamp, and
          Present/Late status).
        </li>
        <li>
          <strong>Billing &amp; payment metadata:</strong> When you purchase a Monthly or Semester Pass,
          we store only minimal transaction metadata needed to activate your pass and display your payment
          history — payment reference, selected plan, amount and currency (GHS), payment status, channel
          (e.g., Mobile Money or Card), Paystack transaction ID, and coverage dates.{' '}
          <strong>
            AttendQR never collects, sees, or stores full card numbers, CVV codes, or Mobile Money PINs.
          </strong>
        </li>
        <li>
          <strong>Anti-fraud signals, cookies &amp; optional GPS (minimized):</strong> We use strictly
          necessary first-party <code>HttpOnly</code> cookies to keep instructors signed in securely,
          protect the Owner 2FA gate and Google OAuth flow, and assign a random 30-day device identifier
          that prevents duplicate check-ins from one phone. Students may optionally choose to save their
          Student ID and full name locally in their own browser for faster check-ins (clearable anytime).
          IP addresses are used strictly for rate limiting and are <strong>not</strong> stored in
          attendance records. If an instructor enables optional Classroom GPS Radius, the classroom pin
          is stored with that session while retained, whereas student GPS coordinates are verified once
          in memory at check-in and are <strong>never stored or tracked</strong>.
        </li>
        <li>
          <strong>Operational presence &amp; support reports:</strong> Instructor accounts record a
          lightweight last-active timestamp for platform reliability and operations, plus the subject
          and message you intentionally submit via Report a Problem.
        </li>
      </ul>

      <h3>2. Lawful Basis &amp; Applicable Data Protection Laws</h3>
      <p>
        We process personal data in alignment with the{' '}
        <strong>Ghana Data Protection Act, 2012 (Act 843)</strong>, the{' '}
        <strong>EU/UK GDPR</strong>, and educational privacy best practices (including FERPA data
        minimization principles):
      </p>
      <ul>
        <li>
          <strong>Consent:</strong> Instructor account registration, optional Google Sign-In, and student
          check-in submission.
        </li>
        <li>
          <strong>Contract performance &amp; billing:</strong> Processing pass purchases, extending access
          windows, verifying payment confirmations, and providing billing receipts and support.
        </li>
        <li>
          <strong>Educational administration &amp; integrity:</strong> Recording accurate class
          attendance and preventing fraudulent proxy check-ins.
        </li>
      </ul>

      <h3>3. Third-Party Services &amp; Payment Processing</h3>
      <p>
        AttendQR contains <strong>no advertising trackers or third-party social embeds</strong>.
        External services are limited strictly to:
      </p>
      <ul>
        <li>
          <strong>Paystack (Payments):</strong> Online checkouts (MTN MoMo, Telecel Cash, AT Money, Visa,
          Mastercard, bank, and USSD) are processed directly by <strong>Paystack</strong> on its PCI-DSS
          compliant checkout pages. We transmit only your account email, plan amount, currency, and
          payment reference to initiate and verify transactions. Payment credentials are handled solely by
          Paystack under Paystack&apos;s Privacy Policy.
        </li>
        <li>
          <strong>Authentication, hosting &amp; delivery:</strong> Google Sign-In (only when you click
          Continue with Google), Google Fonts, cookieless privacy-friendly page-view counts (Vercel Web
          Analytics, with query tokens stripped and no cookies stored), and transactional email delivery
          for verification/reset codes and support reports.
        </li>
      </ul>

      <h3>4. Your Rights &amp; Data Control</h3>
      <p>
        You have the right to access, correct, export (CSV), or permanently delete your data at any time.
        Instructors can edit or delete any course, session, or student entry directly, and can permanently
        delete their entire account and all associated courses, attendance records, support reports,
        active sessions, and in-app payment history from the Account menu (protected by password or
        email-code re-authentication). Please note that Paystack may retain payment transaction records
        independently as required by applicable financial and anti-fraud regulations.
      </p>

      <h3>5. Service Operator &amp; Contact</h3>
      <p>
        <strong>Service:</strong> AttendQR Classroom Attendance Platform
        <br />
        <strong>Support &amp; Data Protection Contact:</strong>{' '}
        <a href="mailto:attend.qrsupport@gmail.com" className="policy-mail-link">
          attend.qrsupport@gmail.com
        </a>
        <br />
        Signed-in instructors can also submit requests via the in-app <strong>Report a problem</strong> form.
      </p>
    </div>
  );
}

export function PrivacyPolicyPage({ onGoHome }) {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg, #f8fafc)',
        padding: '32px 16px 56px',
      }}
    >
      <div
        className="panel"
        style={{
          maxWidth: 720,
          margin: '0 auto',
          padding: '28px 32px',
          background: '#ffffff',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            paddingBottom: 18,
            marginBottom: 22,
            borderBottom: '1px solid var(--border)',
            flexWrap: 'wrap',
          }}
        >
          <BrandLogo size={30} />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onGoHome}
          >
            <ArrowLeft size={14} strokeWidth={1.75} /> Back to AttendQR
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <div className="confirm-icon" aria-hidden="true">
            <ShieldCheck size={17} strokeWidth={1.75} />
          </div>
          <h1 className="page-title" style={{ margin: 0 }}>
            Privacy Policy
          </h1>
        </div>

        <PrivacyPolicyBody />
      </div>
    </div>
  );
}

export default function PrivacyPolicyModal({ open, onClose }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal modal-animate"
        style={{ maxWidth: 580 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-modal-title"
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <div className="confirm-icon" aria-hidden="true">
              <ShieldCheck size={16} strokeWidth={1.75} />
            </div>
            <h2 id="privacy-modal-title" className="modal-title">
              Privacy Policy
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost icon-btn"
            onClick={onClose}
            aria-label="Close privacy policy dialog"
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        <PrivacyPolicyBody />

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close policy
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
