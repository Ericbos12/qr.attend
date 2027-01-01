/**
 * Subscription billing view displaying active plan status, trial details, and Paystack checkout.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, LogOut, MonitorDown, RefreshCw } from 'lucide-react';
import { api } from '../api';
import { EASE_OUT, PresenceCollapse, SPRING_MICRO, StaggerGroup, StaggerItem } from '../motion';
import { useFeedback } from './UiFeedback';
import BrandLogo from './BrandLogo';
import InstallAppModal from './InstallAppModal';
import PrivacyPolicyModal from './PrivacyPolicyModal';
import TermsModal from './TermsModal';

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatGhs(amount) {
  const n = Number(amount) || 0;
  return `GH₵ ${n.toLocaleString('en-GH', {
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatChannel(channel) {
  const clean = String(channel || '').toLowerCase();
  if (clean === 'mobile_money') return 'Mobile Money';
  if (clean === 'card') return 'Card';
  if (clean === 'bank') return 'Bank';
  if (clean === 'ussd') return 'USSD';
  return clean ? clean.replace(/_/g, ' ') : '—';
}

function formatPlanName(code) {
  if (code === 'semester') return 'Semester Pass';
  if (code === 'monthly') return 'Monthly Pass';
  if (code === 'complimentary') return 'Complimentary';
  return code || 'Subscription';
}

const FREE_TRIAL_CARD = {
  code: 'trial',
  name: 'Free Trial',
  summary: 'Try AttendLoop in your classroom.',
  amountGhs: 0,
  periodLabel: '30 days',
  savingsGhs: 0,
  includesHeader: 'Includes',
  features: [
    'Full access to every feature for 30 days',
    'Unlimited courses and live attendance sessions',
    'Auto-rotating anti-screenshot QR codes',
    'Live projector view with automatic Present & Late tracking',
    'Attendance Reports & CSV / PDF exports',
    'Manual check-in and record editing',
  ],
};

export default function BillingView({
  teacher,
  locked = false,
  onboarding = false,
  onTeacherUpdated,
  onGoToOverview,
  onSelectPlanComplete,
  onLogout,
  pwa,
}) {
  const { toast } = useFeedback();
  const prefersReduced = useReducedMotion();
  const [statusData, setStatusData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [verifyingRef, setVerifyingRef] = useState(false);
  const [verifyingPaymentRef, setVerifyingPaymentRef] = useState('');
  const [checkingOutPlan, setCheckingOutPlan] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showTerms, setShowTerms] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const verifiedOnceRef = useRef(false);
  const mountedRef = useRef(false);

  // Tracks whether the component is currently mounted. Used instead of an
  // effect-cleanup flag so the Paystack verification result still lands
  // when React StrictMode runs effects twice in development.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadBilling = useCallback(async () => {
    try {
      const res = await api.getBillingStatus();
      setStatusData(res);
      setError('');
      return res;
    } catch (err) {
      setError(err.message || 'Could not load billing information.');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  // Verify Paystack redirect callback (?reference=... or ?trxref=...)
  useEffect(() => {
    if (verifiedOnceRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const reference = params.get('reference') || params.get('trxref') || '';
    if (!reference) return;

    verifiedOnceRef.current = true;
    window.history.replaceState({}, '', '/billing');

    setVerifyingRef(true);
    setError('');
    setSuccessMsg('');

    api
      .verifyBillingPayment(reference)
      .then(async (res) => {
        if (!mountedRef.current) return;
        if (res?.teacher && onTeacherUpdated) {
          onTeacherUpdated(res.teacher);
        }
        const msg = res?.message || 'Payment confirmed. Your subscription is active.';
        setSuccessMsg(msg);
        toast(msg, 'success');
        if (onboarding && onSelectPlanComplete) {
          onSelectPlanComplete({ showGuide: false });
          return;
        }
        await loadBilling();
      })
      .catch((err) => {
        if (!mountedRef.current) return;
        const msg = err.message || 'Could not verify payment yet.';
        setError(msg);
        toast(msg, 'error');
      })
      .finally(() => {
        if (mountedRef.current) setVerifyingRef(false);
      });
  }, [loadBilling, onTeacherUpdated, onSelectPlanComplete, onboarding, toast]);

  async function handleManualVerify(reference) {
    if (!reference || verifyingPaymentRef || verifyingRef) return;
    setVerifyingPaymentRef(reference);
    setError('');
    setSuccessMsg('');
    try {
      const res = await api.verifyBillingPayment(reference);
      if (!mountedRef.current) return;
      if (res?.teacher && onTeacherUpdated) {
        onTeacherUpdated(res.teacher);
      }
      const msg = res?.message || 'Payment confirmed. Your subscription is active.';
      setSuccessMsg(msg);
      toast(msg, 'success');
      if (onboarding && onSelectPlanComplete) {
        onSelectPlanComplete({ showGuide: false });
        return;
      }
      await loadBilling();
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err.message || 'Could not verify payment yet.';
      setError(msg);
      toast(msg, 'error');
      await loadBilling();
    } finally {
      if (mountedRef.current) setVerifyingPaymentRef('');
    }
  }

  async function handleCheckout(planCode) {
    setError('');
    setSuccessMsg('');
    setCheckingOutPlan(planCode);
    try {
      const res = await api.startBillingCheckout(planCode);
      if (res?.authorizationUrl) {
        let parsedUrl;
        try {
          parsedUrl = new URL(res.authorizationUrl);
        } catch {
          parsedUrl = null;
        }
        const host = parsedUrl?.hostname?.toLowerCase() || '';
        const isTrustedPaystack =
          parsedUrl?.protocol === 'https:' &&
          (host === 'paystack.com' || host.endsWith('.paystack.com'));
        if (!isTrustedPaystack) {
          throw new Error('Unexpected checkout URL received. Please try again.');
        }
        window.location.href = parsedUrl.toString();
        return;
      }
      throw new Error('Could not open secure checkout.');
    } catch (err) {
      setError(err.message || 'Could not start checkout.');
      toast(err.message || 'Could not start checkout.', 'error');
      setCheckingOutPlan('');
    }
  }

  function handleStartFreeTrial() {
    toast('30-day free trial started. Welcome to AttendLoop!', 'success');
    onSelectPlanComplete?.({ showGuide: false });
  }

  const billing = statusData?.billing || teacher?.billing || null;
  const plans = statusData?.plans || [];
  const payments = statusData?.payments || [];
  const checkoutAvailable = Boolean(statusData?.paystackConfigured);

  const isExpired = billing?.status === 'expired' || locked;
  const isTrialing = billing?.status === 'trialing';
  const isActive = billing?.status === 'active';
  const isOwner = billing?.status === 'owner';

  const displayPlans = plans.length > 0 ? [FREE_TRIAL_CARD, ...plans] : [];
  const monthlyPlan = plans.find((p) => p.code === 'monthly') || null;

  const statusText = loading
    ? '—'
    : isOwner
    ? 'Owner (Unlimited)'
    : isActive
    ? `${billing.planName} (${billing.daysRemaining}d left)`
    : isTrialing
    ? `Free Trial (${billing.daysRemaining}d left)`
    : 'Expired';

  const validUntilText = loading
    ? '—'
    : isOwner
    ? 'No expiry'
    : formatDate(billing?.accessEndsAt || billing?.trialEndsAt);

  const plansSection = (
    <section style={{ marginBottom: onboarding ? 0 : 26 }} aria-label="Subscription plans">
      {loading ? (
        <div className="panel" style={{ padding: 20 }}>
          <span className="skeleton" style={{ height: 52, width: '100%' }} />
        </div>
      ) : (
        <StaggerGroup className="billing-plans-grid">
          {displayPlans.map((plan) => {
            const isTrialCard = plan.code === 'trial';
            const isSemester = plan.code === 'semester';
            const busy = checkingOutPlan === plan.code;
            const isCurrentPlan =
              (!onboarding && isTrialCard && isTrialing) ||
              (!isTrialCard && isActive && billing?.planCode === plan.code);
            const shortPeriod =
              plan.code === 'semester'
                ? '5 months'
                : plan.periodLabel || '30 days';

            // Dynamic price anchoring metrics (always synced with backend plan prices)
            const hasSavings = !isTrialCard && Number(plan.savingsGhs) > 0;
            const anchorPriceGhs = isTrialCard
              ? monthlyPlan?.amountGhs || 0
              : hasSavings
              ? Math.round((plan.amountGhs + plan.savingsGhs) * 100) / 100
              : 0;
            const discountPct =
              hasSavings && anchorPriceGhs > 0
                ? Math.round((plan.savingsGhs / anchorPriceGhs) * 100)
                : 0;
            const monthsCount = Math.max(1, Math.round((plan.periodDays || 30) / 30));
            const effectiveMonthlyGhs =
              !isTrialCard && monthsCount > 1
                ? Math.round((plan.amountGhs / monthsCount) * 100) / 100
                : null;
            const freeMonthsApprox =
              hasSavings && monthlyPlan?.amountGhs > 0
                ? Math.round((plan.savingsGhs / monthlyPlan.amountGhs) * 10) / 10
                : 0;

            return (
              <StaggerItem
                key={plan.code}
                className={`billing-plan-card ${isSemester ? 'is-popular' : ''}`}
                hoverLift
              >
                {isSemester && (
                  <span className="billing-popular-pill">Most popular</span>
                )}

                <div className="billing-plan-card-head">
                  <h2 className="billing-plan-card-title">{plan.name}</h2>
                  <p className="billing-plan-card-summary">{plan.summary}</p>
                </div>

                <div className="billing-plan-card-price-block">
                  <div className="billing-plan-card-price-row">
                    <span className="billing-plan-card-price tnum">
                      {formatGhs(plan.amountGhs)}
                    </span>
                    <span className="billing-plan-card-period">/{shortPeriod}</span>
                    {anchorPriceGhs > plan.amountGhs && (
                      <span
                        className="billing-price-anchor tnum"
                        aria-label={`Regular price ${formatGhs(anchorPriceGhs)}`}
                      >
                        {formatGhs(anchorPriceGhs)}
                      </span>
                    )}
                    {discountPct > 0 && (
                      <span className="billing-save-badge tnum">Save {discountPct}%</span>
                    )}
                  </div>
                  <div className="billing-plan-card-subprice">
                    {isSemester && effectiveMonthlyGhs !== null ? (
                      <span>
                        <strong className="billing-plan-save-inline tnum">
                          Just {formatGhs(effectiveMonthlyGhs)}/mo
                        </strong>
                        {hasSavings && (
                          <>
                            {' · '}
                            {freeMonthsApprox === 1
                              ? `Save ${formatGhs(plan.savingsGhs)} (1 month free)`
                              : `Save ${formatGhs(plan.savingsGhs)}`}
                          </>
                        )}
                      </span>
                    ) : isTrialCard ? (
                      <span>Full Semester Pass access free for 30 days</span>
                    ) : (
                      <span className="tnum">
                        {formatGhs(plan.amountGhs)}/mo · Prepaid, no auto-renew
                      </span>
                    )}
                  </div>
                </div>

                <div className="billing-plan-card-cta-wrap">
                  {isOwner ? (
                    <button
                      type="button"
                      className="billing-cta-pill is-neutral"
                      disabled
                    >
                      Included with Owner
                    </button>
                  ) : isTrialCard ? (
                    onboarding ? (
                      <motion.button
                        type="button"
                        className="billing-cta-pill is-neutral"
                        disabled={Boolean(checkingOutPlan) || verifyingRef}
                        onClick={handleStartFreeTrial}
                        whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                        transition={SPRING_MICRO}
                      >
                        Start free trial
                      </motion.button>
                    ) : (
                      <button
                        type="button"
                        className="billing-cta-pill is-neutral"
                        disabled
                      >
                        {isTrialing
                          ? `Current plan (${billing.daysRemaining}d left)`
                          : isActive
                          ? 'Trial completed'
                          : 'Trial ended'}
                      </button>
                    )
                  ) : (
                    <motion.button
                      type="button"
                      className={`billing-cta-pill ${isSemester ? 'is-primary' : 'is-neutral'}`}
                      disabled={
                        !checkoutAvailable ||
                        Boolean(checkingOutPlan) ||
                        verifyingRef ||
                        Boolean(verifyingPaymentRef)
                      }
                      onClick={() => handleCheckout(plan.code)}
                      whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                      transition={SPRING_MICRO}
                    >
                      {busy
                        ? 'Opening checkout...'
                        : isCurrentPlan
                        ? `Extend ${plan.name}`
                        : `Get ${plan.name}`}
                    </motion.button>
                  )}

                  <div className="billing-plan-card-cta-note">
                    {isTrialCard ? (
                      'No payment needed'
                    ) : isCurrentPlan ? (
                      'Adds time to your current expiry'
                    ) : (
                      <span>&nbsp;</span>
                    )}
                  </div>
                </div>

                <div className="billing-plan-card-divider" />

                <div className="billing-plan-card-section-label">
                  {plan.includesHeader || 'Includes'}
                </div>

                <ul className="billing-plan-card-list">
                  {(plan.features || []).map((item, idx) => (
                    <li key={item} className={idx === 0 ? 'is-lead' : ''}>
                      <Check
                        size={14}
                        strokeWidth={2.4}
                        className="billing-plan-card-check"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </StaggerItem>
            );
          })}
        </StaggerGroup>
      )}

      <p className="billing-footnote">
        {!loading && !checkoutAvailable
          ? 'Online checkout is temporarily unavailable. Please try again later or contact support.'
          : 'Prices are in Ghana Cedis (GHS). MTN MoMo, Telecel Cash, AT Money, Visa, and Mastercard accepted. Passes do not auto-renew, and renewing early adds time to your current expiry date.'}{' '}
        By paying, you agree to our{' '}
        <button
          type="button"
          className="auth-inline-policy-link"
          onClick={() => setShowTerms(true)}
        >
          Terms &amp; Conditions
        </button>{' '}
        and{' '}
        <button
          type="button"
          className="auth-inline-policy-link"
          onClick={() => setShowPrivacy(true)}
        >
          Privacy Policy
        </button>
        .
      </p>
    </section>
  );

  if (onboarding) {
    const firstName = String(teacher?.name || '').trim().split(/\s+/)[0] || '';
    const handleDesktopInstall = async () => {
      if (!pwa) return;
      if (pwa.isInstalled) {
        setShowInstallModal(true);
        return;
      }
      if (pwa.canPromptNative) {
        const outcome = await pwa.promptInstall();
        if (outcome === 'accepted') {
          toast('AttendLoop added to your device!', 'success');
        } else if (outcome === 'manual') {
          setShowInstallModal(true);
        }
        return;
      }
      setShowInstallModal(true);
    };

    return (
      <div className="billing-onboarding-page">
        <header className="billing-onboarding-topbar">
          <BrandLogo size={30} />
          <div className="billing-onboarding-topbar-right">
            {teacher?.email && (
              <span className="billing-onboarding-email desktop-only">{teacher.email}</span>
            )}
            {pwa && !pwa.isInstalled && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleDesktopInstall}
                disabled={pwa.installing}
              >
                <MonitorDown size={14} aria-hidden="true" />
                <span>
                  {pwa.installing
                    ? 'Installing...'
                    : pwa.platform.isIOS || pwa.platform.isAndroid
                    ? 'Install App'
                    : 'Add to Desktop'}
                </span>
              </button>
            )}
            {onLogout && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onLogout}
              >
                <LogOut size={14} aria-hidden="true" />
                <span>Sign out</span>
              </button>
            )}
          </div>
        </header>

        <main className="billing-onboarding-main">
          <motion.div
            className="billing-onboarding-head"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: EASE_OUT }}
          >
            <h1 className="billing-onboarding-title">
              {firstName ? `Welcome, ${firstName}. Choose your plan` : 'Choose your plan'}
            </h1>
            <p className="billing-onboarding-sub">
              Start free for 30 days with no payment required, or pick a prepaid pass to get started.
            </p>
          </motion.div>

          <PresenceCollapse show={verifyingRef}>
            <div className="alert alert-info" role="status" style={{ marginBottom: 18 }}>
              <RefreshCw size={15} className="spin" aria-hidden="true" />
              <span>Confirming your payment...</span>
            </div>
          </PresenceCollapse>

          <PresenceCollapse show={Boolean(error)}>
            <div className="alert alert-error" role="alert" style={{ marginBottom: 18 }}>
              {error}
            </div>
          </PresenceCollapse>

          {plansSection}
        </main>

        <TermsModal open={showTerms} onClose={() => setShowTerms(false)} />
        <PrivacyPolicyModal open={showPrivacy} onClose={() => setShowPrivacy(false)} />
        {pwa && (
          <InstallAppModal
            open={showInstallModal}
            onClose={() => setShowInstallModal(false)}
            pwa={pwa}
          />
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Billing</h1>
        {onGoToOverview && billing?.hasAccess && successMsg && (
          <button type="button" className="btn btn-primary btn-sm" onClick={onGoToOverview}>
            Back to overview
          </button>
        )}
      </div>

      <PresenceCollapse show={isExpired}>
        <div className="alert alert-error" role="alert" style={{ marginBottom: 16 }}>
          Your access has ended. Choose a plan below to unlock your courses, sessions, and reports.
        </div>
      </PresenceCollapse>

      <PresenceCollapse show={verifyingRef}>
        <div className="alert alert-info" role="status" style={{ marginBottom: 16 }}>
          <RefreshCw size={15} className="spin" aria-hidden="true" />
          <span>Confirming your payment...</span>
        </div>
      </PresenceCollapse>

      <PresenceCollapse show={Boolean(successMsg)}>
        <div className="alert billing-notice-ok" role="status" style={{ marginBottom: 16 }}>
          {successMsg}
        </div>
      </PresenceCollapse>

      <PresenceCollapse show={Boolean(error)}>
        <div className="alert alert-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      </PresenceCollapse>

      {/* Account Billing Summary (2 columns — no payment gateway shown) */}
      <div className="summary-strip" style={{ gridTemplateColumns: 'repeat(2, 1fr)', marginBottom: 22 }}>
        <div className="summary-cell">
          <div className="summary-label">Account Status</div>
          <div className="summary-value" style={{ fontSize: '1.05rem' }}>
            {statusText}
          </div>
        </div>
        <div className="summary-cell">
          <div className="summary-label">{isExpired ? 'Expired On' : 'Valid Until'}</div>
          <div className="summary-value tnum" style={{ fontSize: '1.05rem' }}>
            {validUntilText}
          </div>
        </div>
      </div>

      {/* Pricing Plans Grid */}
      {plansSection}

      {/* Payment History Table */}
      <div className="section-header">
        <h2 className="section-heading">Payment history</h2>
        <span className="tnum" style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
          {payments.length} transaction{payments.length === 1 ? '' : 's'}
        </span>
      </div>
      <section className="panel">
        {loading ? (
          <div style={{ padding: 18 }}>
            <span className="skeleton" style={{ height: 34, width: '100%' }} />
          </div>
        ) : payments.length === 0 ? (
          <div style={{ padding: '18px 20px', color: 'var(--ink-muted)', fontSize: '0.86rem' }}>
            No payments yet.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Plan</th>
                  <th>Amount</th>
                  <th>Method</th>
                  <th>Status</th>
                  <th>Reference</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.reference}>
                    <td className="tnum">{formatDate(p.paidAt || p.createdAt)}</td>
                    <td>{formatPlanName(p.planCode)}</td>
                    <td className="tnum">{formatGhs(p.amountGhs)}</td>
                    <td>{formatChannel(p.channel)}</td>
                    <td>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span
                          className={
                            p.status === 'success'
                              ? 'badge-present'
                              : p.status === 'failed'
                              ? 'billing-badge-failed'
                              : 'badge-late'
                          }
                        >
                          {p.status === 'success'
                            ? 'Paid'
                            : p.status === 'failed'
                            ? 'Failed'
                            : 'Pending'}
                        </span>
                        {p.status === 'pending' && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '2px 8px', fontSize: '0.74rem', minHeight: 24 }}
                            disabled={Boolean(verifyingPaymentRef) || verifyingRef}
                            onClick={() => handleManualVerify(p.reference)}
                          >
                            <RefreshCw
                              size={12}
                              className={verifyingPaymentRef === p.reference ? 'spin' : ''}
                              aria-hidden="true"
                            />
                            <span>
                              {verifyingPaymentRef === p.reference ? 'Checking...' : 'Verify'}
                            </span>
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="mono" style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                      {p.reference}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <TermsModal open={showTerms} onClose={() => setShowTerms(false)} />
      <PrivacyPolicyModal open={showPrivacy} onClose={() => setShowPrivacy(false)} />
    </div>
  );
}