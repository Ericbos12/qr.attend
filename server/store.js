/**
 * Data access layer for teachers, courses, sessions, attendance records, and billing.
 * Abstracts persistence over the active SQLite or PostgreSQL database connection.
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import { hashPassword, hashOtpCode, normalizeDeviceId, safeEqualStrings, sanitizeText, sanitizeMultilineText } from './auth.js';
import { initDatabase, getDb, getLegacyJsonPath } from './db.js';

const RESET_TTL_MS = 15 * 60 * 1000;
const SIGNUP_CODE_TTL_MS = 15 * 60 * 1000;
const SIGNUP_MAX_ATTEMPTS = 5;
const DELETE_OTP_TTL_MS = 10 * 60 * 1000;
const DELETE_OTP_MAX_ATTEMPTS = 5;
const CLEANUP_THROTTLE_MS = 5 * 60 * 1000;
let lastCleanupAtMs = 0;
export const FREE_TRIAL_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export function computeTeacherBilling(teacher, { isOwner = false, nowMs = Date.now() } = {}) {
  const trialEndsAt = teacher?.trialEndsAt || null;
  const subscriptionEndsAt = teacher?.subscriptionEndsAt || null;
  const subscriptionPlan = teacher?.subscriptionPlan || null;

  const trialEndMs = trialEndsAt ? Date.parse(trialEndsAt) : 0;
  const subEndMs = subscriptionEndsAt ? Date.parse(subscriptionEndsAt) : 0;

  if (isOwner) {
    return {
      status: 'owner',
      hasAccess: true,
      hasSemesterFeatures: true,
      trialEndsAt,
      subscriptionEndsAt,
      accessEndsAt: null,
      daysRemaining: null,
      planCode: 'owner',
      planName: 'Owner (Unlimited)',
    };
  }

  const hasValidSub = Number.isFinite(subEndMs) && subEndMs > nowMs;
  const hasValidTrial = Number.isFinite(trialEndMs) && trialEndMs > nowMs;

  if (hasValidSub) {
    const daysRemaining = Math.max(1, Math.ceil((subEndMs - nowMs) / DAY_MS));
    const planLabel =
      subscriptionPlan === 'semester'
        ? 'Semester Pass'
        : subscriptionPlan === 'monthly'
        ? 'Monthly Pass'
        : subscriptionPlan === 'complimentary'
        ? 'Complimentary Access'
        : 'Active Subscription';
    const hasSemesterFeatures =
      hasValidTrial ||
      subscriptionPlan === 'semester' ||
      subscriptionPlan === 'complimentary';
    return {
      status: 'active',
      hasAccess: true,
      hasSemesterFeatures,
      trialEndsAt,
      subscriptionEndsAt,
      accessEndsAt: subscriptionEndsAt,
      daysRemaining,
      planCode: subscriptionPlan || 'pro',
      planName: planLabel,
    };
  }

  if (hasValidTrial) {
    const daysRemaining = Math.max(1, Math.ceil((trialEndMs - nowMs) / DAY_MS));
    return {
      status: 'trialing',
      hasAccess: true,
      hasSemesterFeatures: true,
      trialEndsAt,
      subscriptionEndsAt,
      accessEndsAt: trialEndsAt,
      daysRemaining,
      planCode: 'trial',
      planName: '1-Month Free Trial',
    };
  }

  return {
    status: 'expired',
    hasAccess: false,
    hasSemesterFeatures: false,
    trialEndsAt,
    subscriptionEndsAt,
    accessEndsAt: subscriptionEndsAt || trialEndsAt,
    daysRemaining: 0,
    planCode: subscriptionPlan || 'trial',
    planName: 'Expired',
  };
}

function mapTeacher(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role || 'admin',
    passwordHash: row.password_hash,
    hasPassword: row.has_password === undefined || row.has_password === null ? true : Boolean(row.has_password),
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at || null,
    trialEndsAt: row.trial_ends_at || null,
    subscriptionEndsAt: row.subscription_ends_at || null,
    subscriptionPlan: row.subscription_plan || null,
  };
}

function mapPayment(row) {
  if (!row) return null;
  return {
    reference: row.reference,
    teacherId: row.teacher_id,
    planCode: row.plan_code,
    amountPesewas: Number(row.amount_pesewas) || 0,
    amountGhs: (Number(row.amount_pesewas) || 0) / 100,
    currency: row.currency || 'GHS',
    status: row.status || 'pending',
    channel: row.channel || '',
    paystackId: row.paystack_id || '',
    periodDays: Number(row.period_days) || 30,
    periodStart: row.period_start || null,
    periodEnd: row.period_end || null,
    createdAt: row.created_at,
    paidAt: row.paid_at || null,
  };
}

const lastSeenThrottle = new Map();
const LAST_SEEN_THROTTLE_MS = 30 * 1000;

function mapClass(row) {
  if (!row) return null;
  return {
    id: row.id,
    teacherId: row.teacher_id,
    code: row.code,
    name: row.name,
    room: row.room || '',
    createdAt: row.created_at,
  };
}

function mapSession(row) {
  if (!row) return null;
  const hasGeo = row.geo_lat !== null && row.geo_lat !== undefined && row.geo_lng !== null && row.geo_lng !== undefined;
  return {
    id: row.id,
    teacherId: row.teacher_id,
    classId: row.class_id,
    title: row.title,
    room: row.room || '',
    secret: row.secret,
    rotateIntervalSec: Number(row.rotate_interval_sec) || 8,
    preventDuplicateDevice: Boolean(row.prevent_duplicate_device),
    lateAfterMinutes: row.late_after_minutes !== null && row.late_after_minutes !== undefined
      ? Number(row.late_after_minutes)
      : null,
    geoLock: hasGeo
      ? {
          lat: Number(row.geo_lat),
          lng: Number(row.geo_lng),
          radiusMeters: Number(row.geo_radius_meters) || 75,
        }
      : null,
    status: row.status,
    startedAt: row.started_at,
    endedAt: row.ended_at || null,
  };
}

function mapRecord(row) {
  if (!row) return null;
  return {
    id: row.id,
    sessionId: row.session_id,
    studentId: row.student_id,
    studentName: row.student_name,
    status: row.status === 'late' ? 'late' : 'present',
    deviceId: row.device_id || '',
    deviceCookieId: row.device_cookie_id || '',
    clientIp: row.client_ip || '',
    method: row.method || 'qr',
    note: row.note || '',
    checkedInAt: row.checked_in_at,
  };
}

function hashResetCode(teacherId, code) {
  return hashOtpCode('reset', teacherId, code);
}

function generateResetCode() {
  return String(crypto.randomInt(100000, 1000000));
}

async function migrateLegacyJsonIfAvailable(db) {
  const legacyPath = getLegacyJsonPath();
  if (!fs.existsSync(legacyPath)) return false;

  try {
    const parsed = JSON.parse(fs.readFileSync(legacyPath, 'utf8'));
    const teachers = Array.isArray(parsed.teachers) ? parsed.teachers : [];
    const classes = Array.isArray(parsed.classes) ? parsed.classes : [];
    const sessions = Array.isArray(parsed.sessions) ? parsed.sessions : [];
    const records = Array.isArray(parsed.records) ? parsed.records : [];
    if (teachers.length === 0) return false;

    await db.transaction(async (tx) => {
      const realTeachers = teachers.filter((t) => t.id !== 'teacher_demo' && t.email !== 'demo@school.edu');
      const allowedTeacherIds = new Set(realTeachers.map((t) => t.id));
      for (const t of realTeachers) {
        await tx.execute(
          `INSERT INTO teachers (id, name, email, role, password_hash, created_at)
           VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
          [
            t.id,
            t.name || 'Instructor',
            String(t.email || '').trim().toLowerCase(),
            t.role || 'admin',
            t.passwordHash,
            t.createdAt || new Date().toISOString(),
          ]
        );
      }
      const allowedClassIds = new Set();
      for (const c of classes) {
        if (!allowedTeacherIds.has(c.teacherId)) continue;
        allowedClassIds.add(c.id);
        await tx.execute(
          `INSERT INTO classes (id, teacher_id, code, name, room, created_at)
           VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
          [
            c.id,
            c.teacherId,
            String(c.code || '').trim().toUpperCase(),
            String(c.name || '').trim(),
            String(c.room || '').trim(),
            c.createdAt || new Date().toISOString(),
          ]
        );
      }
      const allowedSessionIds = new Set();
      for (const s of sessions) {
        if (!allowedTeacherIds.has(s.teacherId) || !allowedClassIds.has(s.classId)) continue;
        allowedSessionIds.add(s.id);
        const secret = typeof s.secret === 'string' && s.secret.length >= 32
          ? s.secret
          : crypto.randomBytes(24).toString('hex');
        await tx.execute(
          `INSERT INTO sessions (
             id, teacher_id, class_id, title, room, secret, rotate_interval_sec,
             prevent_duplicate_device, late_after_minutes, geo_lat, geo_lng,
             geo_radius_meters, status, started_at, ended_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO NOTHING`,
          [
            s.id,
            s.teacherId,
            s.classId,
            s.title || 'Class Session',
            s.room || '',
            secret,
            Math.min(30, Math.max(3, Number(s.rotateIntervalSec) || 8)),
            s.preventDuplicateDevice === false ? 0 : 1,
            s.lateAfterMinutes ?? null,
            s.geoLock?.lat ?? null,
            s.geoLock?.lng ?? null,
            s.geoLock?.radiusMeters ?? null,
            s.status || 'ended',
            s.startedAt || new Date().toISOString(),
            s.endedAt || null,
          ]
        );
      }
      for (const r of records) {
        if (!allowedSessionIds.has(r.sessionId)) continue;
        const studentId = String(r.studentId || '').trim();
        await tx.execute(
          `INSERT INTO records (
             id, session_id, student_id, student_id_normalized, student_name,
             status, device_id, device_cookie_id, client_ip, method, note, checked_in_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT DO NOTHING`,
          [
            r.id,
            r.sessionId,
            studentId,
            studentId.toUpperCase(),
            String(r.studentName || '').trim(),
            r.status === 'late' ? 'late' : 'present',
            r.deviceId || '',
            r.deviceCookieId || '',
            '',
            r.method || 'qr',
            r.note || '',
            r.checkedInAt || new Date().toISOString(),
          ]
        );
      }
    });

    console.log(
      `[DB] Migrated legacy attendance.json (${teachers.length} teachers, ${classes.length} courses, ${sessions.length} sessions, ${records.length} records).`
    );
    return true;
  } catch (err) {
    console.warn('[DB] Legacy attendance.json migration skipped:', err.message);
    return false;
  }
}

let initStorePromise = null;

export async function initStore() {
  if (initStorePromise) return initStorePromise;
  initStorePromise = (async () => {
    const db = await initDatabase();
    const countRow = await db.queryOne(`SELECT COUNT(*) AS cnt FROM teachers`);
    const teacherCount = Number(countRow?.cnt || 0);

    if (
      teacherCount === 0 &&
      db.dialect === 'sqlite' &&
      process.env.NODE_ENV !== 'production' &&
      !(process.env.SQLITE_PATH || '').trim()
    ) {
      await migrateLegacyJsonIfAvailable(db);
    }
    return { dialect: db.dialect, dbPath: db.dbPath || null };
  })().catch((err) => {
    initStorePromise = null;
    throw err;
  });
  return initStorePromise;
}

export const store = {
  getDialect() {
    return getDb().dialect;
  },

  // ==========================================
  // TEACHER ADMINISTRATOR ACCOUNTS
  // ==========================================
  async findTeacherByEmail(email) {
    const row = await getDb().queryOne(
      `SELECT * FROM teachers WHERE LOWER(email) = LOWER(?)`,
      [String(email || '').trim()]
    );
    return mapTeacher(row);
  },

  async findTeacherById(id) {
    const row = await getDb().queryOne(`SELECT * FROM teachers WHERE id = ?`, [id]);
    return mapTeacher(row);
  },

  async createTeacher({ name, email, password, hasPassword = true }) {
    const nowMs = Date.now();
    const teacher = {
      id: `teacher_${crypto.randomBytes(6).toString('hex')}`,
      name: sanitizeText(name, 100) || 'Instructor',
      email: sanitizeText(email, 254).toLowerCase(),
      role: 'admin',
      passwordHash: hashPassword(password),
      hasPassword: Boolean(hasPassword),
      createdAt: new Date(nowMs).toISOString(),
      trialEndsAt: new Date(nowMs + FREE_TRIAL_DAYS * DAY_MS).toISOString(),
      subscriptionEndsAt: null,
      subscriptionPlan: null,
    };
    await getDb().execute(
      `INSERT INTO teachers (id, name, email, role, password_hash, has_password, created_at, trial_ends_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        teacher.id,
        teacher.name,
        teacher.email,
        teacher.role,
        teacher.passwordHash,
        teacher.hasPassword ? 1 : 0,
        teacher.createdAt,
        teacher.trialEndsAt,
      ]
    );
    return teacher;
  },

  async createEmailVerification({ name, email, password, signupNonce = '' }) {
    const normalizedEmail = sanitizeText(email, 254).toLowerCase();
    const cleanName = sanitizeText(name, 100);
    const passwordHash = hashPassword(password);
    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = hashOtpCode('signup', normalizedEmail, code);
    const cleanNonce = typeof signupNonce === 'string' && signupNonce.trim()
      ? signupNonce.trim().slice(0, 128)
      : crypto.randomBytes(16).toString('hex');
    const now = Date.now();
    const createdAt = new Date(now).toISOString();
    const expiresAt = new Date(now + SIGNUP_CODE_TTL_MS).toISOString();

    await getDb().execute(
      `DELETE FROM email_verifications WHERE expires_at < ?`,
      [createdAt]
    );

    await getDb().execute(
      `INSERT INTO email_verifications (email, name, password_hash, code_hash, signup_nonce, attempts, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)
       ON CONFLICT (email) DO UPDATE SET
         name = EXCLUDED.name,
         password_hash = EXCLUDED.password_hash,
         code_hash = EXCLUDED.code_hash,
         signup_nonce = EXCLUDED.signup_nonce,
         attempts = 0,
         expires_at = EXCLUDED.expires_at,
         created_at = EXCLUDED.created_at`,
      [normalizedEmail, cleanName, passwordHash, codeHash, cleanNonce, expiresAt, createdAt]
    );

    return { email: normalizedEmail, name: cleanName, code, signupNonce: cleanNonce, expiresAt };
  },

  async verifyEmailAndCreateTeacher({ email, code, signupNonce = '' }) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const cleanCode = String(code || '').replace(/\s+/g, '');
    if (!normalizedEmail || !/^\d{6}$/.test(cleanCode)) {
      return { ok: false, error: 'Please enter the 6-digit verification code sent to your email.' };
    }

    const db = getDb();
    return db.transaction(async (tx) => {
      const lockClause = tx.dialect === 'postgres' ? ' FOR UPDATE' : '';
      const row = await tx.queryOne(
        `SELECT * FROM email_verifications WHERE email = ?${lockClause}`,
        [normalizedEmail]
      );
      if (!row) {
        return { ok: false, error: 'No pending verification found for this email. Please request a new code.' };
      }

      if (Date.now() > Date.parse(row.expires_at)) {
        await tx.execute(`DELETE FROM email_verifications WHERE email = ?`, [normalizedEmail]);
        return { ok: false, error: 'Verification code has expired. Please request a new code.' };
      }

      if (row.signup_nonce) {
        const submittedNonce = typeof signupNonce === 'string' ? signupNonce.trim() : '';
        if (!submittedNonce || !safeEqualStrings(submittedNonce, String(row.signup_nonce))) {
          return {
            ok: false,
            error: 'Verification session changed or expired. Please request a new verification code in this browser.',
          };
        }
      }

      if (Number(row.attempts || 0) >= SIGNUP_MAX_ATTEMPTS) {
        await tx.execute(`DELETE FROM email_verifications WHERE email = ?`, [normalizedEmail]);
        return { ok: false, error: 'Too many incorrect attempts. Please request a new verification code.' };
      }

      const submittedHash = hashOtpCode('signup', normalizedEmail, cleanCode);
      const matches = safeEqualStrings(submittedHash, String(row.code_hash || ''));

      if (!matches) {
        const nextAttempts = Number(row.attempts || 0) + 1;
        if (nextAttempts >= SIGNUP_MAX_ATTEMPTS) {
          await tx.execute(`DELETE FROM email_verifications WHERE email = ?`, [normalizedEmail]);
          return {
            ok: false,
            error: 'Too many incorrect attempts. Please request a new verification code.',
          };
        }
        await tx.execute(
          `UPDATE email_verifications SET attempts = ? WHERE email = ?`,
          [nextAttempts, normalizedEmail]
        );
        const remaining = SIGNUP_MAX_ATTEMPTS - nextAttempts;
        return {
          ok: false,
          error: `Incorrect verification code. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining.`,
        };
      }

      const existing = await tx.queryOne(
        `SELECT id FROM teachers WHERE LOWER(email) = LOWER(?)`,
        [normalizedEmail]
      );
      if (existing) {
        await tx.execute(`DELETE FROM email_verifications WHERE email = ?`, [normalizedEmail]);
        return { ok: false, status: 409, error: 'An administrator account with this email already exists.' };
      }

      const nowMs = Date.now();
      const teacher = {
        id: `teacher_${crypto.randomBytes(6).toString('hex')}`,
        name: row.name,
        email: normalizedEmail,
        role: 'admin',
        passwordHash: row.password_hash,
        hasPassword: true,
        createdAt: new Date(nowMs).toISOString(),
        trialEndsAt: new Date(nowMs + FREE_TRIAL_DAYS * DAY_MS).toISOString(),
        subscriptionEndsAt: null,
        subscriptionPlan: null,
      };

      await tx.execute(
        `INSERT INTO teachers (id, name, email, role, password_hash, has_password, created_at, trial_ends_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          teacher.id,
          teacher.name,
          teacher.email,
          teacher.role,
          teacher.passwordHash,
          teacher.createdAt,
          teacher.trialEndsAt,
        ]
      );
      await tx.execute(`DELETE FROM email_verifications WHERE email = ?`, [normalizedEmail]);

      return { ok: true, teacher };
    });
  },

  async updateTeacherPassword(teacherId, newPassword) {
    const passwordHash = hashPassword(newPassword);
    const { changes } = await getDb().execute(
      `UPDATE teachers SET password_hash = ?, has_password = 1 WHERE id = ?`,
      [passwordHash, teacherId]
    );
    return changes > 0;
  },

  async deleteTeacher(teacherId, email = '') {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    let deleted = false;
    await getDb().transaction(async (tx) => {
      if (normalizedEmail) {
        await tx.execute(
          `DELETE FROM support_reports WHERE teacher_id = ? OR LOWER(sender_email) = LOWER(?)`,
          [teacherId, normalizedEmail]
        );
        await tx.execute(`DELETE FROM email_verifications WHERE email = ?`, [normalizedEmail]);
        await tx.execute(
          `DELETE FROM account_lockouts WHERE lock_key IN (?, ?, ?, ?)`,
          [normalizedEmail, `reset:${normalizedEmail}`, `del:${teacherId}`, `pwchange:${teacherId}`]
        );
      } else {
        await tx.execute(`DELETE FROM support_reports WHERE teacher_id = ?`, [teacherId]);
        await tx.execute(
          `DELETE FROM account_lockouts WHERE lock_key IN (?, ?)`,
          [`del:${teacherId}`, `pwchange:${teacherId}`]
        );
      }
      await tx.execute(`DELETE FROM teacher_sessions WHERE teacher_id = ?`, [teacherId]);
      await tx.execute(`DELETE FROM account_delete_otps WHERE teacher_id = ?`, [teacherId]);
      const res = await tx.execute(`DELETE FROM teachers WHERE id = ?`, [teacherId]);
      deleted = res.changes > 0;
    });
    return deleted;
  },

  async createSupportReport({ teacherId, senderName, senderEmail, category, subject, message }) {
    const report = {
      id: `rep_${crypto.randomBytes(6).toString('hex')}`,
      teacherId: teacherId || null,
      senderName: sanitizeText(senderName || 'Instructor', 100) || 'Instructor',
      senderEmail: sanitizeText(senderEmail || '', 254).toLowerCase(),
      category: sanitizeText(category || 'General', 60) || 'General',
      subject: sanitizeText(subject || '', 160),
      message: sanitizeMultilineText(message || '', 4000),
      createdAt: new Date().toISOString(),
    };
    await getDb().execute(
      `INSERT INTO support_reports (id, teacher_id, sender_name, sender_email, category, subject, message, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        report.id,
        report.teacherId,
        report.senderName,
        report.senderEmail,
        report.category,
        report.subject,
        report.message,
        report.createdAt,
      ]
    );
    return report;
  },

  async createPasswordResetToken(teacherId) {
    const code = generateResetCode();
    const tokenHash = hashResetCode(teacherId, code);
    const now = Date.now();
    const createdAt = new Date(now).toISOString();
    const expiresAt = new Date(now + RESET_TTL_MS).toISOString();

    await getDb().transaction(async (tx) => {
      await tx.execute(
        `DELETE FROM password_resets WHERE teacher_id = ? OR used_at IS NOT NULL OR expires_at < ?`,
        [teacherId, createdAt]
      );
      await tx.execute(
        `INSERT INTO password_resets (token_hash, teacher_id, expires_at, used_at, created_at)
         VALUES (?, ?, ?, NULL, ?)`,
        [tokenHash, teacherId, expiresAt, createdAt]
      );
    });

    return { code, expiresAt };
  },

  async verifyPasswordResetToken(email, code) {
    const teacher = await this.findTeacherByEmail(email);
    if (!teacher) {
      return { ok: false, error: 'Invalid or expired reset code.' };
    }
    const tokenHash = hashResetCode(teacher.id, code);
    const row = await getDb().queryOne(
      `SELECT * FROM password_resets WHERE token_hash = ? AND teacher_id = ?`,
      [tokenHash, teacher.id]
    );
    if (!row || row.used_at || Date.now() > Date.parse(row.expires_at)) {
      return { ok: false, error: 'Invalid or expired reset code.' };
    }
    return { ok: true, teacher };
  },

  async consumePasswordResetToken(email, code, newPassword) {
    const teacher = await this.findTeacherByEmail(email);
    if (!teacher) {
      return { ok: false, error: 'Invalid or expired reset code.' };
    }
    const tokenHash = hashResetCode(teacher.id, code);
    const nowIso = new Date().toISOString();

    return getDb().transaction(async (tx) => {
      const lockClause = tx.dialect === 'postgres' ? ' FOR UPDATE' : '';
      const row = await tx.queryOne(
        `SELECT * FROM password_resets WHERE token_hash = ? AND teacher_id = ?${lockClause}`,
        [tokenHash, teacher.id]
      );
      if (!row || row.used_at || Date.now() > Date.parse(row.expires_at)) {
        return { ok: false, error: 'Invalid or expired reset code.' };
      }

      const burnRes = await tx.execute(
        `UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND teacher_id = ? AND used_at IS NULL`,
        [nowIso, tokenHash, teacher.id]
      );
      if (burnRes.changes === 0) {
        return { ok: false, error: 'Invalid or expired reset code.' };
      }

      const newHash = hashPassword(newPassword);
      await tx.execute(
        `UPDATE teachers SET password_hash = ?, has_password = 1 WHERE id = ?`,
        [newHash, teacher.id]
      );
      await tx.execute(
        `DELETE FROM owner_gate_sessions WHERE teacher_id = ?`,
        [teacher.id]
      );
      await tx.execute(
        `DELETE FROM teacher_sessions WHERE teacher_id = ?`,
        [teacher.id]
      );

      return { ok: true, teacher };
    });
  },

  // ==========================================
  // SAVED COURSE CODES / CLASSES
  // ==========================================
  async getClassesByTeacher(teacherId) {
    const db = getDb();
    const classes = (
      await db.query(
        `SELECT * FROM classes WHERE teacher_id = ? ORDER BY created_at DESC`,
        [teacherId]
      )
    ).map(mapClass);

    if (classes.length === 0) return [];

    const sessions = await db.query(
      `SELECT s.id, s.class_id, s.status, s.started_at, COUNT(r.id) AS rec_count
       FROM sessions s
       LEFT JOIN records r ON r.session_id = s.id
       WHERE s.teacher_id = ?
       GROUP BY s.id, s.class_id, s.status, s.started_at
       ORDER BY s.started_at DESC`,
      [teacherId]
    );

    const byClass = new Map();
    for (const s of sessions) {
      if (!byClass.has(s.class_id)) {
        byClass.set(s.class_id, { sessionCount: 0, totalCheckIns: 0, activeSession: null });
      }
      const stat = byClass.get(s.class_id);
      stat.sessionCount += 1;
      stat.totalCheckIns += Number(s.rec_count || 0);
      if (!stat.activeSession && (s.status === 'active' || s.status === 'paused')) {
        stat.activeSession = { id: s.id, status: s.status };
      }
    }

    return classes.map((c) => {
      const stat = byClass.get(c.id);
      return {
        ...c,
        sessionCount: stat?.sessionCount || 0,
        totalCheckIns: stat?.totalCheckIns || 0,
        activeSessionId: stat?.activeSession?.id || null,
        activeSessionStatus: stat?.activeSession?.status || null,
      };
    });
  },

  async getClassById(id) {
    const row = await getDb().queryOne(`SELECT * FROM classes WHERE id = ?`, [id]);
    return mapClass(row);
  },

  async createClass({ teacherId, code, name, room }) {
    const cls = {
      id: `class_${crypto.randomBytes(6).toString('hex')}`,
      teacherId,
      code: sanitizeText(code, 24).toUpperCase(),
      name: sanitizeText(name, 120),
      room: sanitizeText(room || '', 80),
      createdAt: new Date().toISOString(),
    };
    await getDb().execute(
      `INSERT INTO classes (id, teacher_id, code, name, room, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [cls.id, cls.teacherId, cls.code, cls.name, cls.room, cls.createdAt]
    );
    return cls;
  },

  async updateClass(classId, { code, name, room }) {
    const existing = await this.getClassById(classId);
    if (!existing) return null;
    const cleanCode = code !== undefined ? sanitizeText(code, 24).toUpperCase() : '';
    const cleanName = name !== undefined ? sanitizeText(name, 120) : '';
    const nextCode = cleanCode || existing.code;
    const nextName = cleanName || existing.name;
    const nextRoom = room !== undefined ? sanitizeText(room, 80) : existing.room;

    await getDb().execute(
      `UPDATE classes SET code = ?, name = ?, room = ? WHERE id = ?`,
      [nextCode, nextName, nextRoom, classId]
    );
    return { ...existing, code: nextCode, name: nextName, room: nextRoom };
  },

  async deleteClass(classId) {
    await getDb().execute(`DELETE FROM classes WHERE id = ?`, [classId]);
  },

  // ==========================================
  // SESSIONS
  // ==========================================
  async getSessionsByTeacher(teacherId, classId = null) {
    const params = [teacherId];
    let classFilter = '';
    if (classId) {
      classFilter = 'AND s.class_id = ?';
      params.push(classId);
    }

    const rows = await getDb().query(
      `SELECT
         s.*,
         c.code AS class_code,
         c.name AS class_name,
         c.room AS class_room,
         COUNT(r.id) AS attendee_count,
         SUM(CASE WHEN r.status = 'late' THEN 1 ELSE 0 END) AS late_count
       FROM sessions s
       LEFT JOIN classes c ON c.id = s.class_id
       LEFT JOIN records r ON r.session_id = s.id
       WHERE s.teacher_id = ? ${classFilter}
       GROUP BY s.id, c.code, c.name, c.room
       ORDER BY s.started_at DESC`,
      params
    );

    return rows.map((row) => {
      const sess = mapSession(row);
      const attendeeCount = Number(row.attendee_count || 0);
      const lateCount = Number(row.late_count || 0);
      return {
        ...sess,
        className: row.class_name || 'Unknown Course',
        classCode: row.class_code || '',
        room: sess.room || row.class_room || '',
        attendeeCount,
        lateCount,
        presentCount: Math.max(0, attendeeCount - lateCount),
      };
    });
  },

  async getSessionById(id) {
    const row = await getDb().queryOne(`SELECT * FROM sessions WHERE id = ?`, [id]);
    return mapSession(row);
  },

  async createSession({
    teacherId,
    classId,
    title,
    room,
    rotateIntervalSec = 8,
    preventDuplicateDevice = true,
    lateAfterMinutes = null,
    geoLock = null,
  }) {
    const db = getDb();
    const cls = await this.getClassById(classId);
    const safeInterval = Math.min(30, Math.max(3, Number(rotateIntervalSec) || 8));

    const parsedLate = Number(lateAfterMinutes);
    const safeLateMinutes =
      lateAfterMinutes !== null &&
      lateAfterMinutes !== '' &&
      Number.isFinite(parsedLate) &&
      parsedLate >= 1 &&
      parsedLate <= 180
        ? Math.round(parsedLate)
        : null;

    const safeGeo =
      geoLock &&
      typeof geoLock.lat === 'number' &&
      typeof geoLock.lng === 'number' &&
      Number.isFinite(geoLock.lat) &&
      Number.isFinite(geoLock.lng) &&
      geoLock.lat >= -90 &&
      geoLock.lat <= 90 &&
      geoLock.lng >= -180 &&
      geoLock.lng <= 180
        ? {
            lat: geoLock.lat,
            lng: geoLock.lng,
            radiusMeters: Math.min(1000, Math.max(50, Math.round(Number(geoLock.radiusMeters) || 150))),
          }
        : null;

    const nowIso = new Date().toISOString();
    const session = {
      id: `sess_${crypto.randomBytes(5).toString('hex')}`,
      teacherId,
      classId,
      title: sanitizeText(title || '', 140) || `${cls?.code || 'Class'} Lecture`,
      room: sanitizeText(room || '', 80) || cls?.room || '',
      secret: crypto.randomBytes(24).toString('hex'),
      rotateIntervalSec: safeInterval,
      preventDuplicateDevice: Boolean(preventDuplicateDevice),
      lateAfterMinutes: safeLateMinutes,
      geoLock: safeGeo,
      status: 'active',
      startedAt: nowIso,
      endedAt: null,
    };

    await db.transaction(async (tx) => {
      await tx.execute(
        `UPDATE sessions SET status = 'ended', ended_at = ?
         WHERE class_id = ? AND status IN ('active', 'paused')`,
        [nowIso, classId]
      );
      await tx.execute(
        `INSERT INTO sessions (
           id, teacher_id, class_id, title, room, secret, rotate_interval_sec,
           prevent_duplicate_device, late_after_minutes, geo_lat, geo_lng,
           geo_radius_meters, status, started_at, ended_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          session.id,
          session.teacherId,
          session.classId,
          session.title,
          session.room,
          session.secret,
          session.rotateIntervalSec,
          session.preventDuplicateDevice ? 1 : 0,
          session.lateAfterMinutes,
          session.geoLock?.lat ?? null,
          session.geoLock?.lng ?? null,
          session.geoLock?.radiusMeters ?? null,
          session.status,
          session.startedAt,
          session.endedAt,
        ]
      );
    });

    return session;
  },

  async updateSession(id, updates) {
    const session = await this.getSessionById(id);
    if (!session) return null;

    let status = session.status;
    let endedAt = session.endedAt;
    if (updates.status !== undefined && ['active', 'paused', 'ended'].includes(updates.status)) {
      status = updates.status;
      if (status === 'ended' && !endedAt) {
        endedAt = new Date().toISOString();
      }
      if (status === 'active') {
        endedAt = null;
      }
    }

    const rotateIntervalSec =
      updates.rotateIntervalSec !== undefined
        ? Math.min(30, Math.max(3, Number(updates.rotateIntervalSec) || 8))
        : session.rotateIntervalSec;

    const preventDuplicateDevice =
      updates.preventDuplicateDevice !== undefined
        ? Boolean(updates.preventDuplicateDevice)
        : session.preventDuplicateDevice;

    let lateAfterMinutes = session.lateAfterMinutes;
    if (updates.lateAfterMinutes !== undefined) {
      const parsed = Number(updates.lateAfterMinutes);
      lateAfterMinutes =
        updates.lateAfterMinutes === null || updates.lateAfterMinutes === ''
          ? null
          : Number.isFinite(parsed) && parsed >= 1 && parsed <= 180
          ? Math.round(parsed)
          : session.lateAfterMinutes;
    }

    const cleanTitle = updates.title !== undefined ? sanitizeText(updates.title, 140) : '';
    const title = cleanTitle || session.title;

    let geoLock = session.geoLock;
    if (updates.geoLock !== undefined) {
      if (updates.geoLock === null) {
        geoLock = null;
      } else if (
        updates.geoLock &&
        typeof updates.geoLock.lat === 'number' &&
        typeof updates.geoLock.lng === 'number' &&
        Number.isFinite(updates.geoLock.lat) &&
        Number.isFinite(updates.geoLock.lng) &&
        updates.geoLock.lat >= -90 &&
        updates.geoLock.lat <= 90 &&
        updates.geoLock.lng >= -180 &&
        updates.geoLock.lng <= 180
      ) {
        geoLock = {
          lat: updates.geoLock.lat,
          lng: updates.geoLock.lng,
          radiusMeters: Math.min(1000, Math.max(50, Math.round(Number(updates.geoLock.radiusMeters) || 150))),
        };
      }
    }

    await getDb().execute(
      `UPDATE sessions
       SET status = ?, ended_at = ?, rotate_interval_sec = ?,
           prevent_duplicate_device = ?, late_after_minutes = ?, title = ?,
           geo_lat = ?, geo_lng = ?, geo_radius_meters = ?
       WHERE id = ?`,
      [
        status,
        endedAt,
        rotateIntervalSec,
        preventDuplicateDevice ? 1 : 0,
        lateAfterMinutes,
        title,
        geoLock?.lat ?? null,
        geoLock?.lng ?? null,
        geoLock?.radiusMeters ?? null,
        id,
      ]
    );

    return {
      ...session,
      status,
      endedAt,
      rotateIntervalSec,
      preventDuplicateDevice,
      lateAfterMinutes,
      title,
      geoLock,
    };
  },

  async deleteSession(id) {
    await getDb().execute(`DELETE FROM sessions WHERE id = ?`, [id]);
  },

  // ==========================================
  // ATTENDANCE RECORDS
  // ==========================================
  async getRecordsBySession(sessionId) {
    const rows = await getDb().query(
      `SELECT * FROM records WHERE session_id = ? ORDER BY checked_in_at DESC`,
      [sessionId]
    );
    return rows.map(mapRecord);
  },

  async findDeviceRecordInSession(sessionId, { deviceId = '', deviceCookieId = '' }) {
    const conditions = [];
    const params = [sessionId];

    const cleanDeviceId = normalizeDeviceId(deviceId);
    if (cleanDeviceId) {
      conditions.push('device_id = ?');
      params.push(cleanDeviceId);
    }
    if (deviceCookieId) {
      conditions.push('device_cookie_id = ?');
      params.push(deviceCookieId);
    }
    if (conditions.length === 0) return null;

    const row = await getDb().queryOne(
      `SELECT * FROM records
       WHERE session_id = ? AND method <> 'manual' AND (${conditions.join(' OR ')})
       LIMIT 1`,
      params
    );
    return mapRecord(row);
  },

  async addRecord({
    sessionId,
    studentId,
    studentName,
    deviceId = '',
    deviceCookieId = '',
    clientIp = '',
    method = 'qr',
    note = '',
    status = null,
    nowMs = Date.now(),
  }) {
    const db = getDb();
    const trimmedId = sanitizeText(studentId, 40);
    const normalizedId = trimmedId.toUpperCase();
    const cleanName = sanitizeText(studentName, 100);
    const cleanDeviceId = normalizeDeviceId(deviceId);
    const cleanNote = sanitizeText(note || '', 300);

    const existingStudent = await db.queryOne(
      `SELECT * FROM records WHERE session_id = ? AND student_id_normalized = ?`,
      [sessionId, normalizedId]
    );
    if (existingStudent) {
      return { error: 'ALREADY_CHECKED_IN', existing: mapRecord(existingStudent) };
    }

    const session = await this.getSessionById(sessionId);
    if (session?.preventDuplicateDevice && method !== 'manual') {
      const existingDevice = await this.findDeviceRecordInSession(sessionId, {
        deviceId,
        deviceCookieId,
      });
      if (existingDevice) {
        return { error: 'DEVICE_ALREADY_USED', existing: existingDevice };
      }
    }

    let computedStatus = status === 'late' || status === 'present' ? status : 'present';
    if (!status && session?.lateAfterMinutes && session.lateAfterMinutes > 0) {
      const startedMs = Date.parse(session.startedAt);
      if (Number.isFinite(startedMs) && nowMs - startedMs > session.lateAfterMinutes * 60 * 1000) {
        computedStatus = 'late';
      }
    }

    const record = {
      id: `rec_${crypto.randomBytes(6).toString('hex')}`,
      sessionId,
      studentId: trimmedId,
      studentName: cleanName,
      status: computedStatus,
      deviceId: cleanDeviceId,
      deviceCookieId: deviceCookieId || '',
      clientIp: clientIp || '',
      method,
      note: cleanNote,
      checkedInAt: new Date(nowMs).toISOString(),
    };

    try {
      await db.execute(
        `INSERT INTO records (
           id, session_id, student_id, student_id_normalized, student_name,
           status, device_id, device_cookie_id, client_ip, method, note, checked_in_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          record.id,
          record.sessionId,
          record.studentId,
          normalizedId,
          record.studentName,
          record.status,
          record.deviceId,
          record.deviceCookieId,
          record.clientIp,
          record.method,
          record.note,
          record.checkedInAt,
        ]
      );
    } catch (err) {
      // Handle race condition on UNIQUE(session_id, student_id_normalized)
      const dup = await db.queryOne(
        `SELECT * FROM records WHERE session_id = ? AND student_id_normalized = ?`,
        [sessionId, normalizedId]
      );
      if (dup) {
        return { error: 'ALREADY_CHECKED_IN', existing: mapRecord(dup) };
      }
      throw err;
    }

    return { record };
  },

  async updateRecord(recordId, sessionId, { status, note }) {
    const existing = await getDb().queryOne(
      `SELECT * FROM records WHERE id = ? AND session_id = ?`,
      [recordId, sessionId]
    );
    if (!existing) return null;

    const nextStatus =
      status === 'late' || status === 'present' ? status : existing.status || 'present';
    const nextNote = note !== undefined ? sanitizeText(note, 300) : existing.note || '';

    await getDb().execute(
      `UPDATE records SET status = ?, note = ? WHERE id = ? AND session_id = ?`,
      [nextStatus, nextNote, recordId, sessionId]
    );

    return mapRecord({ ...existing, status: nextStatus, note: nextNote });
  },

  async removeRecord(recordId, sessionId) {
    const { changes } = await getDb().execute(
      `DELETE FROM records WHERE id = ? AND session_id = ?`,
      [recordId, sessionId]
    );
    return changes > 0;
  },

  // ==========================================
  // REPORTS & BULK EXPORT AGGREGATION
  // ==========================================
  async getAttendanceReport(teacherId, { classId = null, from = null, to = null } = {}) {
    const db = getDb();
    const where = ['s.teacher_id = ?'];
    const params = [teacherId];

    if (classId) {
      where.push('s.class_id = ?');
      params.push(classId);
    }
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
      where.push('s.started_at >= ?');
      params.push(`${from}T00:00:00.000Z`);
    }
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
      where.push('s.started_at <= ?');
      params.push(`${to}T23:59:59.999Z`);
    }

    const whereSql = where.join(' AND ');

    const sessionRows = await db.query(
      `SELECT s.id, s.class_id, s.title, s.room, s.status, s.started_at, s.ended_at, s.late_after_minutes,
              c.code AS class_code, c.name AS class_name, c.room AS class_room
       FROM sessions s
       LEFT JOIN classes c ON c.id = s.class_id
       WHERE ${whereSql}
       ORDER BY s.started_at DESC`,
      params
    );

    const recordRows = await db.query(
      `SELECT r.id, r.session_id, r.student_id, r.student_id_normalized, r.student_name,
              r.status, r.method, r.note, r.checked_in_at,
              s.class_id, s.title AS session_title, s.room AS session_room, s.started_at AS session_started_at,
              c.code AS class_code, c.name AS class_name, c.room AS class_room
       FROM records r
       INNER JOIN sessions s ON s.id = r.session_id
       LEFT JOIN classes c ON c.id = s.class_id
       WHERE ${whereSql}
       ORDER BY s.started_at DESC, r.checked_in_at ASC`,
      params
    );

    const courseMap = new Map();
    for (const s of sessionRows) {
      if (!courseMap.has(s.class_id)) {
        courseMap.set(s.class_id, {
          classId: s.class_id,
          code: s.class_code || '',
          name: s.class_name || 'Course',
          room: s.class_room || '',
          sessionCount: 0,
          totalCheckIns: 0,
          presentCount: 0,
          lateCount: 0,
          studentSet: new Set(),
        });
      }
      courseMap.get(s.class_id).sessionCount += 1;
    }

    const studentMap = new Map();
    let presentCount = 0;
    let lateCount = 0;

    for (const r of recordRows) {
      const isLate = r.status === 'late';
      if (isLate) lateCount += 1;
      else presentCount += 1;

      const courseStat = courseMap.get(r.class_id);
      if (courseStat) {
        courseStat.totalCheckIns += 1;
        if (isLate) courseStat.lateCount += 1;
        else courseStat.presentCount += 1;
        courseStat.studentSet.add(r.student_id_normalized);
      }

      const key = r.student_id_normalized;
      if (!studentMap.has(key)) {
        studentMap.set(key, {
          studentId: r.student_id,
          studentName: r.student_name,
          coursesSet: new Set(),
          sessionsSet: new Set(),
          presentCount: 0,
          lateCount: 0,
          qrCount: 0,
          manualCount: 0,
          lastCheckedInAt: r.checked_in_at,
        });
      }
      const st = studentMap.get(key);
      st.sessionsSet.add(r.session_id);
      if (r.class_code) st.coursesSet.add(r.class_code);
      if (isLate) st.lateCount += 1;
      else st.presentCount += 1;
      if (r.method === 'qr') st.qrCount += 1;
      else st.manualCount += 1;
      if (r.checked_in_at > st.lastCheckedInAt) {
        st.lastCheckedInAt = r.checked_in_at;
        st.studentName = r.student_name;
      }
    }

    const totalSessions = sessionRows.length;
    const totalCheckIns = recordRows.length;
    const uniqueStudents = studentMap.size;
    const onTimeRate = totalCheckIns > 0 ? Math.round((presentCount / totalCheckIns) * 100) : 100;
    const avgPerSession = totalSessions > 0 ? Number((totalCheckIns / totalSessions).toFixed(1)) : 0;

    const courses = Array.from(courseMap.values())
      .map(({ studentSet, ...rest }) => ({
        ...rest,
        uniqueStudents: studentSet.size,
        avgPerSession:
          rest.sessionCount > 0 ? Number((rest.totalCheckIns / rest.sessionCount).toFixed(1)) : 0,
        onTimeRate:
          rest.totalCheckIns > 0 ? Math.round((rest.presentCount / rest.totalCheckIns) * 100) : 100,
      }))
      .sort((a, b) => b.totalCheckIns - a.totalCheckIns);

    const students = Array.from(studentMap.values())
      .map(({ coursesSet, sessionsSet, ...rest }) => {
        const sessionsAttended = sessionsSet.size;
        const attendanceRate =
          totalSessions > 0 ? Math.round((sessionsAttended / totalSessions) * 100) : 0;
        return {
          ...rest,
          courses: Array.from(coursesSet).sort(),
          sessionsAttended,
          totalSessions,
          attendanceRate,
        };
      })
      .sort((a, b) => b.sessionsAttended - a.sessionsAttended || a.studentName.localeCompare(b.studentName));

    const records = recordRows.map((r) => ({
      id: r.id,
      sessionId: r.session_id,
      sessionTitle: r.session_title,
      sessionStartedAt: r.session_started_at,
      classCode: r.class_code || '',
      className: r.class_name || '',
      room: r.session_room || r.class_room || '',
      studentId: r.student_id,
      studentName: r.student_name,
      status: r.status === 'late' ? 'late' : 'present',
      method: r.method || 'qr',
      note: r.note || '',
      checkedInAt: r.checked_in_at,
    }));

    return {
      summary: {
        totalSessions,
        totalCheckIns,
        uniqueStudents,
        presentCount,
        lateCount,
        onTimeRate,
        avgPerSession,
      },
      courses,
      students,
      records,
    };
  },

  // ==========================================
  // PRIVATE OWNER ACTIVE-USERS MONITOR
  // ==========================================
  async touchTeacherLastSeen(teacherId, { force = false } = {}) {
    if (!teacherId) return;
    const nowMs = Date.now();
    const prev = lastSeenThrottle.get(teacherId) || 0;
    if (!force && nowMs - prev < LAST_SEEN_THROTTLE_MS) return;
    lastSeenThrottle.set(teacherId, nowMs);
    const nowIso = new Date(nowMs).toISOString();
    try {
      await getDb().execute(
        `UPDATE teachers SET last_seen_at = ? WHERE id = ?`,
        [nowIso, teacherId]
      );
    } catch {
      // Non-fatal telemetry update
    }
  },

  async getOwnerPlatformMetrics({ ownerEmail = '' } = {}) {
    const db = getDb();
    const nowMs = Date.now();
    const onlineCutoffMs = nowMs - 5 * 60 * 1000; // 5 minutes
    const dayCutoffMs = nowMs - 24 * 60 * 60 * 1000; // 24 hours
    const weekCutoffMs = nowMs - 7 * 24 * 60 * 60 * 1000; // 7 days
    const onlineCutoffIso = new Date(onlineCutoffMs).toISOString();
    const dayCutoffIso = new Date(dayCutoffMs).toISOString();
    const cleanOwnerEmail = String(ownerEmail || '').trim().toLowerCase();

    const [
      teachers,
      courseStatsRows,
      sessionStatsRows,
      liveSessionRows,
      recordTotalsRow,
      checkInsByTeacherRows,
      paymentTotalsRow,
    ] = await Promise.all([
      db.query(
        `SELECT id, name, email, role, created_at, last_seen_at, trial_ends_at, subscription_ends_at, subscription_plan FROM teachers`
      ),
      db.query(`SELECT teacher_id, COUNT(*) AS cnt FROM classes GROUP BY teacher_id`),
      db.query(
        `SELECT teacher_id,
                COUNT(*) AS total_cnt,
                COALESCE(SUM(CASE WHEN status IN ('active', 'paused') THEN 1 ELSE 0 END), 0) AS live_cnt
         FROM sessions
         GROUP BY teacher_id`
      ),
      db.query(
        `SELECT s.id, s.title, s.status, s.room, s.started_at,
                c.code AS class_code, c.name AS class_name, c.room AS class_room,
                t.name AS teacher_name, t.email AS teacher_email,
                COUNT(r.id) AS attendee_count
         FROM sessions s
         LEFT JOIN classes c ON c.id = s.class_id
         LEFT JOIN teachers t ON t.id = s.teacher_id
         LEFT JOIN records r ON r.session_id = s.id
         WHERE s.status IN ('active', 'paused')
         GROUP BY s.id, s.title, s.status, s.room, s.started_at,
                  c.code, c.name, c.room, t.name, t.email
         ORDER BY s.started_at DESC`
      ),
      db.queryOne(
        `SELECT COUNT(*) AS total_cnt,
                COALESCE(SUM(CASE WHEN checked_in_at >= ? THEN 1 ELSE 0 END), 0) AS today_cnt,
                COALESCE(SUM(CASE WHEN checked_in_at >= ? THEN 1 ELSE 0 END), 0) AS last5_cnt
         FROM records`,
        [dayCutoffIso, onlineCutoffIso]
      ),
      db.query(
        `SELECT s.teacher_id, COUNT(r.id) AS cnt
         FROM records r
         INNER JOIN sessions s ON s.id = r.session_id
         GROUP BY s.teacher_id`
      ),
      db.queryOne(
        `SELECT COUNT(*) AS cnt, COALESCE(SUM(amount_pesewas), 0) AS total_pesewas
         FROM payments
         WHERE status = 'success'`
      ),
    ]);

    const coursesByTeacher = new Map();
    let totalCourses = 0;
    for (const row of courseStatsRows) {
      const cnt = Number(row.cnt || 0);
      coursesByTeacher.set(row.teacher_id, cnt);
      totalCourses += cnt;
    }

    const sessionsByTeacher = new Map();
    const liveSessionsByTeacher = new Map();
    let totalSessions = 0;
    for (const row of sessionStatsRows) {
      const cnt = Number(row.total_cnt || 0);
      const liveCnt = Number(row.live_cnt || 0);
      sessionsByTeacher.set(row.teacher_id, cnt);
      liveSessionsByTeacher.set(row.teacher_id, liveCnt);
      totalSessions += cnt;
    }

    const checkInsByTeacher = new Map();
    for (const row of checkInsByTeacherRows) {
      checkInsByTeacher.set(row.teacher_id, Number(row.cnt || 0));
    }

    const liveSessions = liveSessionRows.map((s) => ({
      id: s.id,
      title: s.title,
      status: s.status,
      room: s.room || s.class_room || '',
      startedAt: s.started_at,
      classCode: s.class_code || '',
      className: s.class_name || 'Course',
      teacherName: s.teacher_name || 'Instructor',
      teacherEmail: s.teacher_email || '',
      attendeeCount: Number(s.attendee_count || 0),
    }));

    const checkInsToday = Number(recordTotalsRow?.today_cnt || 0);
    const checkInsLast5Min = Number(recordTotalsRow?.last5_cnt || 0);
    const totalCheckIns = Number(recordTotalsRow?.total_cnt || 0);
    const successfulPaymentsCount = Number(paymentTotalsRow?.cnt || 0);
    const totalRevenuePesewas = Number(paymentTotalsRow?.total_pesewas || 0);

    let onlineNow = 0;
    let activeToday = 0;
    let activeWeek = 0;
    let newUsersWeek = 0;
    let activePaidCount = 0;
    let trialingCount = 0;
    let expiredCount = 0;

    const users = teachers.map((t) => {
      const lastSeenMs = t.last_seen_at ? Date.parse(t.last_seen_at) : 0;
      const createdMs = t.created_at ? Date.parse(t.created_at) : 0;
      const isOnline = lastSeenMs >= onlineCutoffMs;
      const isActiveToday = lastSeenMs >= dayCutoffMs;
      const isActiveWeek = lastSeenMs >= weekCutoffMs;
      const isOwnerUser = Boolean(cleanOwnerEmail && String(t.email || '').trim().toLowerCase() === cleanOwnerEmail);
      const billing = computeTeacherBilling(
        {
          trialEndsAt: t.trial_ends_at || null,
          subscriptionEndsAt: t.subscription_ends_at || null,
          subscriptionPlan: t.subscription_plan || null,
        },
        { isOwner: isOwnerUser, nowMs }
      );

      if (isOnline) onlineNow += 1;
      if (isActiveToday) activeToday += 1;
      if (isActiveWeek) activeWeek += 1;
      if (createdMs >= weekCutoffMs) newUsersWeek += 1;
      if (billing.status === 'active') activePaidCount += 1;
      else if (billing.status === 'trialing') trialingCount += 1;
      else if (billing.status === 'expired') expiredCount += 1;

      return {
        id: t.id,
        name: t.name,
        email: t.email,
        createdAt: t.created_at,
        lastSeenAt: t.last_seen_at || null,
        isOnline,
        activeToday: isActiveToday,
        activeWeek: isActiveWeek,
        coursesCount: coursesByTeacher.get(t.id) || 0,
        sessionsCount: sessionsByTeacher.get(t.id) || 0,
        liveSessionsCount: liveSessionsByTeacher.get(t.id) || 0,
        checkInsCount: checkInsByTeacher.get(t.id) || 0,
        billing,
      };
    });

    users.sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      const aTs = a.lastSeenAt ? Date.parse(a.lastSeenAt) : 0;
      const bTs = b.lastSeenAt ? Date.parse(b.lastSeenAt) : 0;
      if (bTs !== aTs) return bTs - aTs;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });

    return {
      summary: {
        totalUsers: teachers.length,
        onlineNow,
        activeToday,
        activeWeek,
        newUsersWeek,
        liveSessionsCount: liveSessions.length,
        totalCourses,
        totalSessions,
        checkInsToday,
        checkInsLast5Min,
        totalCheckIns,
        activePaidCount,
        trialingCount,
        expiredCount,
        successfulPaymentsCount,
        paidRevenueGhs: totalRevenuePesewas / 100,
      },
      liveSessions,
      users,
      generatedAt: new Date(nowMs).toISOString(),
    };
  },

  // ==========================================
  // DB-BACKED QR CLAIM TICKETS (SERVERLESS-SAFE)
  // ==========================================
  async createClaimTicket({ sessionId, deviceCookieId, deviceId = '' }) {
    if (
      typeof sessionId !== 'string' ||
      !sessionId ||
      typeof deviceCookieId !== 'string' ||
      !deviceCookieId
    ) {
      throw new Error('Invalid claim ticket configuration.');
    }

    const db = getDb();
    const now = Date.now();
    const ttlMs = 90 * 1000;
    const expiresAt = now + ttlMs;
    const cleanupCutoffIso = new Date(now - 60 * 1000).toISOString();

    await db.execute(`DELETE FROM claim_tickets WHERE expires_at < ?`, [cleanupCutoffIso]);

    const ticketId = `tkt_${crypto.randomBytes(16).toString('base64url')}`;
    const cleanDeviceId = normalizeDeviceId(deviceId);

    await db.execute(
      `INSERT INTO claim_tickets (
         ticket_id, session_id, device_cookie_id, device_id, created_at, expires_at, used_at
       ) VALUES (?, ?, ?, ?, ?, ?, NULL)`,
      [
        ticketId,
        sessionId,
        deviceCookieId,
        cleanDeviceId,
        new Date(now).toISOString(),
        new Date(expiresAt).toISOString(),
      ]
    );

    return {
      ticketId,
      sessionId,
      deviceCookieId,
      deviceId: cleanDeviceId,
      createdAt: now,
      expiresAt,
      used: false,
    };
  },

  async verifyClaimTicket({ ticketId, deviceCookieId, deviceId = '' }) {
    if (typeof ticketId !== 'string' || !/^tkt_[A-Za-z0-9_-]{22}$/.test(ticketId)) {
      return {
        valid: false,
        error: 'Missing classroom scan verification. Please scan the live QR code in class.',
        code: 'NO_TICKET',
      };
    }

    const db = getDb();
    const row = await db.queryOne(`SELECT * FROM claim_tickets WHERE ticket_id = ?`, [ticketId]);

    if (!row) {
      return {
        valid: false,
        error: 'Scan session expired. Please scan the live QR code on the screen again.',
        code: 'TICKET_EXPIRED',
      };
    }

    if (row.used_at) {
      return {
        valid: false,
        error: 'This QR scan has already been used.',
        code: 'TICKET_USED',
      };
    }

    const expiresMs = Date.parse(row.expires_at);
    if (!Number.isFinite(expiresMs) || Date.now() > expiresMs) {
      await db.execute(`DELETE FROM claim_tickets WHERE ticket_id = ?`, [ticketId]);
      return {
        valid: false,
        error: 'Check-in window timed out. Please scan the live QR code again.',
        code: 'TICKET_EXPIRED',
      };
    }

    if (typeof deviceCookieId !== 'string' || !deviceCookieId || row.device_cookie_id !== deviceCookieId) {
      return {
        valid: false,
        error: 'Device verification failed. Please scan the live QR code on your own device.',
        code: 'DEVICE_MISMATCH',
      };
    }

    if (row.device_id && normalizeDeviceId(deviceId) !== row.device_id) {
      return {
        valid: false,
        error: 'Device verification mismatch. Please scan the live QR code directly on your own phone.',
        code: 'DEVICE_MISMATCH',
      };
    }

    return {
      valid: true,
      ticket: {
        ticketId: row.ticket_id,
        sessionId: row.session_id,
        deviceCookieId: row.device_cookie_id,
        deviceId: row.device_id || '',
        createdAt: Date.parse(row.created_at),
        expiresAt: expiresMs,
        used: false,
      },
    };
  },

  async burnClaimTicket(ticketId) {
    if (typeof ticketId !== 'string' || !ticketId) return false;
    const { changes } = await getDb().execute(
      `UPDATE claim_tickets SET used_at = ? WHERE ticket_id = ? AND used_at IS NULL`,
      [new Date().toISOString(), ticketId]
    );
    return changes > 0;
  },

  async recordClaimTicketGeoFailure(ticketId, maxFailures = 2) {
    if (typeof ticketId !== 'string' || !ticketId) return { burned: true, failures: maxFailures };
    const db = getDb();
    await db.execute(
      `UPDATE claim_tickets SET geo_failures = geo_failures + 1 WHERE ticket_id = ? AND used_at IS NULL`,
      [ticketId]
    );
    const row = await db.queryOne(
      `SELECT geo_failures, used_at FROM claim_tickets WHERE ticket_id = ?`,
      [ticketId]
    );
    const failures = Number(row?.geo_failures || maxFailures);
    if (!row || row.used_at || failures >= maxFailures) {
      await db.execute(
        `UPDATE claim_tickets SET used_at = ? WHERE ticket_id = ? AND used_at IS NULL`,
        [new Date().toISOString(), ticketId]
      );
      return { burned: true, failures };
    }
    return { burned: false, failures };
  },

  // ==========================================
  // DB-BACKED OWNER 2FA OTP & GATE SESSIONS
  // ==========================================
  async getOwnerOtpState() {
    const row = await getDb().queryOne(`SELECT * FROM owner_otps WHERE id = ?`, ['singleton']);
    if (!row) return null;
    const expiresAt = row.expires_at ? Date.parse(row.expires_at) : 0;
    const lockedUntil = row.locked_until ? Date.parse(row.locked_until) : 0;
    return {
      codeHash: row.code_hash || '',
      attempts: Number(row.attempts) || 0,
      expiresAt: Number.isFinite(expiresAt) ? expiresAt : 0,
      lockedUntil: Number.isFinite(lockedUntil) ? lockedUntil : 0,
    };
  },

  async setOwnerOtp({ codeHash, expiresAtMs }) {
    const nowIso = new Date().toISOString();
    const expiresIso = new Date(expiresAtMs).toISOString();
    await getDb().execute(
      `INSERT INTO owner_otps (id, code_hash, attempts, expires_at, locked_until, updated_at)
       VALUES (?, ?, 0, ?, NULL, ?)
       ON CONFLICT (id) DO UPDATE SET
         code_hash = EXCLUDED.code_hash,
         attempts = 0,
         expires_at = EXCLUDED.expires_at,
         locked_until = NULL,
         updated_at = EXCLUDED.updated_at`,
      ['singleton', codeHash, expiresIso, nowIso]
    );
  },

  async clearOwnerOtp({ keepLock = true } = {}) {
    if (!keepLock) {
      await getDb().execute(`DELETE FROM owner_otps WHERE id = ?`, ['singleton']);
      return;
    }
    await getDb().execute(
      `UPDATE owner_otps SET code_hash = '', attempts = 0, expires_at = '', updated_at = ? WHERE id = ?`,
      [new Date().toISOString(), 'singleton']
    );
  },

  async recordOwnerOtpFailure({ maxAttempts = 5, lockoutMs = 15 * 60 * 1000 } = {}) {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    return getDb().transaction(async (tx) => {
      await tx.execute(
        `UPDATE owner_otps SET attempts = attempts + 1, updated_at = ? WHERE id = ?`,
        [nowIso, 'singleton']
      );
      const row = await tx.queryOne(`SELECT attempts FROM owner_otps WHERE id = ?`, ['singleton']);
      const nextAttempts = Number(row?.attempts || maxAttempts);
      if (nextAttempts >= maxAttempts) {
        const lockedUntilIso = new Date(now + lockoutMs).toISOString();
        await tx.execute(
          `UPDATE owner_otps
           SET code_hash = '', attempts = 0, expires_at = '', locked_until = ?, updated_at = ?
           WHERE id = ?`,
          [lockedUntilIso, nowIso, 'singleton']
        );
        return { locked: true, remaining: 0 };
      }
      return { locked: false, remaining: maxAttempts - nextAttempts };
    });
  },

  async createOwnerGateSession({ nonce, teacherId, pwv, expiresAtMs }) {
    const db = getDb();
    const nowIso = new Date().toISOString();
    await db.execute(`DELETE FROM owner_gate_sessions WHERE expires_at < ?`, [nowIso]);
    await db.execute(
      `INSERT INTO owner_gate_sessions (nonce, teacher_id, pwv, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [nonce, teacherId, pwv, new Date(expiresAtMs).toISOString(), nowIso]
    );
  },

  async getOwnerGateSession(nonce) {
    if (typeof nonce !== 'string' || !nonce) return null;
    const row = await getDb().queryOne(`SELECT * FROM owner_gate_sessions WHERE nonce = ?`, [nonce]);
    if (!row) return null;
    const expiresAt = Date.parse(row.expires_at);
    return {
      nonce: row.nonce,
      teacherId: row.teacher_id,
      pwv: row.pwv,
      expiresAt: Number.isFinite(expiresAt) ? expiresAt : 0,
    };
  },

  async deleteOwnerGateSession(nonce) {
    if (typeof nonce !== 'string' || !nonce) return;
    await getDb().execute(`DELETE FROM owner_gate_sessions WHERE nonce = ?`, [nonce]);
  },

  async deleteOwnerGateSessionsForTeacher(teacherId) {
    if (!teacherId) return;
    await getDb().execute(`DELETE FROM owner_gate_sessions WHERE teacher_id = ?`, [teacherId]);
  },

  // ==========================================
  // DB-BACKED BRUTE-FORCE ACCOUNT LOCKOUTS
  // ==========================================
  async checkAccountLockout(rawKey, maxFailures = 5) {
    const key = String(rawKey || '').trim().toLowerCase().slice(0, 300);
    if (!key) return null;
    const db = getDb();
    const row = await db.queryOne(`SELECT failures, reset_at FROM account_lockouts WHERE lock_key = ?`, [key]);
    if (!row) return null;
    const resetMs = Date.parse(row.reset_at);
    const now = Date.now();
    if (!Number.isFinite(resetMs) || now > resetMs) {
      await db.execute(`DELETE FROM account_lockouts WHERE lock_key = ?`, [key]);
      return null;
    }
    if (Number(row.failures || 0) >= maxFailures) {
      return Math.max(1, Math.ceil((resetMs - now) / 1000));
    }
    return null;
  },

  async recordAccountFailure(rawKey, windowMs = 15 * 60 * 1000) {
    const key = String(rawKey || '').trim().toLowerCase().slice(0, 300);
    if (!key) return;
    const db = getDb();
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const nextResetIso = new Date(now + windowMs).toISOString();

    await db.execute(
      `INSERT INTO account_lockouts (lock_key, failures, reset_at)
       VALUES (?, 1, ?)
       ON CONFLICT (lock_key) DO UPDATE SET
         failures = CASE WHEN account_lockouts.reset_at <= ? THEN 1 ELSE account_lockouts.failures + 1 END,
         reset_at = CASE WHEN account_lockouts.reset_at <= ? THEN ? ELSE account_lockouts.reset_at END`,
      [key, nextResetIso, nowIso, nowIso, nextResetIso]
    );
  },

  async clearAccountLockout(rawKey) {
    const key = String(rawKey || '').trim().toLowerCase().slice(0, 300);
    if (!key) return;
    await getDb().execute(`DELETE FROM account_lockouts WHERE lock_key = ?`, [key]);
  },

  // ==========================================
  // DB-BACKED REVOCABLE TEACHER SESSIONS
  // ==========================================
  async createTeacherSession({ teacherId, pwv, ttlMs = 7 * 24 * 60 * 60 * 1000 }) {
    const db = getDb();
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const expiresAt = now + ttlMs;
    const expiresIso = new Date(expiresAt).toISOString();
    const sessionId = `tsess_${crypto.randomBytes(24).toString('base64url')}`;

    await db.execute(
      `INSERT INTO teacher_sessions (session_id, teacher_id, pwv, created_at, expires_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [sessionId, teacherId, pwv, nowIso, expiresIso, nowIso]
    );
    this.cleanupExpiredTransientData().catch(() => {});
    return { sessionId, teacherId, pwv, expiresAt };
  },

  async getTeacherSession(sessionId) {
    if (typeof sessionId !== 'string' || !/^tsess_[A-Za-z0-9_-]{32}$/.test(sessionId)) {
      return null;
    }
    const row = await getDb().queryOne(
      `SELECT * FROM teacher_sessions WHERE session_id = ?`,
      [sessionId]
    );
    if (!row) return null;
    const expiresAt = Date.parse(row.expires_at);
    return {
      sessionId: row.session_id,
      teacherId: row.teacher_id,
      pwv: row.pwv,
      expiresAt: Number.isFinite(expiresAt) ? expiresAt : 0,
    };
  },

  async deleteTeacherSession(sessionId) {
    if (typeof sessionId !== 'string' || !sessionId) return;
    await getDb().execute(`DELETE FROM teacher_sessions WHERE session_id = ?`, [sessionId]);
  },

  async deleteTeacherSessionsForTeacher(teacherId) {
    if (!teacherId) return;
    await getDb().execute(`DELETE FROM teacher_sessions WHERE teacher_id = ?`, [teacherId]);
  },

  // ==========================================
  // ACCOUNT DELETION 2FA OTP
  // ==========================================
  async setAccountDeleteOtp(teacherId) {
    const code = generateResetCode();
    const codeHash = hashOtpCode('delete-account', teacherId, code);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const expiresIso = new Date(now + DELETE_OTP_TTL_MS).toISOString();
    await getDb().execute(
      `INSERT INTO account_delete_otps (teacher_id, code_hash, attempts, expires_at, created_at)
       VALUES (?, ?, 0, ?, ?)
       ON CONFLICT (teacher_id) DO UPDATE SET
         code_hash = EXCLUDED.code_hash,
         attempts = 0,
         expires_at = EXCLUDED.expires_at,
         created_at = EXCLUDED.created_at`,
      [teacherId, codeHash, expiresIso, nowIso]
    );
    return { code, expiresAt: expiresIso };
  },

  async verifyAndConsumeAccountDeleteOtp(teacherId, code) {
    const cleanCode = String(code || '').replace(/\D/g, '').trim();
    if (cleanCode.length !== 6) {
      return { ok: false, error: 'Enter the 6-digit confirmation code sent to your email.' };
    }
    const db = getDb();
    return db.transaction(async (tx) => {
      const lockClause = tx.dialect === 'postgres' ? ' FOR UPDATE' : '';
      const row = await tx.queryOne(
        `SELECT * FROM account_delete_otps WHERE teacher_id = ?${lockClause}`,
        [teacherId]
      );
      if (!row) {
        return { ok: false, error: 'No deletion code found. Please request a fresh code.' };
      }
      if (Date.now() > Date.parse(row.expires_at)) {
        await tx.execute(`DELETE FROM account_delete_otps WHERE teacher_id = ?`, [teacherId]);
        return { ok: false, error: 'Deletion code expired. Please request a new code.' };
      }
      if (Number(row.attempts || 0) >= DELETE_OTP_MAX_ATTEMPTS) {
        await tx.execute(`DELETE FROM account_delete_otps WHERE teacher_id = ?`, [teacherId]);
        return { ok: false, error: 'Too many invalid attempts. Please request a new code.' };
      }
      const candidateHash = hashOtpCode('delete-account', teacherId, cleanCode);
      if (!safeEqualStrings(candidateHash, String(row.code_hash || ''))) {
        const attempts = Number(row.attempts || 0) + 1;
        if (attempts >= DELETE_OTP_MAX_ATTEMPTS) {
          await tx.execute(`DELETE FROM account_delete_otps WHERE teacher_id = ?`, [teacherId]);
          return { ok: false, error: 'Too many invalid attempts. Please request a new code.' };
        }
        await tx.execute(
          `UPDATE account_delete_otps SET attempts = ? WHERE teacher_id = ?`,
          [attempts, teacherId]
        );
        const remaining = DELETE_OTP_MAX_ATTEMPTS - attempts;
        return {
          ok: false,
          error: `Invalid deletion code. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} left.`,
        };
      }
      await tx.execute(`DELETE FROM account_delete_otps WHERE teacher_id = ?`, [teacherId]);
      return { ok: true };
    });
  },

  // ==========================================
  // DB-BACKED ATOMIC RATE LIMITER (SERVERLESS-SAFE)
  // ==========================================
  async consumeRateLimit(rawKey, { windowMs, maxRequests }) {
    const key = String(rawKey || '').trim().toLowerCase().slice(0, 260);
    if (!key) return { allowed: true, count: 0, retryAfterSec: 0 };
    const db = getDb();
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const nextResetIso = new Date(now + windowMs).toISOString();

    await db.execute(
      `INSERT INTO rate_limits (rate_key, count, reset_at)
       VALUES (?, 1, ?)
       ON CONFLICT (rate_key) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= ? THEN ? ELSE rate_limits.reset_at END`,
      [key, nextResetIso, nowIso, nowIso, nextResetIso]
    );
    const row = await db.queryOne(
      `SELECT count, reset_at FROM rate_limits WHERE rate_key = ?`,
      [key]
    );
    const count = Number(row?.count || 1);
    const resetMs = row?.reset_at ? Date.parse(row.reset_at) : now + windowMs;
    const retryAfterSec = Math.max(1, Math.ceil((resetMs - now) / 1000));
    return {
      allowed: count <= maxRequests,
      count,
      retryAfterSec,
    };
  },

  // ==========================================
  // TRANSIENT DATA CLEANUP & SECURITY AUDIT LOGS
  // ==========================================
  async cleanupExpiredTransientData({ force = false } = {}) {
    const now = Date.now();
    if (!force && now - lastCleanupAtMs < CLEANUP_THROTTLE_MS) return;
    lastCleanupAtMs = now;
    const nowIso = new Date(now).toISOString();
    const db = getDb();
    try {
      await Promise.all([
        db.execute(`DELETE FROM email_verifications WHERE expires_at < ?`, [nowIso]),
        db.execute(`DELETE FROM password_resets WHERE expires_at < ? OR used_at IS NOT NULL`, [nowIso]),
        db.execute(`DELETE FROM account_lockouts WHERE reset_at < ?`, [nowIso]),
        db.execute(`DELETE FROM claim_tickets WHERE expires_at < ?`, [nowIso]),
        db.execute(`DELETE FROM teacher_sessions WHERE expires_at < ?`, [nowIso]),
        db.execute(`DELETE FROM owner_gate_sessions WHERE expires_at < ?`, [nowIso]),
        db.execute(`DELETE FROM account_delete_otps WHERE expires_at < ?`, [nowIso]),
        db.execute(`DELETE FROM rate_limits WHERE reset_at < ?`, [nowIso]),
      ]);
    } catch {
      // Non-fatal background maintenance
    }
  },

  async writeAuditLog({ actorId = null, action, targetId = null, metadata = {} }) {
    try {
      const id = `aud_${crypto.randomBytes(8).toString('hex')}`;
      const cleanAction = sanitizeText(action, 80);
      const safeMeta = JSON.stringify(metadata || {}).slice(0, 1000);
      await getDb().execute(
        `INSERT INTO audit_logs (id, actor_id, action, target_id, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, actorId, cleanAction, targetId, safeMeta, new Date().toISOString()]
      );
    } catch {
      // Non-fatal audit insert
    }
  },

  // ==========================================
  // PAYMENTS & SUBSCRIPTIONS (PAYSTACK / GHS)
  // ==========================================
  async createPendingPayment({
    reference,
    teacherId,
    planCode,
    amountPesewas,
    currency = 'GHS',
    periodDays = 30,
  }) {
    const createdAt = new Date().toISOString();
    await getDb().execute(
      `INSERT INTO payments (
         reference, teacher_id, plan_code, amount_pesewas, currency, status,
         channel, paystack_id, period_days, created_at
       ) VALUES (?, ?, ?, ?, ?, 'pending', '', '', ?, ?)`,
      [reference, teacherId, planCode, amountPesewas, currency, periodDays, createdAt]
    );
    const row = await getDb().queryOne(`SELECT * FROM payments WHERE reference = ?`, [reference]);
    return mapPayment(row);
  },

  async getPaymentByReference(reference) {
    if (typeof reference !== 'string' || !reference.trim()) return null;
    const row = await getDb().queryOne(`SELECT * FROM payments WHERE reference = ?`, [
      reference.trim(),
    ]);
    return mapPayment(row);
  },

  async getPaymentsByTeacher(teacherId, limit = 25) {
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 25));
    const rows = await getDb().query(
      `SELECT * FROM payments WHERE teacher_id = ? ORDER BY created_at DESC LIMIT ?`,
      [teacherId, safeLimit]
    );
    return rows.map(mapPayment);
  },

  async markPaymentFailed(reference) {
    if (typeof reference !== 'string' || !reference.trim()) return false;
    const { changes } = await getDb().execute(
      `UPDATE payments SET status = 'failed' WHERE reference = ? AND status = 'pending'`,
      [reference.trim()]
    );
    return changes > 0;
  },

  async completePaymentAndExtendSubscription({
    reference,
    channel = '',
    paystackId = '',
    paidAt = null,
  }) {
    const cleanRef = String(reference || '').trim();
    if (!cleanRef) return { ok: false, error: 'Missing payment reference.' };

    return getDb().transaction(async (tx) => {
      const payRow = await tx.queryOne(`SELECT * FROM payments WHERE reference = ?`, [cleanRef]);
      if (!payRow) {
        return { ok: false, error: 'Payment reference not found.' };
      }

      if (payRow.status === 'success') {
        const teacherRow = await tx.queryOne(`SELECT * FROM teachers WHERE id = ?`, [
          payRow.teacher_id,
        ]);
        return {
          ok: true,
          alreadyProcessed: true,
          payment: mapPayment(payRow),
          teacher: mapTeacher(teacherRow),
        };
      }

      const teacherRow = await tx.queryOne(`SELECT * FROM teachers WHERE id = ?`, [
        payRow.teacher_id,
      ]);
      if (!teacherRow) {
        return { ok: false, error: 'Account not found for payment.' };
      }

      const nowMs = Date.now();
      const existingSubMs = teacherRow.subscription_ends_at
        ? Date.parse(teacherRow.subscription_ends_at)
        : 0;
      const existingTrialMs = teacherRow.trial_ends_at ? Date.parse(teacherRow.trial_ends_at) : 0;
      const baseMs = Math.max(
        nowMs,
        Number.isFinite(existingSubMs) ? existingSubMs : 0,
        Number.isFinite(existingTrialMs) ? existingTrialMs : 0
      );
      const periodDays = Math.max(1, Number(payRow.period_days) || 30);
      const periodStartIso = new Date(baseMs).toISOString();
      const periodEndIso = new Date(baseMs + periodDays * DAY_MS).toISOString();
      const paidIso = paidAt || new Date(nowMs).toISOString();

      const updateRes = await tx.execute(
        `UPDATE payments
         SET status = 'success',
             channel = ?,
             paystack_id = ?,
             period_start = ?,
             period_end = ?,
             paid_at = ?
         WHERE reference = ? AND status != 'success'`,
        [
          sanitizeText(channel || '', 40),
          sanitizeText(String(paystackId || ''), 80),
          periodStartIso,
          periodEndIso,
          paidIso,
          cleanRef,
        ]
      );

      if (updateRes.changes === 0) {
        const refreshedPay = await tx.queryOne(`SELECT * FROM payments WHERE reference = ?`, [
          cleanRef,
        ]);
        return {
          ok: true,
          alreadyProcessed: true,
          payment: mapPayment(refreshedPay),
          teacher: mapTeacher(teacherRow),
        };
      }

      const hasActiveHigherTier =
        Number.isFinite(existingSubMs) &&
        existingSubMs > nowMs &&
        (teacherRow.subscription_plan === 'semester' ||
          teacherRow.subscription_plan === 'complimentary');
      const nextPlanCode =
        hasActiveHigherTier && payRow.plan_code === 'monthly'
          ? teacherRow.subscription_plan
          : payRow.plan_code;

      await tx.execute(
        `UPDATE teachers
         SET subscription_ends_at = ?, subscription_plan = ?
         WHERE id = ?`,
        [periodEndIso, nextPlanCode, teacherRow.id]
      );

      const [updatedPay, updatedTeacher] = await Promise.all([
        tx.queryOne(`SELECT * FROM payments WHERE reference = ?`, [cleanRef]),
        tx.queryOne(`SELECT * FROM teachers WHERE id = ?`, [teacherRow.id]),
      ]);

      return {
        ok: true,
        alreadyProcessed: false,
        payment: mapPayment(updatedPay),
        teacher: mapTeacher(updatedTeacher),
      };
    });
  },

  async grantTeacherSubscriptionDays(teacherId, days = 30, planCode = 'complimentary') {
    const safeDays = Math.min(3650, Math.max(1, Math.round(Number(days) || 30)));
    return getDb().transaction(async (tx) => {
      const teacherRow = await tx.queryOne(`SELECT * FROM teachers WHERE id = ?`, [teacherId]);
      if (!teacherRow) return null;
      const nowMs = Date.now();
      const existingSubMs = teacherRow.subscription_ends_at
        ? Date.parse(teacherRow.subscription_ends_at)
        : 0;
      const existingTrialMs = teacherRow.trial_ends_at ? Date.parse(teacherRow.trial_ends_at) : 0;
      const baseMs = Math.max(
        nowMs,
        Number.isFinite(existingSubMs) ? existingSubMs : 0,
        Number.isFinite(existingTrialMs) ? existingTrialMs : 0
      );
      const nextEndsIso = new Date(baseMs + safeDays * DAY_MS).toISOString();
      await tx.execute(
        `UPDATE teachers SET subscription_ends_at = ?, subscription_plan = ? WHERE id = ?`,
        [nextEndsIso, sanitizeText(planCode, 40) || 'complimentary', teacherId]
      );
      const updated = await tx.queryOne(`SELECT * FROM teachers WHERE id = ?`, [teacherId]);
      return mapTeacher(updated);
    });
  },
};
