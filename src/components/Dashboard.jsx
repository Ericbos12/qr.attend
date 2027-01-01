/**
 * Instructor dashboard for creating sessions, managing courses, and monitoring live check-ins.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import QRCode from 'qrcode';
import {
  QrCode,
  Plus,
  Play,
  Download,
  FileDown,
  Trash2,
  Eye,
  X,
  Pencil,
  Crosshair,
  Search,
  ArrowRight,
  Loader2,
  Lock,
  ExternalLink,
} from 'lucide-react';
import { api } from '../api';
import {
  buildGoogleMapsUrl,
  getBestGeoPosition,
  isShortMapsUrl,
  parseLatLngText,
} from '../geo';
import { exportSessionPdf } from '../pdfExport';
import {
  AnimatedNumber,
  MotionModal,
  PresenceCollapse,
  SPRING_SNAPPY,
  StaggerGroup,
  StaggerItem,
} from '../motion';
import { useFeedback } from './UiFeedback';
import { useGsapContext } from '../gsap';

export default function Dashboard({
  viewMode = 'overview', // 'overview' | 'courses' | 'sessions'
  teacher = null,
  classes = [],
  sessions = [],
  loading = false,
  onRefresh,
  onNavigate,
  onOpenProjector,
  onOpenSessionDetail,
}) {
  const { toast, confirm } = useFeedback();
  const hasSemesterAccess =
    !teacher?.billing || teacher.billing.hasSemesterFeatures !== false;
  const [error, setError] = useState('');

  // Overview stage selection + live QR product preview
  const overviewHeroRef = useRef(null);
  const stageQrRef = useRef(null);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [stageQrUrl, setStageQrUrl] = useState('');
  const [stageQrMeta, setStageQrMeta] = useState(null);
  const [stageRemainingSec, setStageRemainingSec] = useState(8);
  const [stageProgressPct, setStageProgressPct] = useState(100);

  // Filters
  const [sessionSearch, setSessionSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [exportingPdfId, setExportingPdfId] = useState('');

  // Create / Edit course modal
  const [showCourseModal, setShowCourseModal] = useState(false);
  const [editingClassId, setEditingClassId] = useState(null);
  const [courseForm, setCourseForm] = useState({ code: '', name: '', room: '' });
  const [savingCourse, setSavingCourse] = useState(false);

  // Start session modal
  const [startTargetClass, setStartTargetClass] = useState(null);
  const [startingSession, setStartingSession] = useState(false);
  const [sessionConfig, setSessionConfig] = useState({
    title: '',
    room: '',
    rotateIntervalSec: 8,
    lateAfterMinutes: '',
    preventDuplicateDevice: true,
    useGeoLock: false,
    geoRadiusMeters: 150,
    geoCoords: null,
  });
  const [geoStatus, setGeoStatus] = useState('');
  const [geoWarning, setGeoWarning] = useState('');
  const [geoLoading, setGeoLoading] = useState(false);
  const [coarseGeoCandidate, setCoarseGeoCandidate] = useState(null);
  const [showManualCoords, setShowManualCoords] = useState(false);
  const [manualCoordsInput, setManualCoordsInput] = useState('');

  const liveSessions = useMemo(
    () => sessions.filter((s) => s.status === 'active' || s.status === 'paused'),
    [sessions]
  );
  const primaryLive = liveSessions[0] || null;
  const activeCount = useMemo(
    () => sessions.filter((s) => s.status === 'active').length,
    [sessions]
  );
  const totalCheckIns = useMemo(
    () => sessions.reduce((acc, s) => acc + (s.attendeeCount || 0), 0),
    [sessions]
  );
  const avgPerSession = sessions.length > 0 ? Math.round(totalCheckIns / sessions.length) : 0;

  const selectedCourse = useMemo(() => {
    if (classes.length === 0) return null;
    return classes.find((c) => c.id === selectedClassId) || classes[0];
  }, [classes, selectedClassId]);

  useEffect(() => {
    if (classes.length > 0 && !classes.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setShowCourseModal(false);
        setStartTargetClass(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Passive rAF Shrinking Hero scroll driver for Overview stage
  useEffect(() => {
    if (viewMode !== 'overview') return;
    let rafId = 0;
    const update = () => {
      rafId = 0;
      const el = overviewHeroRef.current;
      if (!el) return;
      const progress = Math.max(0, Math.min(1, window.scrollY / 280));
      el.style.setProperty('--hero-shrink', progress.toFixed(4));
    };
    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [viewMode, loading, primaryLive?.id, selectedCourse?.id]);

  // GSAP subtle snap animation when the overview stage QR refreshes
  useGsapContext(
    stageQrRef,
    (gsap) => {
      if (!stageQrUrl) return;
      gsap.fromTo(
        'img',
        { scale: 0.95, opacity: 0.78 },
        { scale: 1, opacity: 1, duration: 0.32, ease: 'power2.out', clearProps: 'transform,opacity' }
      );
    },
    [stageQrUrl]
  );

  // Show actual live rotating QR code on Overview when a session is active,
  // or a crisp preview QR for the selected course when ready to launch
  useEffect(() => {
    if (viewMode !== 'overview') return;
    let cancelled = false;

    if (primaryLive) {
      if (primaryLive.status === 'paused') {
        setStageProgressPct(0);
        setStageRemainingSec(0);
        return () => {
          cancelled = true;
        };
      }
      let pollTimer = null;
      let tickTimer = null;
      let serverOffset = 0;
      let latestQr = null;

      async function fetchLiveQr() {
        try {
          const data = await api.getSessionQr(primaryLive.id);
          if (cancelled || !data?.qr) return;
          latestQr = data.qr;
          setStageQrMeta(data.qr);
          if (data.qr.serverTime) {
            serverOffset = data.qr.serverTime - Date.now();
          }
          const isLocal =
            window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
          const origin = isLocal && data.lanOrigin ? data.lanOrigin : window.location.origin;
          const scanUrl = `${origin}/checkin?s=${encodeURIComponent(primaryLive.id)}&t=${encodeURIComponent(data.qr.token)}`;
          const img = await QRCode.toDataURL(scanUrl, {
            width: 240,
            margin: 1,
            errorCorrectionLevel: 'M',
            color: { dark: '#0b1220', light: '#ffffff' },
          });
          if (!cancelled) setStageQrUrl(img);
        } catch {}
      }

      fetchLiveQr();
      tickTimer = setInterval(() => {
        if (!latestQr) return;
        const now = Date.now() + serverOffset;
        const remMs = Math.max(0, latestQr.expiresAt - now);
        const totalMs = (latestQr.intervalSec || 8) * 1000;
        setStageRemainingSec(Math.ceil(remMs / 1000));
        setStageProgressPct(Math.max(0, Math.min(100, (remMs / totalMs) * 100)));
        if (remMs <= 250 && !pollTimer) {
          pollTimer = setTimeout(() => {
            pollTimer = null;
            fetchLiveQr();
          }, 300);
        }
      }, 200);

      return () => {
        cancelled = true;
        if (tickTimer) clearInterval(tickTimer);
        if (pollTimer) clearTimeout(pollTimer);
      };
    }

    setStageQrMeta(null);
    if (selectedCourse) {
      const previewPayload = `${window.location.origin}/checkin?course=${encodeURIComponent(selectedCourse.code)}`;
      QRCode.toDataURL(previewPayload, {
        width: 240,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#0b1220', light: '#ffffff' },
      })
        .then((img) => {
          if (!cancelled) setStageQrUrl(img);
        })
        .catch(() => {});
    } else {
      setStageQrUrl('');
    }

    return () => {
      cancelled = true;
    };
  }, [viewMode, primaryLive?.id, primaryLive?.status, selectedCourse?.id, selectedCourse?.code]);

  function openNewCourseModal() {
    setEditingClassId(null);
    setCourseForm({ code: '', name: '', room: '' });
    setShowCourseModal(true);
  }

  function openEditCourseModal(cls) {
    setEditingClassId(cls.id);
    setCourseForm({ code: cls.code, name: cls.name, room: cls.room || '' });
    setShowCourseModal(true);
  }

  async function handleSaveCourse(e) {
    e.preventDefault();
    if (savingCourse) return;
    setSavingCourse(true);
    try {
      setError('');
      if (editingClassId) {
        await api.updateClass(editingClassId, courseForm);
        toast(`Saved changes to ${courseForm.code.toUpperCase()}`, 'success');
      } else {
        const res = await api.createClass(courseForm);
        if (res?.class?.id) setSelectedClassId(res.class.id);
        toast(`Added ${courseForm.code.toUpperCase()}`, 'success');
      }
      setCourseForm({ code: '', name: '', room: '' });
      setEditingClassId(null);
      setShowCourseModal(false);
      await onRefresh?.();
    } catch (err) {
      setError(err.message);
      toast(err.message, 'error');
    } finally {
      setSavingCourse(false);
    }
  }

  async function handleDeleteClass(cls) {
    const ok = await confirm({
      title: 'Delete Course',
      message: `Delete "${cls.code} — ${cls.name}" and all recorded attendance sessions for this course?`,
      confirmLabel: 'Delete Course',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteClass(cls.id);
      toast(`Deleted ${cls.code}`, 'info');
      await onRefresh?.();
    } catch (err) {
      setError(err.message);
      toast(err.message, 'error');
    }
  }

  function openStartSessionModal(cls) {
    const today = new Date().toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    setStartTargetClass(cls);
    setGeoStatus('');
    setGeoWarning('');
    setGeoLoading(false);
    setCoarseGeoCandidate(null);
    setShowManualCoords(false);
    setManualCoordsInput('');
    setSessionConfig({
      title: `${cls.code} — ${today}`,
      room: cls.room || '',
      rotateIntervalSec: 8,
      lateAfterMinutes: '',
      preventDuplicateDevice: true,
      useGeoLock: false,
      geoRadiusMeters: 150,
      geoCoords: null,
    });
  }

  async function captureClassroomGps() {
    if (geoLoading) return;
    setGeoLoading(true);
    setGeoWarning('');
    setCoarseGeoCandidate(null);
    setGeoStatus('Reading high-accuracy GPS...');
    try {
      const pos = await getBestGeoPosition({ desiredAccuracyMeters: 35 });
      const acc = pos.accuracy;
      // Laptops/desktops without a GPS chip fall back to coarse Wi-Fi/IP location (often ±500m to km off).
      // Refuse to silently lock onto a coarse reading that could block students sitting in class.
      if (acc !== null && acc > 250) {
        setSessionConfig((prev) => ({
          ...prev,
          useGeoLock: false,
          geoCoords: null,
        }));
        setGeoStatus('');
        setCoarseGeoCandidate({ lat: pos.lat, lng: pos.lng, accuracy: acc });
        setGeoWarning(
          acc <= 600
            ? `This device returned a coarse network location (±${acc.toLocaleString()}m) instead of real GPS. Check where it landed on Google Maps, paste the exact coordinates or link below, or opt in to use it with a 500m radius.`
            : `This device returned a very coarse network location (±${acc.toLocaleString()}m) instead of real GPS, which will block students in the room. Paste exact Google Maps coordinates or a link below, start from a phone, or leave GPS off.`
        );
        setShowManualCoords(true);
        return;
      }

      const needsWideIndoorRadius = acc !== null && acc > 80;
      setSessionConfig((prev) => ({
        ...prev,
        useGeoLock: true,
        geoCoords: { lat: pos.lat, lng: pos.lng },
        geoRadiusMeters: needsWideIndoorRadius
          ? Math.max(prev.geoRadiusMeters, 250)
          : prev.geoRadiusMeters,
      }));
      setCoarseGeoCandidate(null);
      setGeoStatus(
        `GPS locked (${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}${acc !== null ? ` · ±${acc}m` : ''})`
      );
      if (needsWideIndoorRadius) {
        setGeoWarning(
          `Indoor GPS accuracy is ±${acc}m — radius set to 250m so students in the room aren't blocked.`
        );
      }
    } catch (err) {
      setGeoStatus('');
      setCoarseGeoCandidate(null);
      setGeoWarning(err.message || 'Could not read device location.');
    } finally {
      setGeoLoading(false);
    }
  }

  function useCoarseGeoCandidate() {
    if (!coarseGeoCandidate) return;
    const { lat, lng, accuracy } = coarseGeoCandidate;
    setSessionConfig((prev) => ({
      ...prev,
      useGeoLock: true,
      geoCoords: { lat, lng },
      geoRadiusMeters: 500,
    }));
    setCoarseGeoCandidate(null);
    setShowManualCoords(false);
    setGeoStatus(
      `Network pin locked (${lat.toFixed(5)}, ${lng.toFixed(5)} · ±${accuracy.toLocaleString()}m)`
    );
    setGeoWarning(
      'Using coarse network pin with a 500m radius. Turn GPS off anytime from the live QR screen if students in the room are blocked.'
    );
  }

  function applyManualClassroomCoords() {
    if (isShortMapsUrl(manualCoordsInput)) {
      setGeoWarning(
        'Short Google Maps links (goo.gl) cannot be read directly. Open the link and copy the full URL or coordinates (e.g. 5.6508, -0.1869).'
      );
      return;
    }
    const parsed = parseLatLngText(manualCoordsInput);
    if (!parsed) {
      setGeoWarning(
        'Paste valid coordinates (e.g. 5.6508, -0.1869) or a full Google Maps URL for your classroom.'
      );
      return;
    }
    setGeoWarning('');
    setCoarseGeoCandidate(null);
    setSessionConfig((prev) => ({
      ...prev,
      useGeoLock: true,
      geoCoords: { lat: parsed.lat, lng: parsed.lng },
    }));
    setGeoStatus(`Pin locked (${parsed.lat.toFixed(5)}, ${parsed.lng.toFixed(5)} · exact)`);
    setShowManualCoords(false);
  }

  async function handleStartSession(e) {
    e.preventDefault();
    if (!startTargetClass || startingSession) return;
    setStartingSession(true);
    try {
      setError('');
      const payload = {
        classId: startTargetClass.id,
        title: sessionConfig.title,
        room: sessionConfig.room,
        rotateIntervalSec: sessionConfig.rotateIntervalSec,
        lateAfterMinutes: sessionConfig.lateAfterMinutes ? Number(sessionConfig.lateAfterMinutes) : null,
        preventDuplicateDevice: sessionConfig.preventDuplicateDevice,
        geoLock:
          sessionConfig.useGeoLock && sessionConfig.geoCoords
            ? {
                lat: sessionConfig.geoCoords.lat,
                lng: sessionConfig.geoCoords.lng,
                radiusMeters: sessionConfig.geoRadiusMeters,
              }
            : null,
      };
      const { session } = await api.createSession(payload);
      setStartTargetClass(null);
      await onRefresh?.();
      toast(`Live QR started for ${startTargetClass.code}`, 'success');
      onOpenProjector(session.id);
    } catch (err) {
      setError(err.message);
      toast(err.message, 'error');
    } finally {
      setStartingSession(false);
    }
  }

  async function handleDeleteSession(sess) {
    const ok = await confirm({
      title: 'Delete Attendance Session',
      message: `Remove "${sess.title}" and all ${sess.attendeeCount} recorded check-ins?`,
      confirmLabel: 'Delete Session',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteSession(sess.id);
      toast('Session deleted', 'info');
      await onRefresh?.();
    } catch (err) {
      setError(err.message);
      toast(err.message, 'error');
    }
  }

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    return sessions.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        (s.classCode || '').toLowerCase().includes(q) ||
        (s.className || '').toLowerCase().includes(q) ||
        (s.room || '').toLowerCase().includes(q)
      );
    });
  }, [sessions, sessionSearch, statusFilter]);

  return (
    <div>
      <PresenceCollapse show={Boolean(error)}>
        <div className="alert alert-error">{error}</div>
      </PresenceCollapse>

      {/* ==========================================
          OVERVIEW — PRODUCT-FIRST ROLL-CALL STAGE
         ========================================== */}
      {viewMode === 'overview' && (
        <div className="overview-stack">
          {loading ? (
            <div className="rollcall-stage">
              <div className="rollcall-stage-copy" style={{ gap: 14 }}>
                <span className="skeleton" style={{ height: 28, width: '62%' }} />
                <span className="skeleton" style={{ height: 18, width: '44%' }} />
                <span className="skeleton" style={{ height: 46, width: 220, marginTop: 8 }} />
              </div>
              <div className="rollcall-stage-preview">
                <span className="skeleton" style={{ width: 196, height: 196, borderRadius: 10 }} />
              </div>
            </div>
          ) : primaryLive ? (
            /* Active / Paused Live Session — Actual Live QR on Stage */
            <section
              ref={overviewHeroRef}
              className="rollcall-stage rollcall-stage-live hero-expand-reveal hero-shrink-target"
              aria-label="Active attendance session"
            >
              <div className="rollcall-stage-copy">
                <div className="rollcall-live-status minimal-reveal" style={{ '--reveal-delay': '60ms' }}>
                  <span
                    className={`status-dot ${primaryLive.status === 'active' ? 'live' : 'paused'}`}
                  />
                  <span>
                    {primaryLive.status === 'active' ? 'Accepting check-ins' : 'Check-in paused'}
                  </span>
                  {primaryLive.room && <span className="rollcall-sep">·</span>}
                  {primaryLive.room && <span>{primaryLive.room}</span>}
                </div>

                <h1 className="rollcall-headline">
                  <span className="typo-reveal-line">
                    <span className="typo-reveal-inner" style={{ '--reveal-delay': '110ms' }}>
                      <span className="mono">{primaryLive.classCode}</span> attendance is{' '}
                      {primaryLive.status === 'active' ? 'open' : 'paused'}
                    </span>
                  </span>
                </h1>

                <div className="rollcall-live-counter">
                  <span className="rollcall-big-num tnum">
                    <AnimatedNumber value={primaryLive.attendeeCount} />
                  </span>
                  <span className="rollcall-big-unit">
                    {primaryLive.attendeeCount === 1 ? 'student recorded' : 'students recorded'}
                    {primaryLive.lateCount > 0 ? ` · ${primaryLive.lateCount} late` : ''}
                  </span>
                </div>

                <div className="rollcall-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-cta-xl"
                    onClick={() => onOpenProjector(primaryLive.id)}
                  >
                    <QrCode size={18} strokeWidth={1.75} />
                    <span>Open full-screen projector</span>
                    <ArrowRight size={16} strokeWidth={1.75} className="icon-optical-arrow" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-lg"
                    onClick={() => onOpenSessionDetail(primaryLive.id)}
                  >
                    <Eye size={16} strokeWidth={1.75} />
                    <span>View register</span>
                  </button>
                </div>
              </div>

              <div className="rollcall-stage-preview">
                <div className="rollcall-qr-frame" ref={stageQrRef}>
                  {stageQrUrl ? (
                    <img
                      src={stageQrUrl}
                      alt={`Live QR code for ${primaryLive.classCode}`}
                      width={196}
                      height={196}
                    />
                  ) : (
                    <span className="skeleton" style={{ width: 196, height: 196 }} />
                  )}
                  <div className="rollcall-qr-bar">
                    <motion.div
                      className="rollcall-qr-bar-fill"
                      style={{ width: '100%', transformOrigin: 'left' }}
                      animate={{ scaleX: Math.max(0, Math.min(1, stageProgressPct / 100)) }}
                      transition={{ duration: 0.2, ease: 'linear' }}
                    />
                  </div>
                  <div className="rollcall-qr-caption tnum">
                    <span>{primaryLive.status === 'active' ? `Rotates in ${stageRemainingSec}s` : 'Paused'}</span>
                    <span>{stageQrMeta?.intervalSec || 8}s cycle</span>
                  </div>
                </div>
              </div>
            </section>
          ) : selectedCourse ? (
            /* Ready to Launch — Enlarged Main Feature */
            <section
              ref={overviewHeroRef}
              className="rollcall-stage hero-expand-reveal hero-shrink-target"
              aria-label="Start live QR attendance"
            >
              <div className="rollcall-stage-copy">
                <h1 className="rollcall-headline">
                  <span className="typo-reveal-line">
                    <span className="typo-reveal-inner" style={{ '--reveal-delay': '90ms' }}>
                      Project a live QR code for{' '}
                      <span className="mono" style={{ color: 'var(--accent)' }}>
                        {selectedCourse.code}
                      </span>
                    </span>
                  </span>
                </h1>

                <p className="rollcall-desc">
                  {selectedCourse.name}
                  {selectedCourse.room ? ` · ${selectedCourse.room}` : ''} · Students scan from their seats with rotating anti-screenshot codes.
                </p>

                {classes.length > 1 && (
                  <div className="rollcall-course-picker">
                    <label htmlFor="stage-course-select" className="rollcall-picker-label">
                      Course
                    </label>
                    <select
                      id="stage-course-select"
                      className="select rollcall-picker-select"
                      value={selectedCourse.id}
                      onChange={(e) => setSelectedClassId(e.target.value)}
                    >
                      {classes.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.code} — {cls.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="rollcall-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-cta-xl"
                    onClick={() => openStartSessionModal(selectedCourse)}
                  >
                    <Play size={17} strokeWidth={1.75} className="icon-optical-play" />
                    <span>Start live QR attendance</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-lg"
                    onClick={openNewCourseModal}
                  >
                    <Plus size={16} strokeWidth={1.75} />
                    <span>New course</span>
                  </button>
                </div>
              </div>

              <div className="rollcall-stage-preview">
                <div className="rollcall-qr-frame rollcall-qr-frame-idle">
                  {stageQrUrl ? (
                    <img
                      src={stageQrUrl}
                      alt={`QR preview for ${selectedCourse.code}`}
                      width={186}
                      height={186}
                      style={{ opacity: 0.88 }}
                    />
                  ) : (
                    <span className="skeleton" style={{ width: 186, height: 186 }} />
                  )}
                  <div className="rollcall-qr-caption">
                    <span className="mono" style={{ fontWeight: 600, color: 'var(--ink)' }}>
                      {selectedCourse.code}
                    </span>
                    <span className="tnum">8s rotating QR</span>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            /* Empty Workspace — Single Clear Onboarding Action */
            <section
              ref={overviewHeroRef}
              className="rollcall-stage rollcall-stage-empty hero-expand-reveal hero-shrink-target"
            >
              <div className="rollcall-stage-copy">
                <h1 className="rollcall-headline">
                  <span className="typo-reveal-line">
                    <span className="typo-reveal-inner" style={{ '--reveal-delay': '90ms' }}>
                      Create your first course to run QR roll call
                    </span>
                  </span>
                </h1>
                <p className="rollcall-desc">
                  Save a course code once, display a rotating QR code during lectures, and export attendance registers as CSV.
                </p>
                <div className="rollcall-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-cta-xl"
                    onClick={openNewCourseModal}
                  >
                    <Plus size={18} strokeWidth={1.75} />
                    <span>Add your first course</span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Compact Tabular Key Numbers (grouped cleanly by spacing) */}
          <StaggerGroup className="metrics-strip">
            <StaggerItem className="metric-item">
              <span className="metric-num tnum">
                <AnimatedNumber value={classes.length} />
              </span>
              <span className="metric-label">Courses</span>
            </StaggerItem>
            <StaggerItem className="metric-item">
              <span className="metric-num tnum" style={{ color: activeCount > 0 ? 'var(--ok)' : 'var(--ink)' }}>
                <AnimatedNumber value={activeCount} />
              </span>
              <span className="metric-label">Open now</span>
            </StaggerItem>
            <StaggerItem className="metric-item">
              <span className="metric-num tnum">
                <AnimatedNumber value={totalCheckIns} />
              </span>
              <span className="metric-label">Check-ins</span>
            </StaggerItem>
            <StaggerItem className="metric-item">
              <span className="metric-num tnum">
                <AnimatedNumber value={sessions.length} />
              </span>
              <span className="metric-label">
                {sessions.length > 0 ? `Sessions (${avgPerSession} avg)` : 'Sessions held'}
              </span>
            </StaggerItem>
          </StaggerGroup>

          {/* Two-Column Workspace Lists — Grouped by Spacing, Zero Filler Badges */}
          <div className="overview-bottom-grid">
            <section className="overview-section">
              <div className="overview-section-head">
                <h2 className="section-heading">Courses</h2>
                <button
                  type="button"
                  className="text-link-btn"
                  onClick={() => onNavigate?.('/courses')}
                >
                  All courses <ArrowRight size={14} strokeWidth={1.75} />
                </button>
              </div>

              <div className="panel panel-padded">
                {loading ? (
                  <div className="skeleton-list">
                    <span className="skeleton" style={{ height: 48 }} />
                    <span className="skeleton" style={{ height: 48 }} />
                    <span className="skeleton" style={{ height: 48 }} />
                  </div>
                ) : classes.length === 0 ? (
                  <div className="overview-empty">
                    <p>No courses added yet.</p>
                  </div>
                ) : (
                  <div className="overview-list">
                    {classes.slice(0, 5).map((cls) => (
                      <div className="overview-list-row" key={cls.id}>
                        <div style={{ minWidth: 0 }}>
                          <div className="overview-course-line">
                            <span className="course-code-text mono">{cls.code}</span>
                            <span className="overview-course-title">{cls.name}</span>
                          </div>
                          <div className="overview-row-meta tnum">
                            {cls.room ? `${cls.room} · ` : ''}
                            {cls.sessionCount} {cls.sessionCount === 1 ? 'session' : 'sessions'} · {cls.totalCheckIns} check-ins
                          </div>
                        </div>
                        {cls.activeSessionId ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => onOpenProjector(cls.activeSessionId)}
                          >
                            <QrCode size={14} strokeWidth={1.75} /> Open QR
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openStartSessionModal(cls)}
                          >
                            <Play size={13} strokeWidth={1.75} className="icon-optical-play" /> Start QR
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className="overview-section">
              <div className="overview-section-head">
                <h2 className="section-heading">Recent sessions</h2>
                <button
                  type="button"
                  className="text-link-btn"
                  onClick={() => onNavigate?.('/sessions')}
                >
                  All sessions <ArrowRight size={14} strokeWidth={1.75} />
                </button>
              </div>

              <div className="panel panel-padded">
                {loading ? (
                  <div className="skeleton-list">
                    <span className="skeleton" style={{ height: 48 }} />
                    <span className="skeleton" style={{ height: 48 }} />
                    <span className="skeleton" style={{ height: 48 }} />
                  </div>
                ) : sessions.length === 0 ? (
                  <div className="overview-empty">
                    <p>Recorded lecture sessions appear here.</p>
                  </div>
                ) : (
                  <div className="overview-list">
                    {sessions.slice(0, 6).map((sess) => (
                      <button
                        type="button"
                        className="overview-session-row"
                        key={sess.id}
                        onClick={() =>
                          sess.status !== 'ended'
                            ? onOpenProjector(sess.id)
                            : onOpenSessionDetail(sess.id)
                        }
                      >
                        <div style={{ minWidth: 0, textAlign: 'left' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span
                              className={`status-dot ${
                                sess.status === 'active'
                                  ? 'live'
                                  : sess.status === 'paused'
                                  ? 'paused'
                                  : ''
                              }`}
                            />
                            <span className="overview-session-title">{sess.title}</span>
                          </div>
                          <div className="overview-row-meta tnum" style={{ paddingLeft: 15 }}>
                            <span className="mono">{sess.classCode}</span>
                            {' · '}
                            {new Date(sess.startedAt).toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                        <div className="overview-session-right tnum">
                          {sess.lateCount > 0 && (
                            <span className="late-inline">{sess.lateCount} late</span>
                          )}
                          <span className="overview-session-count">{sess.attendeeCount}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ==========================================
          PAGE HEADER FOR COURSES & SESSIONS VIEWS
         ========================================== */}
      {viewMode !== 'overview' && (
        <div className="page-header">
          <h1 className="page-title">
            {viewMode === 'sessions' ? 'Attendance register' : 'Courses'}
          </h1>

          {viewMode === 'courses' ? (
            <button type="button" className="btn btn-primary" onClick={openNewCourseModal}>
              <Plus size={16} strokeWidth={1.75} /> New course
            </button>
          ) : (
            sessions.length > 0 && (
              hasSemesterAccess ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={async () => {
                    try {
                      await api.downloadReportRecordsCsv();
                    } catch (err) {
                      setError(err.message);
                      toast(err.message, 'error');
                    }
                  }}
                >
                  <Download size={15} strokeWidth={1.75} /> Export all CSV
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  title="Bulk CSV export requires the Semester Pass"
                  onClick={() => {
                    toast('Bulk register CSV export is included in the Semester Pass.', 'info');
                    onNavigate?.('/billing');
                  }}
                >
                  <Lock size={14} strokeWidth={1.75} aria-hidden="true" /> Export all CSV (Semester)
                </button>
              )
            )
          )}
        </div>
      )}

      {/* ==========================================
          COURSES VIEW
         ========================================== */}
      {viewMode === 'courses' && (
        <>
          {primaryLive && (
            <div className="overview-live-strip" style={{ marginBottom: 24 }}>
              <div className="overview-live-left">
                <span
                  className={`status-dot ${primaryLive.status === 'active' ? 'live' : 'paused'}`}
                />
                <span className="mono" style={{ fontWeight: 600 }}>
                  {primaryLive.classCode}
                </span>
                <span style={{ fontWeight: 600 }}>{primaryLive.title}</span>
                <span className="tnum" style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                  {primaryLive.attendeeCount} recorded
                  {primaryLive.room ? ` · ${primaryLive.room}` : ''}
                </span>
              </div>
              <div className="overview-live-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onOpenSessionDetail(primaryLive.id)}
                >
                  <Eye size={14} strokeWidth={1.75} /> Register
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onOpenProjector(primaryLive.id)}
                >
                  <QrCode size={14} strokeWidth={1.75} /> Open QR
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="courses-grid">
              {[1, 2, 3].map((n) => (
                <div className="course-card" key={n}>
                  <span className="skeleton" style={{ height: 18, width: 84 }} />
                  <span className="skeleton" style={{ height: 22, width: '78%' }} />
                  <span className="skeleton" style={{ height: 38, width: '100%' }} />
                </div>
              ))}
            </div>
          ) : classes.length === 0 ? (
            <div className="panel" style={{ padding: 36, textAlign: 'center' }}>
              <p style={{ fontWeight: 600, marginBottom: 6 }}>No courses saved yet</p>
              <p style={{ color: 'var(--ink-muted)', fontSize: '0.88rem', marginBottom: 18 }}>
                Add your first course code to start taking QR attendance.
              </p>
              <button type="button" className="btn btn-primary" onClick={openNewCourseModal}>
                <Plus size={16} strokeWidth={1.75} /> Add course
              </button>
            </div>
          ) : (
            <StaggerGroup className="courses-grid">
              {classes.map((cls) => (
                <StaggerItem className="course-card" key={cls.id} hoverLift>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span className="course-code-text mono">{cls.code}</span>
                      {cls.activeSessionId && (
                        <span className="status-tag">
                          <span className={`status-dot ${cls.activeSessionStatus === 'active' ? 'live' : 'paused'}`} />
                          {cls.activeSessionStatus === 'active' ? 'Live' : 'Paused'}
                        </span>
                      )}
                    </div>
                    <div className="course-name">{cls.name}</div>
                    <div className="course-meta tnum">
                      {cls.room && <span>{cls.room}</span>}
                      <span>{cls.sessionCount} {cls.sessionCount === 1 ? 'session' : 'sessions'}</span>
                      <span>{cls.totalCheckIns} recorded</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    {cls.activeSessionId ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-full"
                        onClick={() => onOpenProjector(cls.activeSessionId)}
                      >
                        <QrCode size={15} strokeWidth={1.75} />
                        Open live QR
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-full"
                        onClick={() => openStartSessionModal(cls)}
                      >
                        <Play size={14} strokeWidth={1.75} className="icon-optical-play" />
                        Take attendance
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost icon-btn"
                      onClick={() => openEditCourseModal(cls)}
                      title={`Edit ${cls.code}`}
                      aria-label={`Edit course ${cls.code} ${cls.name}`}
                    >
                      <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost icon-btn"
                      onClick={() => handleDeleteClass(cls)}
                      title={`Delete ${cls.code}`}
                      aria-label={`Delete course ${cls.code} ${cls.name}`}
                    >
                      <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </StaggerItem>
              ))}
            </StaggerGroup>
          )}
        </>
      )}

      {/* ==========================================
          ATTENDANCE REGISTER / SESSIONS VIEW
         ========================================== */}
      {viewMode === 'sessions' && (
        <>
          <div className="section-header">
            <div style={{ position: 'relative', width: 260 }}>
              <Search
                size={15}
                strokeWidth={1.75}
                color="var(--ink-muted)"
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                className="input"
                type="search"
                inputMode="search"
                enterKeyHint="search"
                aria-label="Search attendance sessions"
                style={{ paddingLeft: 32, paddingTop: 7, paddingBottom: 7, fontSize: '0.84rem' }}
                placeholder="Search sessions..."
                value={sessionSearch}
                onChange={(e) => setSessionSearch(e.target.value)}
              />
            </div>

            <div className="segmented-control">
              {['all', 'active', 'paused', 'ended'].map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`seg-btn motion-seg-btn ${statusFilter === st ? 'active' : ''}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {statusFilter === st && (
                    <motion.span
                      layoutId="sessions-filter-pill"
                      className="motion-seg-pill"
                      transition={SPRING_SNAPPY}
                      aria-hidden="true"
                    />
                  )}
                  <span className="motion-seg-label">
                    {st === 'all' ? 'All' : st === 'active' ? 'Open' : st === 'paused' ? 'Paused' : 'Closed'}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="panel">
            {loading ? (
              <div style={{ padding: 20 }}>
                <div className="skeleton-list">
                  <span className="skeleton" style={{ height: 46 }} />
                  <span className="skeleton" style={{ height: 46 }} />
                  <span className="skeleton" style={{ height: 46 }} />
                </div>
              </div>
            ) : filteredSessions.length === 0 ? (
              <div style={{ padding: 34, textAlign: 'center', color: 'var(--ink-muted)', fontSize: '0.88rem' }}>
                {sessions.length === 0
                  ? 'No sessions recorded yet. Start a live QR session from Overview or Courses.'
                  : 'No sessions match your filter.'}
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Session</th>
                      <th>Date &amp; Time</th>
                      <th>Status</th>
                      <th>Present</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSessions.map((sess) => (
                      <tr key={sess.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{sess.title}</div>
                          <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                            <span className="mono">{sess.classCode}</span> — {sess.className}
                            {sess.room ? ` · ${sess.room}` : ''}
                          </div>
                        </td>
                        <td className="tnum" style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                          {new Date(sess.startedAt).toLocaleString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td>
                          <span className="status-tag">
                            <span
                              className={`status-dot ${
                                sess.status === 'active'
                                  ? 'live'
                                  : sess.status === 'paused'
                                  ? 'paused'
                                  : ''
                              }`}
                            />
                            {sess.status === 'active' ? 'Open' : sess.status === 'paused' ? 'Paused' : 'Closed'}
                          </span>
                        </td>
                        <td className="tnum" style={{ fontWeight: 600 }}>
                          <span>{sess.attendeeCount}</span>
                          {sess.lateCount > 0 && (
                            <span className="late-inline" style={{ marginLeft: 8 }}>
                              {sess.lateCount} late
                            </span>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                            {sess.status !== 'ended' && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => onOpenProjector(sess.id)}
                                aria-label={`Open live QR projector for ${sess.title}`}
                              >
                                <QrCode size={14} strokeWidth={1.75} aria-hidden="true" /> Open QR
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => onOpenSessionDetail(sess.id)}
                              aria-label={`View attendance register for ${sess.title}`}
                            >
                              <Eye size={14} strokeWidth={1.75} aria-hidden="true" /> View register
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={exportingPdfId === sess.id}
                              onClick={async () => {
                                if (exportingPdfId) return;
                                setExportingPdfId(sess.id);
                                try {
                                  const data = await api.getSession(sess.id);
                                  await exportSessionPdf({
                                    session: data.session,
                                    records: data.records,
                                    teacher,
                                  });
                                  toast('Attendance PDF saved', 'success');
                                } catch (err) {
                                  setError(err.message || 'Could not generate PDF.');
                                  toast(err.message || 'Could not generate PDF.', 'error');
                                } finally {
                                  setExportingPdfId('');
                                }
                              }}
                              aria-label={`Save PDF attendance sheet for ${sess.title}`}
                            >
                              {exportingPdfId === sess.id ? (
                                <Loader2 size={14} strokeWidth={1.75} className="spin" aria-hidden="true" />
                              ) : (
                                <FileDown size={14} strokeWidth={1.75} aria-hidden="true" />
                              )}
                              {exportingPdfId === sess.id ? 'Saving...' : 'PDF'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={async () => {
                                try {
                                  await api.downloadSessionCsv(sess.id);
                                } catch (err) {
                                  setError(err.message);
                                  toast(err.message, 'error');
                                }
                              }}
                              aria-label={`Download CSV attendance sheet for ${sess.title}`}
                            >
                              <Download size={14} strokeWidth={1.75} aria-hidden="true" /> Download CSV
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost icon-btn"
                              onClick={() => handleDeleteSession(sess)}
                              title={`Delete ${sess.title}`}
                              aria-label={`Delete attendance session ${sess.title}`}
                            >
                              <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Modal: Create / Edit Course */}
      <MotionModal open={showCourseModal} onClose={() => setShowCourseModal(false)}>
        <div className="modal-header">
          <h3 className="modal-title">{editingClassId ? 'Edit course' : 'Add course'}</h3>
          <button type="button" className="btn btn-ghost icon-btn" onClick={() => setShowCourseModal(false)}>
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>
        <form onSubmit={handleSaveCourse}>
          <div className="form-group">
            <label className="form-label">Course code *</label>
            <input
              className="input mono"
              placeholder="CS 201"
              value={courseForm.code}
              onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })}
              required
              autoFocus
            />
          </div>
          <div className="form-group">
            <label className="form-label">Course title *</label>
            <input
              className="input"
              placeholder="Data Structures & Algorithms"
              value={courseForm.name}
              onChange={(e) => setCourseForm({ ...courseForm, name: e.target.value })}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">Room or venue</label>
            <input
              className="input"
              placeholder="Lecture Hall B"
              value={courseForm.room}
              onChange={(e) => setCourseForm({ ...courseForm, room: e.target.value })}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>
            <button type="button" className="btn btn-secondary" onClick={() => setShowCourseModal(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={savingCourse}>
              {savingCourse && <Loader2 size={15} strokeWidth={1.75} className="spin" />}
              {savingCourse
                ? 'Saving...'
                : editingClassId
                ? 'Save changes'
                : 'Save course'}
            </button>
          </div>
        </form>
      </MotionModal>

      {/* Modal: Start Attendance Session */}
      <MotionModal
        open={Boolean(startTargetClass)}
        onClose={() => setStartTargetClass(null)}
        style={{ maxWidth: 480 }}
      >
        {startTargetClass && (
          <>
            <div className="modal-header">
              <h3 className="modal-title">Start live QR attendance</h3>
              <button type="button" className="btn btn-ghost icon-btn" onClick={() => setStartTargetClass(null)}>
                <X size={16} strokeWidth={1.75} />
              </button>
            </div>

            <form onSubmit={handleStartSession}>
              {classes.length > 1 ? (
                <div className="form-group">
                  <label className="form-label">Course</label>
                  <select
                    className="select"
                    value={startTargetClass.id}
                    onChange={(e) => {
                      const nextCls = classes.find((c) => c.id === e.target.value);
                      if (nextCls) openStartSessionModal(nextCls);
                    }}
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div style={{ marginBottom: 14, fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                  <span className="course-code-text mono" style={{ marginRight: 8 }}>
                    {startTargetClass.code}
                  </span>
                  {startTargetClass.name}
                </div>
              )}

              <div className="form-group">
                <label className="form-label">Session label</label>
                <input
                  className="input"
                  value={sessionConfig.title}
                  onChange={(e) => setSessionConfig({ ...sessionConfig, title: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Room or venue</label>
                <input
                  className="input"
                  placeholder="Room 204"
                  value={sessionConfig.room}
                  onChange={(e) => setSessionConfig({ ...sessionConfig, room: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label">QR rotation interval</label>
                <select
                  className="select"
                  value={sessionConfig.rotateIntervalSec}
                  onChange={(e) =>
                    setSessionConfig({ ...sessionConfig, rotateIntervalSec: Number(e.target.value) })
                  }
                >
                  <option value={5}>Every 5 seconds</option>
                  <option value={8}>Every 8 seconds (Recommended)</option>
                  <option value={10}>Every 10 seconds</option>
                  <option value={20}>Every 20 seconds</option>
                  <option value={30}>Every 30 seconds</option>
                </select>
                <span className="form-hint">
                  Screenshots and forwarded links expire once the code rotates.
                </span>
              </div>

              <div className="form-group">
                <label className="form-label">Mark late arrivals after</label>
                <select
                  className="select"
                  value={sessionConfig.lateAfterMinutes}
                  onChange={(e) =>
                    setSessionConfig({ ...sessionConfig, lateAfterMinutes: e.target.value })
                  }
                >
                  <option value="">Off (all check-ins marked Present)</option>
                  <option value="5">5 minutes</option>
                  <option value="10">10 minutes</option>
                  <option value="15">15 minutes</option>
                  <option value="20">20 minutes</option>
                  <option value="30">30 minutes</option>
                </select>
              </div>

              <div className="modal-inset-box">
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={sessionConfig.preventDuplicateDevice}
                    onChange={(e) =>
                      setSessionConfig({ ...sessionConfig, preventDuplicateDevice: e.target.checked })
                    }
                  />
                  <span>
                    <strong>One check-in per phone</strong>
                    <br />
                    <span className="form-hint">
                      Stops one device from checking in twice for an absent classmate.
                    </span>
                  </span>
                </label>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>Classroom GPS radius</div>
                      <div className="form-hint">
                        {hasSemesterAccess
                          ? 'Require check-in within classroom radius (best pinned from phone or Google Maps).'
                          : 'Included in the Semester Pass (verify in-room presence via GPS).'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                      {hasSemesterAccess ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={geoLoading}
                            onClick={captureClassroomGps}
                          >
                            {geoLoading ? (
                              <Loader2 size={14} strokeWidth={1.75} className="spin" />
                            ) : (
                              <Crosshair size={14} strokeWidth={1.75} />
                            )}
                            {geoLoading
                              ? 'Locating...'
                              : sessionConfig.geoCoords
                              ? 'Update GPS'
                              : 'Set location'}
                          </button>
                          {sessionConfig.geoCoords && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => {
                                setSessionConfig((prev) => ({ ...prev, useGeoLock: false, geoCoords: null }));
                                setCoarseGeoCandidate(null);
                                setGeoStatus('');
                                setGeoWarning('');
                              }}
                            >
                              Clear
                            </button>
                          )}
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setStartTargetClass(null);
                            onNavigate?.('/billing');
                          }}
                        >
                          <Lock size={13} strokeWidth={1.75} aria-hidden="true" /> Upgrade
                        </button>
                      )}
                    </div>
                  </div>
                  <PresenceCollapse show={Boolean(hasSemesterAccess && sessionConfig.geoCoords)}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                      <label htmlFor="geo-radius-select" className="form-hint" style={{ whiteSpace: 'nowrap' }}>
                        Allowed radius:
                      </label>
                      <select
                        id="geo-radius-select"
                        className="select"
                        style={{ padding: '5px 10px', fontSize: '0.8rem', width: 'auto' }}
                        value={sessionConfig.geoRadiusMeters}
                        onChange={(e) =>
                          setSessionConfig((prev) => ({ ...prev, geoRadiusMeters: Number(e.target.value) }))
                        }
                      >
                        <option value={100}>100m (Strict)</option>
                        <option value={150}>150m (Recommended)</option>
                        <option value={250}>250m (Large hall / indoor)</option>
                        <option value={500}>500m (Campus building)</option>
                      </select>
                    </div>
                  </PresenceCollapse>
                  <PresenceCollapse show={Boolean(hasSemesterAccess && geoStatus)}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
                        marginTop: 6,
                      }}
                    >
                      <span className="tnum" style={{ fontSize: '0.78rem', color: 'var(--ok)', fontWeight: 600 }}>
                        {geoStatus}
                      </span>
                      {sessionConfig.geoCoords && (
                        <a
                          href={buildGoogleMapsUrl(
                            sessionConfig.geoCoords.lat,
                            sessionConfig.geoCoords.lng
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-link-btn"
                          style={{ fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          Verify on Maps <ExternalLink size={12} strokeWidth={1.75} />
                        </a>
                      )}
                    </div>
                  </PresenceCollapse>
                  <PresenceCollapse show={Boolean(hasSemesterAccess && geoWarning)}>
                    <div
                      style={{
                        fontSize: '0.78rem',
                        color: 'var(--warn)',
                        background: 'var(--warn-soft)',
                        border: '1px solid color-mix(in srgb, var(--warn) 25%, transparent)',
                        borderRadius: 8,
                        padding: '8px 10px',
                        marginTop: 8,
                        lineHeight: 1.45,
                      }}
                    >
                      <div>{geoWarning}</div>
                      {coarseGeoCandidate && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                          <a
                            href={buildGoogleMapsUrl(coarseGeoCandidate.lat, coarseGeoCandidate.lng)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-secondary btn-sm"
                            style={{ fontSize: '0.75rem', padding: '4px 10px' }}
                          >
                            <ExternalLink size={13} strokeWidth={1.75} /> Check on Maps
                          </a>
                          {coarseGeoCandidate.accuracy <= 600 && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ fontSize: '0.75rem', padding: '4px 10px' }}
                              onClick={useCoarseGeoCandidate}
                            >
                              Use anyway (500m)
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </PresenceCollapse>
                  {hasSemesterAccess && (
                    <div style={{ marginTop: 8 }}>
                      {!showManualCoords ? (
                        <button
                          type="button"
                          className="text-link-btn"
                          style={{ fontSize: '0.76rem' }}
                          onClick={() => setShowManualCoords(true)}
                        >
                          On a laptop? Paste Google Maps coordinates or link
                        </button>
                      ) : (
                        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                          <input
                            type="text"
                            className="input mono"
                            style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                            placeholder="Coordinates or Google Maps link"
                            value={manualCoordsInput}
                            onChange={(e) => setManualCoordsInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                applyManualClassroomCoords();
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={applyManualClassroomCoords}
                          >
                            Apply
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setStartTargetClass(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={startingSession}>
                  {startingSession ? (
                    <Loader2 size={15} strokeWidth={1.75} className="spin" />
                  ) : (
                    <QrCode size={15} strokeWidth={1.75} />
                  )}
                  {startingSession ? 'Starting...' : 'Display QR code'}
                </button>
              </div>
            </form>
          </>
        )}
      </MotionModal>
    </div>
  );
}
