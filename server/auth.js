
/**
 * Authentication, password hashing, OTP verification, and session token helpers.
 * Requires ATTENDLOOP_SECRET (or legacy ATTENDQR_SECRET) of at least 32 bytes.
 */
import crypto from 'node:crypto';

// ============================================================
// 1. AUTHENTICATION CONFIGURATION
// ============================================================

const AUTH_SECRET = process.env.ATTENDLOOP_SECRET || process.env.ATTENDQR_SECRET;

if (
  typeof AUTH_SECRET !== 'string' ||
  Buffer.byteLength(AUTH_SECRET, 'utf8') < 32
) {
  throw new Error(
    'Security configuration error: ATTENDLOOP_SECRET (or ATTENDQR_SECRET) must contain at least 32 bytes of securely generated random data.'
  );
}

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const PREVIOUS_SLICE_GRACE_MS = 2500;

const PASSWORD_KEY_LENGTH = 64;
const MAX_PASSWORD_LENGTH = 128;

const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password12', 'password123', 'password1234', 'passw0rd',
  'p@ssword', 'p@ssw0rd', 'p@ssword1', 'p@ssword123', 'qwerty', 'qwerty123',
  'qwertyuiop', '123456', '1234567', '12345678', '123456789', '1234567890',
  '111111', '11111111', '000000', '00000000', 'admin', 'admin123', 'admin1234',
  'administrator', 'welcome', 'welcome1', 'welcome123', 'letmein', 'letmein123',
  'iloveyou', 'sunshine', 'princess', 'football', 'baseball', 'dragon', 'monkey',
  'shadow', 'master', 'abc123', 'abc12345', 'abcd1234', 'test1234', 'testing123',
  'changeme', 'changeme1', 'trustno1', 'starwars', 'superman', 'batman',
  'attendqr', 'attendqr123', 'attendloop', 'attendloop123', 'ricloop', 'ricloop123', 'attendance', 'attendance1', 'classroom', 'university',
  'college', 'school123', 'teacher', 'teacher123', 'lecturer', 'student123',
  'professor', 'ghana123', 'accra123', 'kumasi123', 'secret123', 'default123',
]);

function normalizeLeet(str) {
  return str
    .toLowerCase()
    .replace(/[@4]/g, 'a')
    .replace(/[3]/g, 'e')
    .replace(/[1!|]/g, 'i')
    .replace(/[0]/g, 'o')
    .replace(/[$5]/g, 's')
    .replace(/[7]/g, 't')
    .replace(/[^a-z0-9]/g, '');
}

export function validateStrongPassword(password, email = '') {
  if (typeof password !== 'string' || password.length < 10 || password.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, error: 'Password must be between 10 and 128 characters.' };
  }
  const lower = password.toLowerCase().trim();
  const compact = lower.replace(/[^a-z0-9]/g, '');
  const deleet = normalizeLeet(lower);
  if (
    COMMON_PASSWORDS.has(lower) ||
    COMMON_PASSWORDS.has(compact) ||
    COMMON_PASSWORDS.has(deleet) ||
    /^(.)\1{5,}$/.test(lower) ||
    /(012345|123456|234567|345678|456789|abcdef|qwerty|asdfgh|zxcvbn)/i.test(lower)
  ) {
    return { ok: false, error: 'That password is too common. Choose a stronger, unique password.' };
  }
  for (const bad of COMMON_PASSWORDS) {
    if (bad.length >= 6 && (compact.includes(bad) || deleet.includes(bad))) {
      return { ok: false, error: 'That password is too common. Choose a stronger, unique password.' };
    }
  }
  const localPart = String(email || '').split('@')[0]?.toLowerCase().replace(/[^a-z0-9]/g, '') || '';
  if (localPart.length >= 4 && compact.includes(localPart)) {
    return { ok: false, error: 'Password should not contain your email address.' };
  }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9\s]/.test(password)) {
    return {
      ok: false,
      error: 'Password must include uppercase, lowercase, a number, and a symbol.',
    };
  }
  return { ok: true };
}

// ============================================================
// 2. INPUT SANITIZATION & CONSTANT-TIME HELPERS
// ============================================================

