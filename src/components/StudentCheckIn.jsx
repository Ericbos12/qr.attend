/**
 * Mobile-friendly student check-in form tied to a rotating QR scan ticket.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertCircle } from 'lucide-react';
import {
  api,
  clearStudentProfile,
  getOrCreateDeviceId,
  getSavedStudentProfile,
  saveStudentProfile,
} from '../api';
import { getBestGeoPosition } from '../geo';
import {
  AnimatedCheckmark,
  EASE_OUT,
  PresenceCollapse,
  SPRING_MICRO,
  SPRING_SMOOTH,
  StaggerGroup,
  StaggerItem,
} from '../motion';
import BrandLogo from './BrandLogo';
import PrivacyPolicyModal from './PrivacyPolicyModal';
import { useGsapContext } from '../gsap';

export default function StudentCheckIn({ onGoHome }) {
  const prefersReduced = useReducedMotion();
  const saved = getSavedStudentProfile();
  const [studentId, setStudentId] = useState(saved?.studentId || '');
  const [studentName, setStudentName] = useState(saved?.studentName || '');
  const [hasSavedProfile, setHasSavedProfile] = useState(Boolean(saved?.studentId || saved?.studentName));
  const [rememberProfile, setRememberProfile] = useState(Boolean(saved?.studentId || saved?.studentName));
  const [studentConsent, setStudentConsent] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);

  const [claimState, setClaimState] = useState('verifying'); // 'verifying' | 'ready' | 'blocked'
  const [ticketId, setTicketId] = useState('');
  const [ticketExpiresAt, setTicketExpiresAt] = useState(0);
  const [ticketTotalSec, setTicketTotalSec] = useState(120);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [sessionInfo, setSessionInfo] = useState(null);
  const [blockReason, setBlockReason] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null);
  const receiptRef = useRef(null);

  useGsapContext(
    receiptRef,
    (gsap) => {
      if (!receipt) return;
      gsap.from('.receipt-badge', {
        scale: 0.4,
        rotation: -12,
        opacity: 0,
        duration: 0.5,
        ease: 'back.out(1.8)',
        clearProps: 'transform,opacity',
      });
    },
    [receipt]
  );

  // Capture initial QR parameters once so React StrictMode remounts do not lose them after URL wipe
  const initialScanParamsRef = useRef(null);
  if (initialScanParamsRef.current === null) {
    const params = new URLSearchParams(window.location.search);
    initialScanParamsRef.current = {
      sessionId: params.get('s') || '',
      token: params.get('t') || '',
    };
  }

  // Immediately exchange live QR token for a single-use device-bound ticket,
  // and strip query parameters from the URL bar so the link cannot be shared.
  useEffect(() => {
    const { sessionId: urlSessionId, token: urlToken } = initialScanParamsRef.current;

    if (window.location.search) {
      window.history.replaceState({}, '', '/checkin');
    }

    if (!urlSessionId || !urlToken) {
      setClaimState('blocked');
      setBlockReason(
        'Direct links are not accepted. Please scan the live QR code currently displayed in the classroom.'
      );
      return;
    }

    let active = true;
    const deviceId = getOrCreateDeviceId();

    api
      .claimQrScan({ sessionId: urlSessionId, token: urlToken, deviceId })
      .then((res) => {
        if (!active) return;
        const durationMs =
          typeof res.expiresInMs === 'number' && Number.isFinite(res.expiresInMs)
            ? Math.max(1000, res.expiresInMs)
            : typeof res.serverTime === 'number' && Number.isFinite(res.serverTime)
            ? Math.max(1000, res.expiresAt - res.serverTime)
            : Math.max(1000, res.expiresAt - Date.now());
        setTicketId(res.ticketId);
        setTicketTotalSec(Math.max(1, Math.ceil(durationMs / 1000)));
        setTicketExpiresAt(Date.now() + durationMs);
        setSessionInfo(res.session);
        setClaimState('ready');
      })
      .catch((err) => {
        if (!active) return;
        setClaimState('blocked');
        setBlockReason(err.message);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (claimState !== 'ready' || !ticketExpiresAt || receipt) return;
    const update = () => {
      const left = Math.max(0, Math.ceil((ticketExpiresAt - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) {
        setClaimState('blocked');
        setBlockReason('Your check-in window expired. Please scan the live QR code on screen again.');
      }
    };
    update();
    const timer = setInterval(update, 500);
    return () => clearInterval(timer);
  }, [claimState, ticketExpiresAt, receipt]);

  function getBrowserCoords() {
    return getBestGeoPosition({ desiredAccuracyMeters: 40, maxWaitMs: 4000, timeoutMs: 12000 });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const deviceId = getOrCreateDeviceId();
      let coords = null;
      if (sessionInfo?.geoLockRequired) {
        coords = await getBrowserCoords();
      }

      const data = await api.studentCheckIn({
        ticketId,
        studentId: studentId.trim(),
        studentName: studentName.trim(),
        deviceId,
        coords,
        consentAccepted: studentConsent,
      });

      if (rememberProfile) {
        saveStudentProfile({
          studentId: studentId.trim(),
          studentName: studentName.trim(),
        });
        setHasSavedProfile(true);
      } else {
        clearStudentProfile();
        setHasSavedProfile(false);
      }
      setReceipt(data);
    } catch (err) {
      setError(err.message);
      if (err.code === 'TICKET_EXPIRED' || err.code === 'TICKET_USED' || err.code === 'DEVICE_MISMATCH') {
        setClaimState('blocked');
        setBlockReason(err.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const viewKey = receipt ? 'receipt' : claimState;
  const countdownRatio =
    ticketTotalSec > 0 ? Math.max(0, Math.min(1, secondsLeft / ticketTotalSec)) : 0;

  return (
    <div className="student-page">
      <motion.div
        className="student-card"
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={SPRING_SMOOTH}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingBottom: 16,
            marginBottom: 18,
            borderBottom: '1px solid var(--border)',
          }}
        >
          <BrandLogo size={28} animated />
          <button
            type="button"
            onClick={onGoHome}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--ink-muted)',
              fontSize: '0.78rem',
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            Instructor Portal
          </button>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {/* Receipt View */}
          {viewKey === 'receipt' ? (
            <motion.div
              ref={receiptRef}
              key="receipt"
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6 }}
              transition={SPRING_SMOOTH}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                <div
                  className="receipt-badge"
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: '50%',
                    background: 'var(--ok-soft)',
                    color: 'var(--ok)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <AnimatedCheckmark size={17} strokeWidth={2.6} />
                </div>
                <h2 style={{ fontSize: '1.1rem', fontWeight: 700 }}>
                  {receipt.alreadyCheckedIn ? 'Already Recorded' : 'Attendance Recorded'}
                </h2>
              </div>
              <p style={{ fontSize: '0.85rem', color: 'var(--ink-muted)' }}>{receipt.message}</p>

              <StaggerGroup className="receipt-table">
                <StaggerItem className="receipt-row">
                  <span style={{ color: 'var(--ink-muted)' }}>Course</span>
                  <span style={{ fontWeight: 600, textAlign: 'right' }}>
                    <span className="mono">{receipt.classInfo?.code}</span> — {receipt.classInfo?.name}
                  </span>
                </StaggerItem>
                {receipt.record?.studentName && (
                  <StaggerItem className="receipt-row">
                    <span style={{ color: 'var(--ink-muted)' }}>Student Name</span>
                    <span style={{ fontWeight: 600 }}>{receipt.record.studentName}</span>
                  </StaggerItem>
                )}
                <StaggerItem className="receipt-row">
                  <span style={{ color: 'var(--ink-muted)' }}>Student ID</span>
                  <span className="mono" style={{ fontWeight: 600 }}>
                    {receipt.record?.studentId}
                  </span>
                </StaggerItem>
                {receipt.record?.status && (
                  <StaggerItem className="receipt-row">
                    <span style={{ color: 'var(--ink-muted)' }}>Status</span>
                    <span className={receipt.record.status === 'late' ? 'badge-late' : 'badge-present'}>
                      {receipt.record.status === 'late' ? 'Late' : 'Present'}
                    </span>
                  </StaggerItem>
                )}
                {receipt.record?.checkedInAt && (
                  <StaggerItem className="receipt-row">
                    <span style={{ color: 'var(--ink-muted)' }}>Recorded At</span>
                    <span className="mono">{new Date(receipt.record.checkedInAt).toLocaleTimeString()}</span>
                  </StaggerItem>
                )}
              </StaggerGroup>

              <p style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                You may close this tab now.
              </p>
            </motion.div>
          ) : viewKey === 'verifying' ? (
            <motion.div
              key="verifying"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
              style={{
                padding: '30px 0',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 12,
                color: 'var(--ink-muted)',
                fontSize: '0.88rem',
              }}
            >
              <motion.div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  border: '2px solid var(--accent)',
                  background: 'var(--accent-soft)',
                }}
                animate={prefersReduced ? undefined : { scale: [0.92, 1.06, 0.92], opacity: [0.65, 1, 0.65] }}
                transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
                aria-hidden="true"
              />
              <span>Verifying QR code...</span>
            </motion.div>
          ) : viewKey === 'blocked' ? (
            <motion.div
              key="blocked"
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, x: -6 }}
              animate={prefersReduced ? { opacity: 1 } : { opacity: 1, x: [0, -5, 5, -3, 2, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.36, ease: EASE_OUT }}
            >
              <div className="alert alert-error" style={{ marginBottom: 14 }}>
                <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <div style={{ fontWeight: 600, marginBottom: 2 }}>Scan Required</div>
                  <div>{blockReason}</div>
                </div>
              </div>
              <p style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', lineHeight: 1.55 }}>
                Attendance codes rotate every few seconds and are locked to the scanning device. Point your phone camera directly at the live QR code displayed by your instructor.
              </p>
            </motion.div>
          ) : (
            <motion.div
              key="ready"
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
            >
              {sessionInfo && (
                <div style={{ marginBottom: 18 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span className="course-code-label mono">{sessionInfo.classCode}</span>
                    <span
                      className="mono"
                      style={{
                        fontSize: '0.76rem',
                        color: secondsLeft <= 15 ? 'var(--warn)' : 'var(--ink-muted)',
                        fontWeight: secondsLeft <= 15 ? 600 : 500,
                      }}
                    >
                      {secondsLeft}s remaining
                    </span>
                  </div>
                  <div
                    style={{
                      height: 3,
                      borderRadius: 999,
                      background: 'var(--surface-subtle)',
                      overflow: 'hidden',
                      marginBottom: 8,
                    }}
                    aria-hidden="true"
                  >
                    <motion.div
                      style={{
                        height: '100%',
                        width: '100%',
                        transformOrigin: 'left',
                        background: secondsLeft <= 15 ? 'var(--warn)' : 'var(--accent)',
                        borderRadius: 999,
                      }}
                      animate={{ scaleX: countdownRatio }}
                      transition={{ duration: 0.45, ease: 'linear' }}
                    />
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '1.05rem', marginTop: 4 }}>{sessionInfo.className}</div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', marginTop: 2 }}>
                    {sessionInfo.teacherName}
                    {sessionInfo.room ? ` · ${sessionInfo.room}` : ''}
                  </div>
                </div>
              )}

              <PresenceCollapse show={Boolean(error)}>
                <div className="alert alert-error" role="alert">
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
                  <span>{error}</span>
                </div>
              </PresenceCollapse>

            <form onSubmit={handleSubmit}>
              <div className="form-group">
                <label htmlFor="student-id-input" className="form-label">
                  Student ID *
                </label>
                <input
                  id="student-id-input"
                  className="input mono"
                  type="text"
                  inputMode="text"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  placeholder="Enter your Student ID"
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  required
                  autoComplete="username"
                />
              </div>

              <div className="form-group">
                <label htmlFor="student-name-input" className="form-label">
                  Full Name *
                </label>
                <input
                  id="student-name-input"
                  className="input"
                  type="text"
                  autoCapitalize="words"
                  enterKeyHint="done"
                  placeholder="Enter your full name"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  required
                  autoComplete="name"
                />
              </div>

              <label htmlFor="student-remember" className="auth-consent-row" style={{ marginBottom: 8 }}>
                <input
                  id="student-remember"
                  type="checkbox"
                  checked={rememberProfile}
                  onChange={(e) => setRememberProfile(e.target.checked)}
                />
                <span>Remember my Student ID and name on this device (skip on shared phones).</span>
              </label>

              <label htmlFor="student-consent" className="auth-consent-row">
                <input
                  id="student-consent"
                  type="checkbox"
                  checked={studentConsent}
                  onChange={(e) => setStudentConsent(e.target.checked)}
                  required
                />
                <span>
                  I consent to recording my Student ID, name, and check-in time for this class under the{' '}
                  <button
                    type="button"
                    className="text-link-btn"
                    style={{ fontSize: 'inherit', fontWeight: 600, verticalAlign: 'baseline' }}
                    onClick={() => setShowPrivacy(true)}
                  >
                    Privacy Policy
                  </button>
                  .
                </span>
              </label>

              <motion.button
                type="submit"
                className="btn btn-primary btn-full btn-lg"
                style={{ marginTop: 10 }}
                disabled={submitting || !studentConsent}
                whileTap={prefersReduced || submitting || !studentConsent ? undefined : { scale: 0.98 }}
                transition={SPRING_MICRO}
              >
                {submitting ? 'Recording attendance...' : 'Confirm my attendance'}
              </motion.button>

              {hasSavedProfile && (
                <div style={{ textAlign: 'center', marginTop: 12 }}>
                  <button
                    type="button"
                    className="text-link-btn"
                    style={{ fontSize: '0.78rem', fontWeight: 500, color: 'var(--ink-muted)' }}
                    onClick={() => {
                      clearStudentProfile();
                      setStudentId('');
                      setStudentName('');
                      setHasSavedProfile(false);
                    }}
                  >
                    Clear saved details on this phone
                  </button>
                </div>
              )}
            </form>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      <PrivacyPolicyModal open={showPrivacy} onClose={() => setShowPrivacy(false)} />
    </div>
  );
}
