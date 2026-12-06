import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, FileText, ArrowLeft } from 'lucide-react';
import BrandLogo from './BrandLogo';

function TermsBody() {
  return (
    <div className="privacy-content">
      <p className="privacy-updated">Effective: December 2026 · Service Operator: AttendQR</p>

      <p>
        These Terms and Conditions govern your access to and use of the AttendQR Classroom Attendance
        Platform (&ldquo;AttendQR&rdquo;). By creating an account, purchasing a pass, or using the
        service, you agree to these terms.
      </p>

      <h3>1. Eligibility &amp; Accounts</h3>
      <ul>
        <li>
          AttendQR instructor accounts are intended for educators, teaching assistants, and academic
          administrators managing legitimate classroom attendance.
        </li>
        <li>
          You are responsible for keeping your login credentials secure and for all courses, sessions, and
          attendance records managed under your account.
        </li>
      </ul>

      <h3>2. Free Trial &amp; Paid Passes</h3>
      <ul>
        <li>
          <strong>1-Month Free Trial:</strong> New instructor accounts receive a 30-day free trial with
          full access to evaluate AttendQR. No payment method is required to start the trial. When the
          trial ends, dashboard features lock until you purchase a pass, while your saved data remains
          intact.
        </li>
        <li>
          <strong>Prepaid Passes (No Auto-Renewal):</strong> Paid access is offered as fixed-term,
          non-auto-renewing passes priced in Ghana Cedis (GHS):
          <ul>
            <li>
              <strong>Monthly Pass (30 days):</strong> Unlimited courses and live QR sessions, rotating QR
              codes, one-device lock, live projector view, manual entry/editing, and single-session CSV
              export.
            </li>
            <li>
              <strong>Semester Pass (150 days / 5 months):</strong> Everything in Monthly Pass, plus
              Classroom GPS geofencing, cross-session Attendance Reports &amp; analytics, and bulk
              semester CSV exports.
            </li>
          </ul>
        </li>
        <li>
          <strong>Early Renewals &amp; Pricing:</strong> Purchasing a pass while your trial or current
          pass is still active adds the new pass duration onto your existing expiry date. Current plan
          prices are always shown clearly in Billing prior to checkout. AttendQR may adjust pricing for
          future purchases without affecting already-paid active periods.
        </li>
      </ul>

      <h3>3. Payments &amp; Billing (Paystack)</h3>
      <p>
        All online payments are processed securely in GHS via <strong>Paystack</strong> (supporting MTN
        MoMo, Telecel Cash, AT Money, Visa, Mastercard, bank, and USSD). Passes activate automatically
        once Paystack confirms payment. If your Mobile Money wallet or card was debited and your pass does
        not activate immediately, use the verification check on the Billing page or contact support with
        your payment reference.
      </p>

      <h3>4. Cancellations &amp; Refund Policy</h3>
      <ul>
        <li>
          <strong>No automatic rebilling:</strong> Because AttendQR uses prepaid passes rather than
          recurring charges, you do not need to cancel to avoid future charges — simply let your pass
          expire when you no longer need it.
        </li>
        <li>
          <strong>Refunds:</strong> If you experience a duplicate charge, an unsuccessful activation after
          being debited, or a material technical issue that prevents you from using your pass, contact{' '}
          <a href="mailto:attend.qrsupport@gmail.com" className="policy-mail-link">
            attend.qrsupport@gmail.com
          </a>{' '}
          within <strong>7 days</strong> of payment with your payment reference so we can verify and issue
          a refund or account credit where appropriate. Partially used pass periods are otherwise
          non-refundable except as required by law.
        </li>
      </ul>

      <h3>5. Acceptable Use &amp; Classroom Integrity</h3>
      <ul>
        <li>
          Instructors are responsible for collecting and handling student attendance records in compliance
          with institutional rules and applicable data protection laws.
        </li>
        <li>
          You agree not to misuse the platform, attempt to bypass QR anti-cheat, device-lock, geofencing,
          or plan controls, probe or disrupt our servers, or submit false attendance data.
        </li>
      </ul>

      <h3>6. Availability, Data Export &amp; Account Deletion</h3>
      <p>
        We strive to keep AttendQR reliable and available, but the service is provided &ldquo;as is&rdquo;
        without warranty of uninterrupted uptime or exact device GPS accuracy. You may export your
        attendance records as CSV at any time while access is active, and you may permanently delete your
        account and associated data from the Account menu. We may suspend or terminate accounts that
        violate these terms or engage in payment fraud.
      </p>

      <h3>7. Updates, Governing Law &amp; Contact</h3>
      <p>
        We may update these Terms and Conditions from time to time; the effective date above reflects the
        latest version. These terms are governed by the laws of the <strong>Republic of Ghana</strong>,
        without limiting any mandatory consumer rights under applicable law.
        <br />
        <strong>Support Contact:</strong>{' '}
        <a href="mailto:attend.qrsupport@gmail.com" className="policy-mail-link">
          attend.qrsupport@gmail.com
        </a>
      </p>
    </div>
  );
}

export function TermsPage({ onGoHome }) {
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
            <FileText size={17} strokeWidth={1.75} />
          </div>
          <h1 className="page-title" style={{ margin: 0 }}>
            Terms &amp; Conditions
          </h1>
        </div>

        <TermsBody />
      </div>
    </div>
  );
}

export default function TermsModal({ open, onClose }) {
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
        style={{ maxWidth: 600 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="terms-modal-title"
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <div className="confirm-icon" aria-hidden="true">
              <FileText size={16} strokeWidth={1.75} />
            </div>
            <h2 id="terms-modal-title" className="modal-title">
              Terms &amp; Conditions
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost icon-btn"
            onClick={onClose}
            aria-label="Close terms and conditions dialog"
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        <TermsBody />

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close terms
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