export const VALID_DEVICE_ID_RE = /^dev_[A-Za-z0-9_-]{12,64}$/;

export function normalizeDeviceId(deviceId) {
  if (typeof deviceId !== 'string') return '';
  const trimmed = deviceId.trim();
  return VALID_DEVICE_ID_RE.test(trimmed) ? trimmed : '';
}

export function sanitizeText(value, maxLength = 200) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\x00-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeMultilineText(value, maxLength = 4000) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/\r\n/g, '\n')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function safeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getPasswordVersion(passwordHash) {
  if (typeof passwordHash !== 'string' || !passwordHash) return '';
  return crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(`pwv:${passwordHash}`)
    .digest('base64url')
    .slice(0, 16);
}

/**
 * Keyed, domain-separated HMAC-SHA256 for short-lived numeric OTPs.
 * Prevents offline brute-force of 6-digit codes if database rows or backups leak,
 * and binds every code hash to its specific purpose and account scope.
 */
export function hashOtpCode(purpose, scopeKey, code) {
  const cleanPurpose = String(purpose || '').trim().toLowerCase();
  const cleanScope = String(scopeKey || '').trim().toLowerCase();
  const cleanCode = String(code || '').replace(/\D/g, '');
  return crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(`otp:v2:${cleanPurpose}:${cleanScope}:${cleanCode}`)
    .digest('hex');
}

// ============================================================
// 3. PASSWORD HASHING
// ============================================================

export function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error('A valid password (up to 128 characters) is required.');
  }

  const salt = crypto.randomBytes(16).toString('hex');

  const hash = crypto
    .scryptSync(password, salt, PASSWORD_KEY_LENGTH)
    .toString('hex');

  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (
    typeof password !== 'string' ||
    password.length === 0 ||
    password.length > MAX_PASSWORD_LENGTH ||
    typeof stored !== 'string'
  ) {
    return false;
  }

  const parts = stored.split(':');

  if (parts.length !== 2) return false;

  const [salt, key] = parts;

  if (
    !/^[a-f0-9]{32}$/i.test(salt) ||
    !/^[a-f0-9]{128}$/i.test(key)
  ) {
    return false;
  }

  try {
    const derived = crypto.scryptSync(
      password,
      salt,
      PASSWORD_KEY_LENGTH
    );

    const keyBuf = Buffer.from(key, 'hex');

    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

// ============================================================
// 4. AUTHENTICATION TOKEN GENERATION
// ============================================================

export function signAuthToken(payload) {
  if (
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  ) {
    throw new Error('Invalid authentication token payload.');
  }

  const now = Date.now();

  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      iat: now,
      exp: now + TOKEN_TTL_MS,
    })
  ).toString('base64url');

  const signature = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(body)
    .digest('base64url');

  return `${body}.${signature}`;
}

// ============================================================
// 5. AUTHENTICATION TOKEN VERIFICATION
// ============================================================

export function verifyAuthToken(token) {
  if (
    typeof token !== 'string' ||
    token.length > 8192
  ) {
    return null;
  }

  const parts = token.split('.');

  if (parts.length !== 2) return null;

  const [body, signature] = parts;

  if (!body || !signature) return null;

  const expectedSignature = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(body)
    .digest();

  let receivedSignature;

  try {
    receivedSignature = Buffer.from(
      signature,
      'base64url'
    );
  } catch {
    return null;
  }

  if (
    receivedSignature.length !== expectedSignature.length ||
    receivedSignature.toString('base64url') !== signature ||
    !crypto.timingSafeEqual(
      receivedSignature,
      expectedSignature
    )
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8')
    );

    const now = Date.now();

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      !Number.isSafeInteger(parsed.iat) ||
      !Number.isSafeInteger(parsed.exp) ||
      parsed.iat <= 0 ||
      parsed.exp <= parsed.iat ||
      parsed.iat > now + 60000 ||
      parsed.exp <= now
    ) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

// ============================================================
// 6. COOKIE PARSING
// ============================================================

export function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const result = {};

  if (!header) return result;

  for (const part of header.split(';')) {
    const idx = part.indexOf('=');

    if (idx === -1) continue;

    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();

    if (!key) continue;

    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }

  return result;
}

