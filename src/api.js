/**
 * Client-side API wrapper and local storage helpers for AttendLoop.
 * Manages CSRF/session requests, device identifiers, and student profile caching.
 */
const LEGACY_TOKEN_KEY = 'attendqr_teacher_token';
const DEVICE_KEY = 'attendqr_student_device_id';
const STUDENT_PROFILE_KEY = 'attendqr_student_profile';

const memoryStorage = new Map();

export function safeStorageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return memoryStorage.has(key) ? memoryStorage.get(key) : null;
  }
}

export function safeStorageSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    memoryStorage.set(key, String(value));
  }
}

export function safeStorageRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch {}
  memoryStorage.delete(key);
}

function getBrowserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
}

export function clearLegacyAuthToken() {
  safeStorageRemove(LEGACY_TOKEN_KEY);
}

function generateSecureHex(byteLength = 16) {
  try {
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      const bytes = new Uint8Array(byteLength);
      window.crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {}
  return (
    Math.random().toString(36).slice(2) +
    Math.random().toString(36).slice(2) +
    Date.now().toString(36)
  ).slice(0, byteLength * 2);
}

export function getOrCreateDeviceId() {
  let id = safeStorageGet(DEVICE_KEY);
  if (!id || !/^dev_[A-Za-z0-9_-]{12,64}$/.test(id)) {
    id = `dev_${generateSecureHex(16)}`;
    safeStorageSet(DEVICE_KEY, id);
  }
  return id;
}

export function getSavedStudentProfile() {
  try {
    return JSON.parse(safeStorageGet(STUDENT_PROFILE_KEY) || 'null');
  } catch {
    return null;
  }
}

export function saveStudentProfile(profile) {
  safeStorageSet(STUDENT_PROFILE_KEY, JSON.stringify(profile));
}

export function clearStudentProfile() {
  safeStorageRemove(STUDENT_PROFILE_KEY);
}

const PENDING_PLAN_PREFIX = 'attendqr_pending_plan_';

export function isPlanSelectionPending(teacherId) {
  if (!teacherId) return false;
  return safeStorageGet(`${PENDING_PLAN_PREFIX}${teacherId}`) === '1';
}

export function setPlanSelectionPending(teacherId, pending) {
  if (!teacherId) return;
  const key = `${PENDING_PLAN_PREFIX}${teacherId}`;
  if (pending) {
    safeStorageSet(key, '1');
  } else {
    safeStorageRemove(key);
  }
}

function buildQuery(params = {}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && String(v).trim() !== '') {
      qs.set(k, String(v).trim());
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

async function request(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'AttendQR',
    ...(options.headers || {}),
  };

  const res = await fetch(path, {
    credentials: 'same-origin',
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.code;
    err.data = data;
    throw err;
  }

  return data;
}

async function downloadCsv(path, fallbackFilename = 'export.csv') {
  const res = await fetch(path, {
    method: 'GET',
    credentials: 'same-origin',
  });

  if (!res.ok) {
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json().catch(() => null) : null;
    const err = new Error(data?.error || `Download failed (${res.status})`);
    err.status = res.status;
    err.code = data?.code;
    err.data = data;
    throw err;
  }

  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/i);
  const filename = match ? match[1] : fallbackFilename;

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const api = {
  // Teacher Administrator Auth & Password Management
  login: (email, password) =>
    request('/api/auth/login', {
      method: 'POST',
      public: true,
      body: JSON.stringify({ email, password }),
    }),
  register: (name, email, password, consentAccepted = true) =>
    request('/api/auth/register/request', {
      method: 'POST',
      public: true,
      body: JSON.stringify({ name, email, password, consentAccepted }),
    }),
  verifyRegister: (email, code) =>
    request('/api/auth/register/verify', {
      method: 'POST',
      public: true,
      body: JSON.stringify({ email, code }),
    }),
  me: () => request('/api/auth/me'),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  heartbeat: () => request('/api/auth/heartbeat', { method: 'POST' }),
  getOwnerMetrics: () => request('/api/owner/metrics'),
  grantOwnerSubscription: (teacherId, days = 30) =>
    request(`/api/owner/users/${encodeURIComponent(teacherId)}/grant`, {
      method: 'POST',
      body: JSON.stringify({ days }),
    }),
  requestOwnerCode: () => request('/api/owner/request-code', { method: 'POST' }),
  verifyOwnerCode: (code) =>
    request('/api/owner/verify-code', { method: 'POST', body: JSON.stringify({ code }) }),
  lockOwnerMonitor: () => request('/api/owner/lock', { method: 'POST' }),

  // Billing & Paystack Payments
  getBillingStatus: () => request('/api/billing/status'),
  startBillingCheckout: (planCode) =>
    request('/api/billing/checkout', {
      method: 'POST',
      body: JSON.stringify({ planCode }),
    }),
  verifyBillingPayment: (reference) =>
    request('/api/billing/verify', {
      method: 'POST',
      body: JSON.stringify({ reference }),
    }),
  changePassword: (currentPassword, newPassword) =>
    request('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  requestAccountDeleteCode: () =>
    request('/api/auth/account/delete-code', { method: 'POST' }),
  deleteAccount: (payload) =>
    request('/api/auth/account', {
      method: 'DELETE',
      body: JSON.stringify(
        typeof payload === 'string' ? { confirmation: payload } : payload || {}
      ),
    }),
  reportProblem: (payload) =>
    request('/api/support/report', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  forgotPassword: (email) =>
    request('/api/auth/forgot-password', {
      method: 'POST',
      public: true,
      body: JSON.stringify({ email }),
    }),
  verifyResetCode: (email, code) =>
    request('/api/auth/verify-reset-code', {
      method: 'POST',
      public: true,
      body: JSON.stringify({ email, code }),
    }),
  resetPassword: (email, code, newPassword) =>
    request('/api/auth/reset-password', {
      method: 'POST',
      public: true,
      body: JSON.stringify({ email, code, newPassword }),
    }),

  // Saved Course Codes / Classes
  getClasses: () => request('/api/classes'),
  createClass: (payload) =>
    request('/api/classes', { method: 'POST', body: JSON.stringify(payload) }),
  updateClass: (id, payload) =>
    request(`/api/classes/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteClass: (id) =>
    request(`/api/classes/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Sessions
  getSessions: (classId = '') =>
    request(`/api/sessions${classId ? `?classId=${encodeURIComponent(classId)}` : ''}`),
  createSession: (payload) =>
    request('/api/sessions', { method: 'POST', body: JSON.stringify(payload) }),
  getSession: (id) => request(`/api/sessions/${encodeURIComponent(id)}`),
  getSessionQr: (id) => request(`/api/sessions/${encodeURIComponent(id)}/qr`),
  updateSession: (id, payload) =>
    request(`/api/sessions/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteSession: (id) =>
    request(`/api/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  manualCheckIn: (sessionId, payload) =>
    request(`/api/sessions/${encodeURIComponent(sessionId)}/manual-checkin`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateRecord: (sessionId, recordId, payload) =>
    request(`/api/sessions/${encodeURIComponent(sessionId)}/records/${encodeURIComponent(recordId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  removeRecord: (sessionId, recordId) =>
    request(`/api/sessions/${encodeURIComponent(sessionId)}/records/${encodeURIComponent(recordId)}`, {
      method: 'DELETE',
    }),
  downloadSessionCsv: (sessionId) =>
    downloadCsv(
      `/api/sessions/${encodeURIComponent(sessionId)}/export.csv${buildQuery({ tz: getBrowserTimeZone() })}`,
      'attendance.csv'
    ),
  getStreamUrl: (sessionId) =>
    `/api/sessions/${encodeURIComponent(sessionId)}/stream`,

  // Reports & Bulk Export
  getReportSummary: (filters = {}) =>
    request(`/api/reports/summary${buildQuery(filters)}`),
  downloadReportSummaryCsv: (filters = {}) =>
    downloadCsv(
      `/api/reports/summary.csv${buildQuery({ ...filters, tz: getBrowserTimeZone() })}`,
      'attendance_summary.csv'
    ),
  downloadReportRecordsCsv: (filters = {}) =>
    downloadCsv(
      `/api/reports/records.csv${buildQuery({ ...filters, tz: getBrowserTimeZone() })}`,
      'attendance_register_bulk.csv'
    ),

  // Public Student QR Claim + Check-In
  claimQrScan: (payload) =>
    request('/api/public/claim', {
      method: 'POST',
      public: true,
      body: JSON.stringify(payload),
    }),
  studentCheckIn: (payload) =>
    request('/api/public/checkin', {
      method: 'POST',
      public: true,
      body: JSON.stringify(payload),
    }),
};
