import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { Analytics } from '@vercel/analytics/react';
import { EASE_OUT } from './motion';
import BrandLogo from './components/BrandLogo';
import {
  api,
  clearLegacyAuthToken,
  isPlanSelectionPending,
  setPlanSelectionPending,
} from './api';
import { FeedbackProvider } from './components/UiFeedback';
import AppShell from './components/AppShell';
import LoginView from './components/LoginView';
import Dashboard from './components/Dashboard';
import ReportsView from './components/ReportsView';
import ProjectorView from './components/ProjectorView';
import SessionDetail from './components/SessionDetail';
import StudentCheckIn from './components/StudentCheckIn';
import OwnerDashboard from './components/OwnerDashboard';
import BillingView from './components/BillingView';
import WelcomeOnboardingModal from './components/WelcomeOnboardingModal';
import { PrivacyPolicyPage } from './components/PrivacyPolicyModal';
import { TermsPage } from './components/TermsModal';

function getCurrentPath() {
  return window.location.pathname;
}

function AppContent() {
  const [path, setPath] = useState(getCurrentPath());
  const [teacher, setTeacher] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authError, setAuthError] = useState('');
  const [authAction, setAuthAction] = useState('');
  const [authPrefillEmail, setAuthPrefillEmail] = useState('');
  const [showWelcomeGuide, setShowWelcomeGuide] = useState(false);
  const [needsPlanSelection, setNeedsPlanSelection] = useState(false);

  const [classes, setClasses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [detailCrumb, setDetailCrumb] = useState(null);

  useEffect(() => {
    document.documentElement.dataset.theme = 'light';
    try {
      localStorage.removeItem('attendqr_theme');
    } catch {}
  }, []);

  const navigate = useCallback((nextPath) => {
    if (nextPath !== window.location.pathname + window.location.search) {
      window.history.pushState({}, '', nextPath);
    }
    setPath(window.location.pathname);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useEffect(() => {
    const onPop = () => setPath(getCurrentPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const authCheckedRef = useRef(false);

  useEffect(() => {
    clearLegacyAuthToken();
    const isPublicStudentRoute = path === '/checkin' || path === '/scan';
    if (isPublicStudentRoute) {
      setCheckingAuth(false);
      return;
    }
    if (authCheckedRef.current) return;
    authCheckedRef.current = true;
    setCheckingAuth(true);

    let isNewGoogleUser = false;
    const searchParams = new URLSearchParams(window.location.search);
    if (searchParams.get('oauth_new') === '1') {
      isNewGoogleUser = true;
      searchParams.delete('oauth_new');
      const nextSearch = searchParams.toString();
      window.history.replaceState(
        null,
        '',
        window.location.pathname + (nextSearch ? `?${nextSearch}` : '') + window.location.hash
      );
    }

    if (window.location.hash && window.location.hash.length > 1) {
      const hashParams = new URLSearchParams(window.location.hash.slice(1));
      const googleErr = hashParams.get('auth_error');
      const googleAction = hashParams.get('auth_action') || '';
      const googleEmail = hashParams.get('auth_email') || '';
      if (googleErr || googleAction || hashParams.has('google_auth')) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
      if (googleErr) {
        setAuthError(googleErr);
      }
      if (googleAction) {
        setAuthAction(googleAction);
      }
      if (googleEmail) {
        setAuthPrefillEmail(googleEmail);
      }
    }

    api
      .me()
      .then((res) => {
        setAuthError('');
        const t = res.teacher;
        setTeacher(t);
        if (t && !t.isOwner) {
          if (isNewGoogleUser && t.billing?.status !== 'active') {
            setPlanSelectionPending(t.id, true);
            setNeedsPlanSelection(true);
            navigate('/billing');
          } else if (t.billing?.status === 'active') {
            setPlanSelectionPending(t.id, false);
            setNeedsPlanSelection(false);
          } else if (isPlanSelectionPending(t.id)) {
            setNeedsPlanSelection(true);
          }
        }
      })
      .catch(() => {
        setTeacher(null);
      })
      .finally(() => setCheckingAuth(false));
  }, [path, navigate]);

  const isSubscriptionLocked = Boolean(
    teacher && !teacher.isOwner && teacher.billing && !teacher.billing.hasAccess
  );

  const refreshWorkspace = useCallback(async () => {
    if (!teacher) return;
    if (!teacher.isOwner && teacher.billing && !teacher.billing.hasAccess) {
      setClasses([]);
      setSessions([]);
      return;
    }
    setLoadingWorkspace(true);
    try {
      const [clsRes, sessRes] = await Promise.all([api.getClasses(), api.getSessions()]);
      setClasses(clsRes.classes);
      setSessions(sessRes.sessions);
    } catch (err) {
      if (err?.status === 402 || err?.code === 'SUBSCRIPTION_REQUIRED') {
        api
          .me()
          .then((res) => {
            if (res?.teacher) setTeacher(res.teacher);
          })
          .catch(() => {});
      }
    } finally {
      setLoadingWorkspace(false);
    }
  }, [teacher]);

  useEffect(() => {
    if (teacher) {
      refreshWorkspace();
    }
  }, [teacher, refreshWorkspace]);

  // Lightweight presence heartbeat so active users stay accurate while tab is open
  useEffect(() => {
    if (!teacher) return;
    const ping = () => {
      if (document.visibilityState === 'visible') {
        api.heartbeat().catch(() => {});
      }
    };
    ping();
    const timer = setInterval(ping, 60 * 1000);
    const onVis = () => {
      if (document.visibilityState === 'visible') ping();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [teacher]);

  // Silently bounce non-owners away from /admin
  useEffect(() => {
    if (teacher && path === '/admin' && !teacher.isOwner) {
      navigate('/');
    }
  }, [teacher, path, navigate]);

  // Lock entire instructor dashboard to /billing once 1-month trial expires
  useEffect(() => {
    if (
      isSubscriptionLocked &&
      path !== '/billing' &&
      path !== '/privacy' &&
      path !== '/privacy-policy' &&
      path !== '/terms' &&
      path !== '/terms-and-conditions' &&
      path !== '/checkin' &&
      path !== '/scan'
    ) {
      navigate('/billing');
    }
  }, [isSubscriptionLocked, path, navigate]);

  useEffect(() => {
    if (!path.startsWith('/session/')) {
      setDetailCrumb(null);
    }
  }, [path]);

  const handleLogout = useCallback(() => {
    api.logout().catch(() => {});
    clearLegacyAuthToken();
    setTeacher(null);
    setClasses([]);
    setSessions([]);
    setNeedsPlanSelection(false);
    navigate('/');
  }, [navigate]);

  // Public legal pages (required for Google OAuth Branding & Paystack compliance)
  if (path === '/privacy' || path === '/privacy-policy') {
    return <PrivacyPolicyPage onGoHome={() => navigate('/')} />;
  }
  if (path === '/terms' || path === '/terms-and-conditions') {
    return <TermsPage onGoHome={() => navigate('/')} />;
  }

  // Public student QR check-in route (QR code scan required)
  if (path === '/checkin' || path === '/scan') {
    return <StudentCheckIn onGoHome={() => navigate('/')} />;
  }

  if (checkingAuth) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: 'var(--bg)',
          color: 'var(--ink-muted)',
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.25, ease: EASE_OUT }}
          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}
        >
          <BrandLogo size={36} animated />
          <motion.span
            style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', fontWeight: 500 }}
            animate={{ opacity: [0.55, 1, 0.55] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
          >
            Loading AttendLoop...
          </motion.span>
        </motion.div>
      </div>
    );
  }

  if (!teacher) {
    return (
      <LoginView
        initialError={authError}
        initialAction={authAction}
        initialEmail={authPrefillEmail}
        onAuthenticated={(t, opts = {}) => {
          setAuthError('');
          setAuthAction('');
          setAuthPrefillEmail('');
          setTeacher(t);
          if (opts.isNewAccount && !t?.isOwner) {
            setPlanSelectionPending(t.id, true);
            setNeedsPlanSelection(true);
            navigate('/billing');
            return;
          }
          if (t && !t.isOwner && t.billing?.status !== 'active' && isPlanSelectionPending(t.id)) {
            setNeedsPlanSelection(true);
            navigate('/billing');
            return;
          }
          setNeedsPlanSelection(false);
          navigate('/');
        }}
      />
    );
  }

  // First-time onboarding: let new instructors see plans and select one before entering the workspace
  if (needsPlanSelection && !isSubscriptionLocked && !teacher.isOwner) {
    return (
      <BillingView
        onboarding
        teacher={teacher}
        onTeacherUpdated={(updatedTeacher) => {
          setTeacher(updatedTeacher);
        }}
        onSelectPlanComplete={({ showGuide = false } = {}) => {
          setPlanSelectionPending(teacher.id, false);
          setNeedsPlanSelection(false);
          if (showGuide) {
            setShowWelcomeGuide(true);
          }
          navigate('/');
        }}
        onLogout={handleLogout}
      />
    );
  }

  // Full-bleed Projector route: /session/:id/present (blocked when subscription is locked)
  const presentMatch = path.match(/^\/session\/([^/]+)\/present$/);
  if (presentMatch && !isSubscriptionLocked) {
    const sessionId = presentMatch[1];
    return (
      <ProjectorView
        sessionId={sessionId}
        teacher={teacher}
        onBack={() => {
          refreshWorkspace();
          navigate('/');
        }}
        onOpenDetail={(id) => {
          refreshWorkspace();
          navigate(`/session/${id}`);
        }}
      />
    );
  }

  const liveSessions = isSubscriptionLocked
    ? []
    : sessions.filter((s) => s.status === 'active' || s.status === 'paused');
  const detailMatch = !isSubscriptionLocked ? path.match(/^\/session\/([^/]+)$/) : null;

  let pageContent = null;
  if (isSubscriptionLocked || path === '/billing') {
    pageContent = (
      <BillingView
        teacher={teacher}
        locked={isSubscriptionLocked}
        onTeacherUpdated={(updatedTeacher) => {
          setTeacher(updatedTeacher);
        }}
        onGoToOverview={() => navigate('/')}
      />
    );
  } else if (detailMatch) {
    const sessionId = detailMatch[1];
    pageContent = (
      <SessionDetail
        sessionId={sessionId}
        teacher={teacher}
        onBack={() => navigate('/sessions')}
        onOpenProjector={(id) => navigate(`/session/${id}/present`)}
        onSessionLoaded={(sess) =>
          setDetailCrumb({
            parentLabel: 'Attendance Register',
            parentPath: '/sessions',
            current: sess.title,
          })
        }
      />
    );
  } else if (path === '/admin' && teacher?.isOwner) {
    pageContent = <OwnerDashboard teacher={teacher} />;
  } else if (path === '/reports') {
    pageContent = <ReportsView classes={classes} teacher={teacher} onNavigate={navigate} />;
  } else {
    const viewMode =
      path === '/sessions' ? 'sessions' : path === '/courses' ? 'courses' : 'overview';
    pageContent = (
      <Dashboard
        viewMode={viewMode}
        teacher={teacher}
        classes={classes}
        sessions={sessions}
        loading={loadingWorkspace}
        onRefresh={refreshWorkspace}
        onNavigate={navigate}
        onOpenProjector={(id) => navigate(`/session/${id}/present`)}
        onOpenSessionDetail={(id) => navigate(`/session/${id}`)}
      />
    );
  }

  return (
    <AppShell
      path={isSubscriptionLocked ? '/billing' : path}
      teacher={teacher}
      subscriptionLocked={isSubscriptionLocked}
      onNavigate={navigate}
      onLogout={handleLogout}
      liveSessions={liveSessions}
      onOpenProjector={(id) => navigate(`/session/${id}/present`)}
      breadcrumb={detailMatch ? detailCrumb : null}
    >
      {pageContent}
      <WelcomeOnboardingModal
        open={showWelcomeGuide && !isSubscriptionLocked}
        teacherName={teacher?.name}
        onClose={() => setShowWelcomeGuide(false)}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user" transition={{ ease: EASE_OUT, duration: 0.24 }}>
      <FeedbackProvider>
        <AppContent />
        <Analytics
          beforeSend={(event) => {
            try {
              const u = new URL(event.url);
              u.search = '';
              u.hash = '';
              return { ...event, url: u.toString() };
            } catch {
              return event;
            }
          }}
        />
      </FeedbackProvider>
    </MotionConfig>
  );
}
