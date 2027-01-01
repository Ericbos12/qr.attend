/**
 * Shared application shell with responsive navigation, sidebar, and header chrome.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  LayoutGrid,
  BookOpen,
  Radio,
  BarChart3,
  ScanLine,
  LogOut,
  Menu,
  X,
  KeyRound,
  Eye,
  EyeOff,
  LifeBuoy,
  Trash2,
  ShieldCheck,
  FileText,
  Send,
  AlertTriangle,
  Activity,
  CreditCard,
  Lock,
  Mail,
  MonitorDown,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { api } from '../api';
import { evaluatePassword } from '../passwordPolicy';
import { EASE_OUT, MotionModal, PageTransition, PresenceCollapse, SPRING_MICRO, SPRING_SMOOTH, SPRING_SNAPPY } from '../motion';
import { useFeedback } from './UiFeedback';
import BrandLogo from './BrandLogo';
import InstallAppModal from './InstallAppModal';
import PrivacyPolicyModal from './PrivacyPolicyModal';
import TermsModal from './TermsModal';

const NAV_ITEMS = [
  { path: '/', label: 'Overview', icon: LayoutGrid, match: (p) => p === '/', workspace: true },
  { path: '/courses', label: 'Courses', icon: BookOpen, match: (p) => p === '/courses', workspace: true },
  {
    path: '/sessions',
    label: 'Live session',
    icon: Radio,
    match: (p) => p === '/sessions' || p.startsWith('/session/'),
    workspace: true,
  },
  { path: '/reports', label: 'Reports', icon: BarChart3, match: (p) => p === '/reports', workspace: true },
  { path: '/billing', label: 'Billing', icon: CreditCard, match: (p) => p === '/billing', workspace: false },
  { path: '/checkin', label: 'Student check-in', icon: ScanLine, match: (p) => p === '/checkin', workspace: false },
];

function getPageCrumbLabel(path) {
  if (path === '/courses') return 'Courses';
  if (path === '/sessions') return 'Live session';
  if (path === '/reports') return 'Reports';
  if (path === '/billing') return 'Billing';
  if (path === '/admin') return 'Active Users';
  if (path.startsWith('/session/')) return 'Live session';
  return 'Overview';
}

export default function AppShell({
  path,
  teacher,
  subscriptionLocked = false,
  onNavigate,
  onLogout,
  onTeacherUpdated,
  pwa,
  liveSessions = [],
  onOpenProjector,
  breadcrumb = null,
  children,
}) {
  const { toast } = useFeedback();
  const prefersReduced = useReducedMotion();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('attendloop_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [accountOpen, setAccountOpen] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [pwMode, setPwMode] = useState('change'); // 'change' | 'reset-request' | 'reset-verify' | 'reset-set'
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwResetCode, setPwResetCode] = useState('');
  const [pwResendCooldown, setPwResendCooldown] = useState(0);
  const [showPw, setShowPw] = useState({ current: false, next: false, confirm: false });
  const [pwInfo, setPwInfo] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  // Report a problem modal
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportForm, setReportForm] = useState({ category: 'Bug / Error', subject: '', message: '' });
  const [reportError, setReportError] = useState('');
  const [reportSending, setReportSending] = useState(false);

  // Delete account modal
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteUseEmailCode, setDeleteUseEmailCode] = useState(false);
  const [deleteOtpCode, setDeleteOtpCode] = useState('');
  const [deleteCodeSent, setDeleteCodeSent] = useState(false);
  const [sendingDeleteCode, setSendingDeleteCode] = useState(false);
  const [deleteInfo, setDeleteInfo] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Legal modals
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const accountMenuRef = useRef(null);

  useEffect(() => {
    setMobileOpen(false);
    setAccountOpen(false);
  }, [path]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setShowPasswordModal(false);
        setShowReportModal(false);
        setShowDeleteModal(false);
        setShowPrivacyModal(false);
        setShowTermsModal(false);
        setShowInstallModal(false);
        setAccountOpen(false);
        setMobileOpen(false);
      }
    };
    const onClickOutside = (e) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target)) {
        setAccountOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  useEffect(() => {
    if (pwResendCooldown <= 0) return;
    const timer = setInterval(() => {
      setPwResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [pwResendCooldown]);

  function openPasswordModal(initialMode = null) {
    const nextMode = initialMode || (teacher?.hasPassword === false ? 'reset-request' : 'change');
    setPwMode(nextMode);
    setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    setPwResetCode('');
    setShowPw({ current: false, next: false, confirm: false });
    setPwInfo('');
    setPwError('');
    setShowPasswordModal(true);
  }

  async function handleDesktopInstallClick() {
    setMobileOpen(false);
    setAccountOpen(false);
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
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setPwError('');
    setPwInfo('');
    const pwEval = evaluatePassword(pwForm.newPassword, teacher?.email || '');
    if (!pwEval.valid) {
      setPwError(
        pwEval.hint ||
          'New password must be at least 10 characters with uppercase, lowercase, a number, and a symbol.'
      );
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwError('New passwords do not match.');
      return;
    }
    setPwSaving(true);
    try {
      await api.changePassword(pwForm.currentPassword, pwForm.newPassword);
      toast('Password updated successfully', 'success');
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setShowPasswordModal(false);
    } catch (err) {
      setPwError(err.message);
    } finally {
      setPwSaving(false);
    }
  }

  async function handleSendInAppResetCode() {
    if (!teacher?.email || pwSaving) return;
    setPwError('');
    setPwInfo('');
    setPwSaving(true);
    try {
      const res = await api.forgotPassword(teacher.email);
      setPwResetCode('');
      setPwResendCooldown(30);
      setPwInfo(res?.message || `A 6-digit reset code has been sent to ${teacher.email}.`);
      setPwMode('reset-verify');
    } catch (err) {
      setPwError(err.message || 'Could not send reset code right now.');
    } finally {
      setPwSaving(false);
    }
  }

  async function handleVerifyInAppResetCode(e) {
    e.preventDefault();
    const cleanCode = pwResetCode.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setPwError('Please enter the 6-digit reset code sent to your email.');
      return;
    }
    setPwError('');
    setPwInfo('');
    setPwSaving(true);
    try {
      const res = await api.verifyResetCode(teacher.email, cleanCode);
      setPwResetCode(cleanCode);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPwInfo(res?.message || 'Code verified. Set your new password below.');
      setPwMode('reset-set');
    } catch (err) {
      setPwError(err.message || 'Invalid or expired reset code.');
    } finally {
      setPwSaving(false);
    }
  }

  async function handleConfirmInAppReset(e) {
    e.preventDefault();
    setPwError('');
    setPwInfo('');
    const pwEval = evaluatePassword(pwForm.newPassword, teacher?.email || '');
    if (!pwEval.valid) {
      setPwError(
        pwEval.hint ||
          'New password must be at least 10 characters with uppercase, lowercase, a number, and a symbol.'
      );
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwError('New passwords do not match.');
      return;
    }
    setPwSaving(true);
    try {
      const res = await api.resetPassword(teacher.email, pwResetCode, pwForm.newPassword);
      if (res?.teacher) {
        onTeacherUpdated?.(res.teacher);
      }
      toast('Password reset successfully', 'success');
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPwResetCode('');
      setShowPasswordModal(false);
    } catch (err) {
      setPwError(err.message || 'Could not reset password. Please request a new code.');
    } finally {
      setPwSaving(false);
    }
  }

  async function handleSubmitReport(e) {
    e.preventDefault();
    setReportError('');
    setReportSending(true);
    try {
      const res = await api.reportProblem(reportForm);
      toast(res.message || 'Thank you! Your report has been sent to our support team.', 'success');
      setReportForm({ category: 'Bug / Error', subject: '', message: '' });
      setShowReportModal(false);
    } catch (err) {
      setReportError(err.message);
    } finally {
      setReportSending(false);
    }
  }

  async function handleRequestDeleteCode() {
    setDeleteError('');
    setDeleteInfo('');
    setSendingDeleteCode(true);
    try {
      const res = await api.requestAccountDeleteCode();
      setDeleteCodeSent(true);
      setDeleteInfo(res?.message || `Confirmation code sent to ${teacher?.email}.`);
    } catch (err) {
      setDeleteError(err.message || 'Could not send confirmation code.');
    } finally {
      setSendingDeleteCode(false);
    }
  }

  async function handleDeleteAccount(e) {
    e.preventDefault();
    setDeleteError('');
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      setDeleteError('Please type DELETE to confirm.');
      return;
    }
    const mustUseCode = teacher?.hasPassword === false || deleteUseEmailCode;
    if (mustUseCode && deleteOtpCode.replace(/\D/g, '').length !== 6) {
      setDeleteError('Please enter the 6-digit confirmation code sent to your email.');
      return;
    }
    if (!mustUseCode && !deletePassword) {
      setDeleteError('Please enter your current password to confirm account deletion.');
      return;
    }
    setDeletingAccount(true);
    try {
      await api.deleteAccount({
        confirmation: deleteConfirmText,
        currentPassword: mustUseCode ? '' : deletePassword,
        verificationCode: mustUseCode ? deleteOtpCode.replace(/\D/g, '') : '',
      });
      toast('Your account has been permanently deleted.', 'info');
      setShowDeleteModal(false);
      onLogout();
    } catch (err) {
      setDeleteError(err.message);
    } finally {
      setDeletingAccount(false);
    }
  }

  const primaryLive = liveSessions[0] || null;
  const formattedDate = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const avatarInitial = (teacher?.name || 'A').trim().charAt(0).toUpperCase() || 'A';
  const currentLabel = getPageCrumbLabel(path);
  const billing = teacher?.billing || null;
  const pwStrength = evaluatePassword(pwForm.newPassword, teacher?.email || '');
  const pwStrengthBarColor =
    pwStrength.tone === 'strong'
      ? '#16a34a'
      : pwStrength.tone === 'good'
      ? '#22c55e'
      : pwStrength.tone === 'fair'
      ? '#d97706'
      : '#dc2626';

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('attendloop_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const renderSidebarContent = (scope) => {
    const isCollapsed = scope === 'desktop' && sidebarCollapsed;
    return (
    <div className="sidebar-inner">
      <div>
        <div className={`sidebar-brand-row ${isCollapsed ? 'is-collapsed' : ''}`}>
          <button
            type="button"
            className="sidebar-brand"
            onClick={() => onNavigate(subscriptionLocked ? '/billing' : '/')}
            title="AttendLoop Home"
          >
            <BrandLogo size={30} showText={!isCollapsed} animated={scope === 'desktop'} />
          </button>
          {scope === 'desktop' && (
            <button
              type="button"
              className="sidebar-collapse-btn"
              onClick={toggleSidebarCollapsed}
              title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!isCollapsed}
            >
              {isCollapsed ? <PanelLeftOpen size={16} strokeWidth={1.75} /> : <PanelLeftClose size={16} strokeWidth={1.75} />}
            </button>
          )}
        </div>

        <nav className="sidebar-nav" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isItemLocked = subscriptionLocked && item.workspace;
            const active = item.match(path);
            return (
              <motion.button
                key={item.path}
                type="button"
                className={`sidebar-link motion-sidebar-link ${active ? 'active' : ''} ${isItemLocked ? 'is-locked' : ''}`}
                onClick={() => onNavigate(isItemLocked ? '/billing' : item.path)}
                title={
                  isItemLocked
                    ? 'Subscribe to unlock dashboard'
                    : isCollapsed
                    ? item.label
                    : undefined
                }
                whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                transition={SPRING_MICRO}
              >
                {active && (
                  <motion.span
                    layoutId={`sidebar-active-pill-${scope}`}
                    className="sidebar-active-pill"
                    transition={SPRING_SNAPPY}
                    aria-hidden="true"
                  />
                )}
                <Icon size={16} strokeWidth={1.75} className="sidebar-link-content" />
                <span className="sidebar-link-content">{item.label}</span>
                {isItemLocked && (
                  <Lock size={13} className="sidebar-lock-icon sidebar-link-content" aria-label="Locked" />
                )}
                {!isItemLocked && item.path === '/sessions' && liveSessions.length > 0 && (
                  <span className="sidebar-live-dot sidebar-link-content" aria-label={`${liveSessions.length} active`} />
                )}
                {item.path === '/billing' && billing?.status === 'expired' && (
                  <span className="sidebar-billing-pill is-expired sidebar-link-content">Action</span>
                )}
                {item.path === '/billing' && billing?.status === 'trialing' && (
                  <span className="sidebar-billing-pill is-trial tnum sidebar-link-content">{billing.daysRemaining}d</span>
                )}
              </motion.button>
            );
          })}
          {teacher?.isOwner && (
            <motion.button
              type="button"
              className={`sidebar-link motion-sidebar-link sidebar-owner-link ${path === '/admin' ? 'active' : ''}`}
              onClick={() => onNavigate('/admin')}
              title={isCollapsed ? 'Active users' : undefined}
              whileTap={prefersReduced ? undefined : { scale: 0.985 }}
              transition={SPRING_MICRO}
            >
              {path === '/admin' && (
                <motion.span
                  layoutId={`sidebar-active-pill-${scope}`}
                  className="sidebar-active-pill"
                  transition={SPRING_SNAPPY}
                  aria-hidden="true"
                />
              )}
              <Activity size={16} strokeWidth={1.75} className="sidebar-link-content" />
              <span className="sidebar-link-content">Active users</span>
              <span className="sidebar-owner-tag sidebar-link-content">Owner</span>
            </motion.button>
          )}
        </nav>
      </div>

      <div className="sidebar-footer">
        {pwa && !pwa.isInstalled && (
          <motion.button
            type="button"
            className="sidebar-install-btn"
            whileTap={prefersReduced ? undefined : { scale: 0.98 }}
            transition={SPRING_MICRO}
            onClick={handleDesktopInstallClick}
            disabled={pwa.installing}
            title={
              isCollapsed
                ? pwa.platform.isIOS || pwa.platform.isAndroid
                  ? 'Install App'
                  : 'Add to Desktop'
                : undefined
            }
          >
            <MonitorDown size={15} strokeWidth={1.8} />
            <span>
              {pwa.installing
                ? 'Installing...'
                : pwa.platform.isIOS || pwa.platform.isAndroid
                ? 'Install App'
                : 'Add to Desktop'}
            </span>
          </motion.button>
        )}
        <motion.button
          type="button"
          className="sidebar-support-btn"
          whileTap={prefersReduced ? undefined : { scale: 0.98 }}
          transition={SPRING_MICRO}
          onClick={() => {
            setMobileOpen(false);
            setReportError('');
            setShowReportModal(true);
          }}
          title={isCollapsed ? 'Report a problem' : undefined}
        >
          <LifeBuoy size={15} strokeWidth={1.75} />
          <span>Report a problem</span>
        </motion.button>
        <div className="sidebar-account-row">
          <div className="sidebar-account-avatar">{avatarInitial}</div>
          <div className="sidebar-account-info">
            <div className="sidebar-account-name">{teacher?.name || 'Instructor'}</div>
            <div className="sidebar-account-email">{teacher?.email || ''}</div>
          </div>
        </div>
        <a
          href="https://ricloop.site"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            marginTop: 8,
            padding: '4px 6px',
            fontSize: '0.73rem',
            fontWeight: 600,
            color: 'var(--ink-muted)',
            textDecoration: 'none',
            opacity: 0.85,
          }}
          aria-label="A product by Ricloop"
        >
          <img
            src="/ricloop-logo.png"
            alt="Ricloop"
            width={16}
            height={16}
            style={{ display: 'block', objectFit: 'contain' }}
          />
          <span>by Ricloop</span>
        </a>
      </div>
    </div>
    );
  };

  return (
    <div className="workspace-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside className={`workspace-sidebar no-print ${sidebarCollapsed ? 'is-collapsed' : ''}`}>
        {renderSidebarContent('desktop')}
      </aside>

      {/* Mobile Drawer Sidebar */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            className="sidebar-mobile-backdrop no-print"
            onClick={() => setMobileOpen(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          >
            <motion.aside
              className="workspace-sidebar mobile-drawer-sidebar"
              onClick={(e) => e.stopPropagation()}
              initial={prefersReduced ? { opacity: 0 } : { x: '-100%' }}
              animate={prefersReduced ? { opacity: 1 } : { x: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { x: '-100%' }}
              transition={SPRING_SMOOTH}
            >
              <button
                type="button"
                className="sidebar-mobile-close"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
              >
                <X size={18} />
              </button>
              {renderSidebarContent('mobile')}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Right Main Workspace Column */}
      <div className="workspace-main">
        {/* Clean White Topbar */}
        <header className="workspace-topbar no-print">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-ghost icon-btn mobile-only"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={19} />
            </button>

            <button
              type="button"
              className="mobile-only"
              onClick={() => onNavigate('/')}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
              aria-label="AttendLoop Home"
            >
              <BrandLogo size={26} showText={false} />
            </button>

            <div className="topbar-crumbs">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={breadcrumb ? `${breadcrumb.parentLabel}-${breadcrumb.current}` : currentLabel}
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: EASE_OUT }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
                >
                  {breadcrumb ? (
                    <>
                      <button
                        type="button"
                        className="topbar-crumb-muted"
                        onClick={() => onNavigate(breadcrumb.parentPath || '/sessions')}
                      >
                        {breadcrumb.parentLabel}
                      </button>
                      <span className="topbar-crumb-slash">/</span>
                      <span className="topbar-crumb-current">{breadcrumb.current}</span>
                    </>
                  ) : (
                    <span className="topbar-crumb-current">{currentLabel}</span>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          <div className="topbar-right">
            {billing && billing.status === 'trialing' && (
              <button
                type="button"
                className={`topbar-billing-pill ${billing.daysRemaining <= 7 ? 'is-urgent' : ''}`}
                onClick={() => onNavigate('/billing')}
                title="View trial & subscription plans"
              >
                <CreditCard size={13} aria-hidden="true" />
                <span className="tnum">
                  Trial: {billing.daysRemaining}d left
                </span>
              </button>
            )}

            {billing && billing.status === 'expired' && (
              <button
                type="button"
                className="topbar-billing-pill is-expired"
                onClick={() => onNavigate('/billing')}
              >
                <Lock size={13} aria-hidden="true" />
                <span>Trial expired · Upgrade</span>
              </button>
            )}

            {primaryLive && (
              <button
                type="button"
                className="live-pill-btn"
                onClick={() => onOpenProjector(primaryLive.id)}
                title="Open live QR projector"
              >
                <span className="status-dot live" />
                <span className="mono">{primaryLive.classCode}</span>
                <span className="desktop-only">Live</span>
              </button>
            )}

            <span className="topbar-date tnum desktop-only">{formattedDate}</span>

            <div className="account-menu-wrap" ref={accountMenuRef}>
              <motion.button
                type="button"
                className="topbar-avatar-btn"
                onClick={() => setAccountOpen((v) => !v)}
                whileTap={prefersReduced ? undefined : { scale: 0.94 }}
                transition={SPRING_MICRO}
                title={teacher?.name || 'Account'}
                aria-label="Open account menu"
              >
                {avatarInitial}
              </motion.button>

              <AnimatePresence>
                {accountOpen && (
                  <motion.div
                    className="account-dropdown"
                    style={{ transformOrigin: 'top right' }}
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: -6 }}
                    animate={prefersReduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -4 }}
                    transition={SPRING_SNAPPY}
                  >
                  <div className="account-dropdown-header">
                    <div className="account-dropdown-name">{teacher?.name}</div>
                    <div className="account-dropdown-email">{teacher?.email}</div>
                  </div>
                  <div className="account-dropdown-divider" />
                  <button
                    type="button"
                    className="account-dropdown-item"
                    onClick={() => {
                      setAccountOpen(false);
                      openPasswordModal();
                    }}
                  >
                    <KeyRound size={15} />
                    <span>Change / reset password</span>
                  </button>
                  {pwa && !pwa.isInstalled && (
                    <button
                      type="button"
                      className="account-dropdown-item"
                      onClick={handleDesktopInstallClick}
                    >
                      <MonitorDown size={15} />
                      <span>
                        {pwa.platform.isIOS || pwa.platform.isAndroid
                          ? 'Add to Home Screen'
                          : 'Add to Desktop'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="account-dropdown-item"
                    onClick={() => {
                      setAccountOpen(false);
                      setReportError('');
                      setShowReportModal(true);
                    }}
                  >
                    <LifeBuoy size={15} />
                    <span>Report a problem</span>
                  </button>
                  <button
                    type="button"
                    className="account-dropdown-item"
                    onClick={() => {
                      setAccountOpen(false);
                      setShowPrivacyModal(true);
                    }}
                  >
                    <ShieldCheck size={15} strokeWidth={1.75} aria-hidden="true" />
                    <span>Privacy policy</span>
                  </button>
                  <button
                    type="button"
                    className="account-dropdown-item"
                    onClick={() => {
                      setAccountOpen(false);
                      setShowTermsModal(true);
                    }}
                  >
                    <FileText size={15} strokeWidth={1.75} aria-hidden="true" />
                    <span>Terms &amp; conditions</span>
                  </button>
                  <div className="account-dropdown-divider" />
                  <button
                    type="button"
                    className="account-dropdown-item danger"
                    onClick={() => {
                      setAccountOpen(false);
                      setDeleteConfirmText('');
                      setDeletePassword('');
                      setDeleteOtpCode('');
                      setDeleteCodeSent(false);
                      setDeleteUseEmailCode(teacher?.hasPassword === false);
                      setDeleteInfo('');
                      setDeleteError('');
                      setShowDeleteModal(true);
                    }}
                  >
                    <Trash2 size={15} />
                    <span>Delete account</span>
                  </button>
                  <button
                    type="button"
                    className="account-dropdown-item danger"
                    onClick={onLogout}
                  >
                    <LogOut size={15} />
                    <span>Sign out</span>
                  </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Main Content Canvas */}
        <main id="main-content" tabIndex={-1} className="app-content">
          <AnimatePresence mode="wait" initial={false}>
            <PageTransition key={path}>{children}</PageTransition>
          </AnimatePresence>
        </main>
      </div>

      {/* Change / Reset Password Modal */}
      <MotionModal open={showPasswordModal} onClose={() => setShowPasswordModal(false)}>
        <div className="modal-header">
          <h3 className="modal-title">
            {pwMode === 'change' ? 'Change Password' : 'Reset Password'}
          </h3>
          <button
            type="button"
            className="btn btn-ghost icon-btn"
            onClick={() => setShowPasswordModal(false)}
          >
            <X size={16} />
          </button>
        </div>

        <div className="alert alert-info" style={{ marginBottom: 16 }}>
          <div>
            <strong>{teacher?.name}</strong>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>{teacher?.email}</div>
          </div>
        </div>

        <PresenceCollapse show={Boolean(pwInfo)}>
          <div className="alert alert-info" role="status" aria-live="polite">{pwInfo}</div>
        </PresenceCollapse>
        <PresenceCollapse show={Boolean(pwError)}>
          <div className="alert alert-error" role="alert">{pwError}</div>
        </PresenceCollapse>

        {pwMode === 'change' ? (
          <form onSubmit={handleChangePassword} autoComplete="on">
            <input
              type="email"
              name="username"
              autoComplete="username"
              value={teacher?.email || ''}
              readOnly
              hidden
            />
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <label htmlFor="change-pw-current" className="form-label" style={{ marginBottom: 0 }}>
                  Current Password
                </label>
                <button
                  type="button"
                  className="text-link-btn"
                  style={{ fontSize: '0.76rem' }}
                  onClick={() => {
                    setPwError('');
                    setPwInfo('');
                    setPwMode('reset-request');
                  }}
                >
                  Forgot password? Reset via email
                </button>
              </div>
              <div className="password-field">
                <input
                  id="change-pw-current"
                  name="current-password"
                  type={showPw.current ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="input"
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                  required
                  autoFocus
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPw((s) => ({ ...s, current: !s.current }))}
                  aria-label={showPw.current ? 'Hide password' : 'Show password'}
                  title={showPw.current ? 'Hide password' : 'Show password'}
                >
                  {showPw.current ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="change-pw-new" className="form-label">New Password</label>
              <div className="password-field">
                <input
                  id="change-pw-new"
                  name="new-password"
                  type={showPw.next ? 'text' : 'password'}
                  autoComplete="new-password"
                  className="input"
                  placeholder="10+ characters, mixed case & symbol"
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                  required
                  minLength={10}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPw((s) => ({ ...s, next: !s.next }))}
                  aria-label={showPw.next ? 'Hide password' : 'Show password'}
                  title={showPw.next ? 'Hide password' : 'Show password'}
                >
                  {showPw.next ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {pwForm.newPassword.length > 0 && (
                <div className="auth-pw-feedback" style={{ marginTop: 8 }}>
                  <div className="auth-pw-bar-track" aria-hidden="true">
                    <div
                      className="auth-pw-bar-fill"
                      style={{
                        width: `${pwStrength.percent}%`,
                        backgroundColor: pwStrengthBarColor,
                      }}
                    />
                  </div>
                  {pwStrength.hint && (
                    <div className={`pw-meter-caption tone-${pwStrength.tone}`} role="status" aria-live="polite">
                      <span>{pwStrength.hint}</span>
                      <span className="tnum">{pwStrength.percent}%</span>
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="form-group">
              <label htmlFor="change-pw-confirm" className="form-label">Confirm New Password</label>
              <div className="password-field">
                <input
                  id="change-pw-confirm"
                  name="confirm-password"
                  type={showPw.confirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  className="input"
                  value={pwForm.confirmPassword}
                  onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                  required
                  minLength={10}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPw((s) => ({ ...s, confirm: !s.confirm }))}
                  aria-label={showPw.confirm ? 'Hide password' : 'Show password'}
                  title={showPw.confirm ? 'Hide password' : 'Show password'}
                >
                  {showPw.confirm ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {pwForm.confirmPassword.length > 0 && pwForm.confirmPassword !== pwForm.newPassword && (
                <div className="pw-meter-caption tone-weak" role="status" aria-live="polite" style={{ marginTop: 6 }}>
                  <span>New passwords do not match.</span>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowPasswordModal(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={pwSaving || !pwStrength.valid || pwForm.newPassword !== pwForm.confirmPassword}
              >
                <KeyRound size={14} /> {pwSaving ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        ) : pwMode === 'reset-request' ? (
          <div>
            <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)', lineHeight: 1.55, marginBottom: 18 }}>
              Forgot your current password? We&apos;ll send a 6-digit verification code to{' '}
              <strong style={{ color: 'var(--ink)' }}>{teacher?.email}</strong> so you can set a new password right here.
            </p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {teacher?.hasPassword !== false ? (
                <button
                  type="button"
                  className="text-link-btn"
                  style={{ fontSize: '0.8rem' }}
                  onClick={() => {
                    setPwError('');
                    setPwInfo('');
                    setPwMode('change');
                  }}
                >
                  Use current password instead
                </button>
              ) : (
                <span />
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowPasswordModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSendInAppResetCode}
                  disabled={pwSaving}
                >
                  <Mail size={14} /> {pwSaving ? 'Sending code...' : 'Send reset code'}
                </button>
              </div>
            </div>
          </div>
        ) : pwMode === 'reset-verify' ? (
          <form onSubmit={handleVerifyInAppResetCode}>
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label htmlFor="inapp-reset-code" className="form-label" style={{ marginBottom: 0 }}>
                  6-Digit Reset Code
                </label>
                <button
                  type="button"
                  className="text-link-btn"
                  style={{ fontSize: '0.76rem', opacity: pwResendCooldown > 0 ? 0.55 : 1 }}
                  onClick={handleSendInAppResetCode}
                  disabled={pwResendCooldown > 0 || pwSaving}
                >
                  {pwResendCooldown > 0 ? `Resend in ${pwResendCooldown}s` : 'Resend code'}
                </button>
              </div>
              <input
                id="inapp-reset-code"
                className="input mono"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="Enter 6-digit code"
                value={pwResetCode}
                onChange={(e) => setPwResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                autoFocus
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 18 }}>
              <button
                type="button"
                className="text-link-btn"
                style={{ fontSize: '0.8rem' }}
                onClick={() => {
                  setPwError('');
                  setPwInfo('');
                  setPwMode(teacher?.hasPassword !== false ? 'change' : 'reset-request');
                }}
              >
                Back
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowPasswordModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={pwSaving || pwResetCode.replace(/\D/g, '').length !== 6}
                >
                  {pwSaving ? 'Verifying...' : 'Verify Code'}
                </button>
              </div>
            </div>
          </form>
        ) : (
          <form onSubmit={handleConfirmInAppReset} autoComplete="on">
            <input
              type="email"
              name="username"
              autoComplete="username"
              value={teacher?.email || ''}
              readOnly
              hidden
            />
            <div className="form-group">
              <label htmlFor="inapp-reset-pw-new" className="form-label">New Password</label>
              <div className="password-field">
                <input
                  id="inapp-reset-pw-new"
                  name="new-password"
                  type={showPw.next ? 'text' : 'password'}
                  autoComplete="new-password"
                  className="input"
                  placeholder="10+ characters, mixed case & symbol"
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                  required
                  minLength={10}
                  autoFocus
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPw((s) => ({ ...s, next: !s.next }))}
                  aria-label={showPw.next ? 'Hide password' : 'Show password'}
                  title={showPw.next ? 'Hide password' : 'Show password'}
                >
                  {showPw.next ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {pwForm.newPassword.length > 0 && (
                <div className="auth-pw-feedback" style={{ marginTop: 8 }}>
                  <div className="auth-pw-bar-track" aria-hidden="true">
                    <div
                      className="auth-pw-bar-fill"
                      style={{
                        width: `${pwStrength.percent}%`,
                        backgroundColor: pwStrengthBarColor,
                      }}
                    />
                  </div>
                  {pwStrength.hint && (
                    <div className={`pw-meter-caption tone-${pwStrength.tone}`} role="status" aria-live="polite">
                      <span>{pwStrength.hint}</span>
                      <span className="tnum">{pwStrength.percent}%</span>
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="form-group">
              <label htmlFor="inapp-reset-pw-confirm" className="form-label">Confirm New Password</label>
              <div className="password-field">
                <input
                  id="inapp-reset-pw-confirm"
                  name="confirm-password"
                  type={showPw.confirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  className="input"
                  value={pwForm.confirmPassword}
                  onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                  required
                  minLength={10}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPw((s) => ({ ...s, confirm: !s.confirm }))}
                  aria-label={showPw.confirm ? 'Hide password' : 'Show password'}
                  title={showPw.confirm ? 'Hide password' : 'Show password'}
                >
                  {showPw.confirm ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {pwForm.confirmPassword.length > 0 && pwForm.confirmPassword !== pwForm.newPassword && (
                <div className="pw-meter-caption tone-weak" role="status" aria-live="polite" style={{ marginTop: 6 }}>
                  <span>New passwords do not match.</span>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowPasswordModal(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={pwSaving || !pwStrength.valid || pwForm.newPassword !== pwForm.confirmPassword}
              >
                <KeyRound size={14} /> {pwSaving ? 'Saving...' : 'Save New Password'}
              </button>
            </div>
          </form>
        )}
      </MotionModal>

      {/* Report a Problem Modal */}
      <MotionModal
        open={showReportModal}
        onClose={() => setShowReportModal(false)}
        style={{ maxWidth: 480 }}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <div className="confirm-icon">
              <LifeBuoy size={16} />
            </div>
            <h3 className="modal-title">Report a Problem</h3>
          </div>
          <button
            type="button"
            className="btn btn-ghost icon-btn"
            onClick={() => setShowReportModal(false)}
          >
            <X size={16} />
          </button>
        </div>

        <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', marginBottom: 16 }}>
          Tell us what went wrong or share feedback. Our support team will follow up at{' '}
          <strong style={{ color: 'var(--ink)' }}>{teacher?.email}</strong>.
        </p>

        <PresenceCollapse show={Boolean(reportError)}>
          <div className="alert alert-error">{reportError}</div>
        </PresenceCollapse>

            <form onSubmit={handleSubmitReport}>
              <div className="form-group">
                <label className="form-label">Category</label>
                <select
                  className="select"
                  value={reportForm.category}
                  onChange={(e) => setReportForm({ ...reportForm, category: e.target.value })}
                >
                  <option value="Bug / Error">Bug / Error</option>
                  <option value="QR Scanning Issue">QR Scanning Issue</option>
                  <option value="Account & Login">Account &amp; Login</option>
                  <option value="Reports & Export">Reports &amp; Export</option>
                  <option value="Feature Request">Feature Request</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Subject *</label>
                <input
                  className="input"
                  type="text"
                  placeholder="Short summary of the issue"
                  value={reportForm.subject}
                  onChange={(e) => setReportForm({ ...reportForm, subject: e.target.value })}
                  required
                  minLength={3}
                  maxLength={160}
                  autoFocus
                />
              </div>

              <div className="form-group">
                <label className="form-label">Description *</label>
                <textarea
                  className="input textarea"
                  rows={4}
                  placeholder="Describe what happened and how we can reproduce it..."
                  value={reportForm.message}
                  onChange={(e) => setReportForm({ ...reportForm, message: e.target.value })}
                  required
                  minLength={10}
                  maxLength={4000}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowReportModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={reportSending}>
                  <Send size={14} /> {reportSending ? 'Sending...' : 'Send Report'}
                </button>
              </div>
            </form>
      </MotionModal>

      {/* Delete Account Modal */}
      <MotionModal
        open={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        style={{ maxWidth: 460 }}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <div className="confirm-icon danger">
              <AlertTriangle size={16} />
            </div>
            <h3 className="modal-title">Delete Account</h3>
          </div>
          <button
            type="button"
            className="btn btn-ghost icon-btn"
            onClick={() => setShowDeleteModal(false)}
          >
            <X size={16} />
          </button>
        </div>

        <div className="alert alert-error" style={{ marginBottom: 16 }}>
          <div>
            <strong>This action cannot be undone.</strong> Deleting your account (
            <strong>{teacher?.email}</strong>) will permanently remove all your saved courses,
            sessions, and student attendance records.
          </div>
        </div>

        <PresenceCollapse show={Boolean(deleteInfo)}>
          <div className="alert alert-info">{deleteInfo}</div>
        </PresenceCollapse>
        <PresenceCollapse show={Boolean(deleteError)}>
          <div className="alert alert-error">{deleteError}</div>
        </PresenceCollapse>

            <form onSubmit={handleDeleteAccount}>
              {teacher?.hasPassword !== false && !deleteUseEmailCode ? (
                <div className="form-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <label htmlFor="delete-account-password" className="form-label" style={{ marginBottom: 0 }}>
                      Current Password *
                    </label>
                    <button
                      type="button"
                      className="text-link-btn"
                      style={{ fontSize: '0.76rem' }}
                      onClick={() => {
                        setDeleteUseEmailCode(true);
                        setDeletePassword('');
                        setDeleteError('');
                      }}
                    >
                      Verify via email code instead
                    </button>
                  </div>
                  <input
                    id="delete-account-password"
                    className="input"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Enter your current password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
              ) : (
                <div className="form-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <label htmlFor="delete-account-otp" className="form-label" style={{ marginBottom: 0 }}>
                      Email Confirmation Code *
                    </label>
                    {teacher?.hasPassword !== false && (
                      <button
                        type="button"
                        className="text-link-btn"
                        style={{ fontSize: '0.76rem' }}
                        onClick={() => {
                          setDeleteUseEmailCode(false);
                          setDeleteOtpCode('');
                          setDeleteError('');
                        }}
                      >
                        Use password instead
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      id="delete-account-otp"
                      className="input mono"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      placeholder="6-digit code"
                      value={deleteOtpCode}
                      onChange={(e) => setDeleteOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      required
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ flexShrink: 0 }}
                      onClick={handleRequestDeleteCode}
                      disabled={sendingDeleteCode}
                    >
                      <Mail size={13} aria-hidden="true" />
                      <span>{sendingDeleteCode ? 'Sending...' : deleteCodeSent ? 'Resend' : 'Send code'}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="form-group">
                <label className="form-label">
                  Type <span className="mono">DELETE</span> to confirm
                </label>
                <input
                  className="input mono"
                  type="text"
                  placeholder="DELETE"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowDeleteModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-danger-solid"
                  disabled={
                    deletingAccount ||
                    deleteConfirmText.trim().toUpperCase() !== 'DELETE' ||
                    (teacher?.hasPassword !== false && !deleteUseEmailCode
                      ? !deletePassword
                      : deleteOtpCode.replace(/\D/g, '').length !== 6)
                  }
                >
                  <Trash2 size={14} /> {deletingAccount ? 'Deleting...' : 'Permanently Delete'}
                </button>
              </div>
            </form>
      </MotionModal>

      <PrivacyPolicyModal open={showPrivacyModal} onClose={() => setShowPrivacyModal(false)} />
      <TermsModal open={showTermsModal} onClose={() => setShowTermsModal(false)} />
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
