/**
 * Attendance reporting view with course/date filters, summary rates, and CSV export.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Download, Search, FileSpreadsheet, RotateCcw, Lock, CreditCard, FileDown, Loader2 } from 'lucide-react';
import { api } from '../api';
import { exportReportPdf } from '../pdfExport';
import { AnimatedNumber, EASE_OUT, PresenceCollapse, StaggerGroup, StaggerItem } from '../motion';
import { useFeedback } from './UiFeedback';

export default function ReportsView({ classes = [], teacher = null, onNavigate }) {
  const { toast } = useFeedback();
  const prefersReduced = useReducedMotion();
  const hasSemesterAccess =
    !teacher?.billing || teacher.billing.hasSemesterFeatures !== false;
  const [planLocked, setPlanLocked] = useState(!hasSemesterAccess);
  const [classId, setClassId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [studentSearch, setStudentSearch] = useState('');

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(hasSemesterAccess);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setPlanLocked(!hasSemesterAccess);
  }, [hasSemesterAccess]);

  const filters = useMemo(
    () => ({
      classId: classId || undefined,
      from: fromDate || undefined,
      to: toDate || undefined,
    }),
    [classId, fromDate, toDate]
  );

  useEffect(() => {
    if (!hasSemesterAccess) {
      setPlanLocked(true);
      setLoading(false);
      setError('');
      return;
    }
    let active = true;
    setLoading(true);
    setError('');
    api
      .getReportSummary(filters)
      .then((data) => {
        if (active) {
          setPlanLocked(false);
          setReport(data);
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err.code === 'SEMESTER_PLAN_REQUIRED' || err.status === 403) {
          setPlanLocked(true);
          setError('');
        } else {
          setError(err.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, hasSemesterAccess]);

  const filteredStudents = useMemo(() => {
    const list = report?.students || [];
    const q = studentSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.studentName.toLowerCase().includes(q) ||
        s.studentId.toLowerCase().includes(q) ||
        s.courses.some((c) => c.toLowerCase().includes(q))
    );
  }, [report?.students, studentSearch]);

  const summary = report?.summary || {
    totalSessions: 0,
    totalCheckIns: 0,
    uniqueStudents: 0,
    presentCount: 0,
    lateCount: 0,
    onTimeRate: 100,
    avgPerSession: 0,
  };

  const hasFilters = Boolean(classId || fromDate || toDate);

  if (planLocked) {
    return (
      <div>
        <div className="page-header">
          <h1 className="page-title">Attendance reports</h1>
        </div>
        <div className="panel" style={{ padding: '28px 24px', maxWidth: 620 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
            <div className="confirm-icon" aria-hidden="true" style={{ flexShrink: 0 }}>
              <Lock size={17} strokeWidth={1.85} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: 6 }}>
                Included in the Semester Pass
              </h2>
              <p style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)', lineHeight: 1.6, marginBottom: 16 }}>
                Cross-session attendance analytics, per-student attendance rates, and bulk semester CSV
                exports are available with the Semester Pass. Single-session CSV exports remain available
                on your Monthly Pass from each session register.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onNavigate?.('/billing')}
              >
                <CreditCard size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>Upgrade to Semester Pass</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PresenceCollapse show={Boolean(error)}>
        <div className="alert alert-error">{error}</div>
      </PresenceCollapse>

      <div className="page-header">
        <h1 className="page-title">Attendance reports</h1>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={loading || !report || exportingPdf}
            onClick={async () => {
              if (!report || exportingPdf) return;
              setExportingPdf(true);
              try {
                setError('');
                await exportReportPdf({ report, filters, classes, teacher });
                toast('Attendance report PDF saved', 'success');
              } catch (err) {
                setError(err.message || 'Could not generate PDF report.');
                toast(err.message || 'Could not generate PDF report.', 'error');
              } finally {
                setExportingPdf(false);
              }
            }}
          >
            {exportingPdf ? (
              <Loader2 size={15} strokeWidth={1.75} className="spin" />
            ) : (
              <FileDown size={15} strokeWidth={1.75} />
            )}
            {exportingPdf ? 'Saving PDF...' : 'Save PDF'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={async () => {
              try {
                setError('');
                await api.downloadReportSummaryCsv(filters);
              } catch (err) {
                setError(err.message);
              }
            }}
          >
            <Download size={15} strokeWidth={1.75} /> Summary CSV
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={async () => {
              try {
                setError('');
                await api.downloadReportRecordsCsv(filters);
              } catch (err) {
                setError(err.message);
              }
            }}
          >
            <FileSpreadsheet size={15} strokeWidth={1.75} /> Export full register
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="panel filter-bar">
        <div className="filter-field" style={{ minWidth: 200, flex: 1 }}>
          <label className="form-label" style={{ fontSize: '0.74rem' }}>
            Course
          </label>
          <select
            className="select"
            style={{ padding: '7px 10px', fontSize: '0.84rem' }}
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
          >
            <option value="">All Courses</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.code} — {cls.name}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label className="form-label" style={{ fontSize: '0.74rem' }}>
            From Date
          </label>
          <input
            type="date"
            className="input"
            style={{ padding: '6px 10px', fontSize: '0.84rem' }}
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
        </div>

        <div className="filter-field">
          <label className="form-label" style={{ fontSize: '0.74rem' }}>
            To Date
          </label>
          <input
            type="date"
            className="input"
            style={{ padding: '6px 10px', fontSize: '0.84rem' }}
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
        </div>

        {hasFilters && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ alignSelf: 'flex-end', height: 35 }}
            onClick={() => {
              setClassId('');
              setFromDate('');
              setToDate('');
            }}
          >
            <RotateCcw size={13} /> Clear
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <StaggerGroup className="summary-strip" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        <StaggerItem className="summary-cell">
          <div className="summary-label">Sessions Held</div>
          <div className="summary-value">
            <AnimatedNumber value={summary.totalSessions} />
          </div>
        </StaggerItem>
        <StaggerItem className="summary-cell">
          <div className="summary-label">Unique Students</div>
          <div className="summary-value">
            <AnimatedNumber value={summary.uniqueStudents} />
          </div>
        </StaggerItem>
        <StaggerItem className="summary-cell">
          <div className="summary-label">On-Time Rate</div>
          <div className="summary-value" style={{ color: 'var(--ok)' }}>
            {summary.totalCheckIns > 0 ? <AnimatedNumber value={summary.onTimeRate} suffix="%" /> : '—'}
          </div>
        </StaggerItem>
        <StaggerItem className="summary-cell">
          <div className="summary-label">Late Arrivals</div>
          <div
            className="summary-value"
            style={{ color: summary.lateCount > 0 ? 'var(--warn)' : 'var(--ink)' }}
          >
            <AnimatedNumber value={summary.lateCount} />
          </div>
        </StaggerItem>
      </StaggerGroup>

      {loading ? (
        <div className="panel" style={{ padding: 20 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <span className="skeleton" style={{ height: 18, width: '32%' }} />
            <span className="skeleton" style={{ height: 42, width: '100%' }} />
            <span className="skeleton" style={{ height: 42, width: '100%' }} />
            <span className="skeleton" style={{ height: 42, width: '92%' }} />
          </div>
        </div>
      ) : (
        <>
          {/* Course Summary Table */}
          {report?.courses?.length > 0 && (
            <div style={{ marginBottom: 32 }}>
              <div className="section-header">
                <h2 className="section-heading">By course</h2>
                <span className="tnum" style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                  {summary.avgPerSession} avg per session
                </span>
              </div>
              <div className="panel">
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Course</th>
                        <th>Sessions</th>
                        <th>Students</th>
                        <th>Check-ins</th>
                        <th>On time</th>
                        <th>Late</th>
                        <th>Average</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.courses.map((c) => (
                        <tr key={c.classId}>
                          <td>
                            <span className="course-code-text mono" style={{ marginRight: 8 }}>
                              {c.code}
                            </span>
                            <span style={{ fontWeight: 600 }}>{c.name}</span>
                          </td>
                          <td className="tnum">{c.sessionCount}</td>
                          <td className="tnum">{c.uniqueStudents}</td>
                          <td className="tnum" style={{ fontWeight: 600 }}>
                            {c.totalCheckIns}
                          </td>
                          <td className="tnum" style={{ color: 'var(--ok)', fontWeight: 500 }}>
                            {c.presentCount}
                          </td>
                          <td
                            className="tnum"
                            style={{ color: c.lateCount > 0 ? 'var(--warn)' : 'var(--ink-muted)' }}
                          >
                            {c.lateCount}
                          </td>
                          <td className="tnum">{c.avgPerSession}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Student Attendance Summary Table */}
          <div>
            <div className="section-header">
              <h2 className="section-heading tnum">
                Students ({filteredStudents.length})
              </h2>
              <div style={{ position: 'relative', width: 260 }}>
                <Search
                  size={15}
                  strokeWidth={1.75}
                  color="var(--ink-muted)"
                  style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 32, paddingTop: 7, paddingBottom: 7, fontSize: '0.84rem' }}
                  placeholder="Search ID or name..."
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="panel">
              {filteredStudents.length === 0 ? (
                <div style={{ padding: 34, textAlign: 'center', color: 'var(--ink-muted)', fontSize: '0.88rem' }}>
                  {summary.totalCheckIns === 0
                    ? 'No attendance records found for this selection.'
                    : 'No students match your search.'}
                </div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Student ID</th>
                        <th>Full Name</th>
                        <th>Courses</th>
                        <th>Attended</th>
                        <th>Rate</th>
                        <th>On Time / Late</th>
                        <th>Last Recorded</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStudents.map((st) => (
                        <tr key={st.studentId}>
                          <td className="mono" style={{ fontWeight: 600 }}>
                            {st.studentId}
                          </td>
                          <td style={{ fontWeight: 500 }}>{st.studentName}</td>
                          <td>
                            <span className="mono" style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                              {st.courses.join(', ')}
                            </span>
                          </td>
                          <td className="tnum">
                            {st.sessionsAttended} / {st.totalSessions}
                          </td>
                          <td style={{ minWidth: 112 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <div className="rate-track">
                                <motion.div
                                  className="rate-fill"
                                  style={{ width: '100%', transformOrigin: 'left' }}
                                  initial={prefersReduced ? false : { scaleX: 0 }}
                                  animate={{ scaleX: Math.max(0, Math.min(1, (st.attendanceRate || 0) / 100)) }}
                                  transition={{ duration: 0.48, ease: EASE_OUT }}
                                />
                              </div>
                              <span className="tnum" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                                {st.attendanceRate}%
                              </span>
                            </div>
                          </td>
                          <td className="tnum" style={{ fontSize: '0.84rem' }}>
                            <span style={{ color: 'var(--ok)', fontWeight: 600 }}>{st.presentCount}</span>
                            <span style={{ color: 'var(--ink-muted)' }}> / </span>
                            <span style={{ color: st.lateCount > 0 ? 'var(--warn)' : 'var(--ink-muted)', fontWeight: 600 }}>
                              {st.lateCount}
                            </span>
                          </td>
                          <td className="tnum" style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                            {new Date(st.lastCheckedInAt).toLocaleString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