// ============================================================
// 7. COOKIE SIGNING
// ============================================================

export function signCookieValue(value) {
  if (typeof value !== 'string' || !value) {
    throw new Error('Invalid cookie value.');
  }

  const signature = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(value)
    .digest('base64url');

  return `${value}.${signature}`;
}

export function verifyCookieValue(signed) {
  if (
    typeof signed !== 'string' ||
    signed.length > 4096
  ) {
    return null;
  }

  const dot = signed.lastIndexOf('.');

  if (dot <= 0) return null;

  const value = signed.slice(0, dot);
  const signature = signed.slice(dot + 1);

  if (!value || !signature) return null;

  const expected = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(value)
    .digest();

  const received = Buffer.from(signature, 'base64url');

  if (
    received.length !== expected.length ||
    received.toString('base64url') !== signature ||
    !crypto.timingSafeEqual(received, expected)
  ) {
    return null;
  }

  return value;
}

// ============================================================
// 8. ROTATING QR TOKEN GENERATION
// ============================================================

export function getSessionQrToken(session, nowMs = Date.now()) {
  if (
    !session ||
    typeof session.id !== 'string' ||
    typeof session.secret !== 'string' ||
    session.secret.length < 32 ||
    !Number.isFinite(nowMs)
  ) {
    throw new Error('Invalid QR session configuration.');
  }

  const rawInterval = Number(session.rotateIntervalSec);

  const intervalSec =
    rawInterval >= 3 && rawInterval <= 30
      ? rawInterval
      : 5;

  const intervalMs = intervalSec * 1000;

  const slice = Math.floor(nowMs / intervalMs);

  const hmac = crypto
    .createHmac('sha256', session.secret)
    .update(`${session.id}:${slice}:qr-v2`)
    .digest('base64url');

  const token = hmac.slice(0, 18);

  const expiresAt = (slice + 1) * intervalMs;

  return {
    token,
    slice,
    intervalSec,
    expiresAt,
    remainingMs: Math.max(0, expiresAt - nowMs),
    serverTime: nowMs,
  };
}

// ============================================================
// 9. QR TOKEN VALIDATION
// ============================================================

export function validateSessionToken(
  session,
  token,
  nowMs = Date.now()
) {
  if (
    !session ||
    typeof session.id !== 'string' ||
    typeof session.secret !== 'string' ||
    session.secret.length < 32 ||
    !Number.isFinite(nowMs)
  ) {
    return {
      valid: false,
      reason: 'INVALID_SESSION',
    };
  }

  const normalizedToken =
    typeof token === 'string' ? token.trim() : '';

  if (!normalizedToken) {
    return {
      valid: false,
      reason: 'MISSING_TOKEN',
    };
  }

  if (!/^[A-Za-z0-9_-]{18}$/.test(normalizedToken)) {
    return {
      valid: false,
      reason: 'EXPIRED_OR_INVALID_TOKEN',
    };
  }

  const rawInterval = Number(session.rotateIntervalSec);

  const intervalSec =
    rawInterval >= 3 && rawInterval <= 30
      ? rawInterval
      : 5;

  const intervalMs = intervalSec * 1000;

  const currentSlice = Math.floor(nowMs / intervalMs);

  const elapsed =
    nowMs - currentSlice * intervalMs;

  const slicesToCheck = [currentSlice];

  if (
    elapsed <= PREVIOUS_SLICE_GRACE_MS &&
    currentSlice > 0
  ) {
    slicesToCheck.push(currentSlice - 1);
  }

  const received = Buffer.from(normalizedToken);

  for (const slice of slicesToCheck) {
    const refTime = slice * intervalMs + 10;

    const expected = getSessionQrToken(session, refTime);

    const expectedBuffer = Buffer.from(expected.token);

    if (
      received.length === expectedBuffer.length &&
      crypto.timingSafeEqual(received, expectedBuffer)
    ) {
      return {
        valid: true,
        method: 'qr',
        slice,
      };
    }
  }

  return {
    valid: false,
    reason: 'EXPIRED_OR_INVALID_TOKEN',
  };
}
