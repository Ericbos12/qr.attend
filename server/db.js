/**
 * Database bootstrap and schema management.
 * Supports PostgreSQL (via DATABASE_URL) and local SQLite fallback.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = path.join(__dirname, 'data');
const DEFAULT_SQLITE_PATH = path.join(DEFAULT_DATA_DIR, 'attendqr.db');

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS teachers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL DEFAULT 'admin',
    password_hash TEXT NOT NULL,
    has_password INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    last_seen_at TEXT,
    trial_ends_at TEXT,
    subscription_ends_at TEXT,
    subscription_plan TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS password_resets (
    token_hash TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS email_verifications (
    email TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    signup_nonce TEXT NOT NULL DEFAULT '',
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS support_reports (
    id TEXT PRIMARY KEY,
    teacher_id TEXT,
    sender_name TEXT NOT NULL,
    sender_email TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'General',
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS classes (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    room TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    room TEXT NOT NULL DEFAULT '',
    secret TEXT NOT NULL,
    rotate_interval_sec INTEGER NOT NULL DEFAULT 8,
    prevent_duplicate_device INTEGER NOT NULL DEFAULT 1,
    late_after_minutes INTEGER,
    geo_lat DOUBLE PRECISION,
    geo_lng DOUBLE PRECISION,
    geo_radius_meters INTEGER,
    status TEXT NOT NULL DEFAULT 'active',
    started_at TEXT NOT NULL,
    ended_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS records (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    student_id_normalized TEXT NOT NULL,
    student_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'present',
    device_id TEXT NOT NULL DEFAULT '',
    device_cookie_id TEXT NOT NULL DEFAULT '',
    client_ip TEXT NOT NULL DEFAULT '',
    method TEXT NOT NULL DEFAULT 'qr',
    note TEXT NOT NULL DEFAULT '',
    checked_in_at TEXT NOT NULL,
    UNIQUE(session_id, student_id_normalized)
  )`,
  `CREATE TABLE IF NOT EXISTS claim_tickets (
    ticket_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    device_cookie_id TEXT NOT NULL,
    device_id TEXT NOT NULL DEFAULT '',
    geo_failures INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS owner_otps (
    id TEXT PRIMARY KEY,
    code_hash TEXT NOT NULL DEFAULT '',
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL DEFAULT '',
    locked_until TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS owner_gate_sessions (
    nonce TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    pwv TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS account_lockouts (
    lock_key TEXT PRIMARY KEY,
    failures INTEGER NOT NULL DEFAULT 0,
    reset_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS payments (
    reference TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    plan_code TEXT NOT NULL,
    amount_pesewas INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'GHS',
    status TEXT NOT NULL DEFAULT 'pending',
    channel TEXT NOT NULL DEFAULT '',
    paystack_id TEXT NOT NULL DEFAULT '',
    period_days INTEGER NOT NULL,
    period_start TEXT,
    period_end TEXT,
    created_at TEXT NOT NULL,
    paid_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS teacher_sessions (
    session_id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    pwv TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    last_seen_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS account_delete_otps (
    teacher_id TEXT PRIMARY KEY REFERENCES teachers(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    rate_key TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0,
    reset_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT,
    action TEXT NOT NULL,
    target_id TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_classes_teacher ON classes(teacher_id)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_teacher_started ON sessions(teacher_id, started_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_class ON sessions(class_id)`,
  `CREATE INDEX IF NOT EXISTS idx_records_session_time ON records(session_id, checked_in_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_records_session_device ON records(session_id, device_cookie_id)`,
  `CREATE INDEX IF NOT EXISTS idx_password_resets_teacher ON password_resets(teacher_id)`,
  `CREATE INDEX IF NOT EXISTS idx_claim_tickets_expires ON claim_tickets(expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_owner_gate_teacher ON owner_gate_sessions(teacher_id)`,
  `CREATE INDEX IF NOT EXISTS idx_payments_teacher_created ON payments(teacher_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_teacher_sessions_teacher ON teacher_sessions(teacher_id)`,
  `CREATE INDEX IF NOT EXISTS idx_teacher_sessions_expires ON teacher_sessions(expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON rate_limits(reset_at)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC)`,
];

function convertPlaceholdersToPg(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function normalizeRow(row) {
  return row ? { ...row } : null;
}

class SqliteAdapter {
  constructor(dbPath) {
    this.dialect = 'sqlite';
    this.dbPath = dbPath;
    this.conn = null;
    this._txChain = Promise.resolve();
  }

  async init() {
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    const { DatabaseSync } = await import('node:sqlite');
    this.conn = new DatabaseSync(this.dbPath);
    this.conn.exec('PRAGMA journal_mode = WAL');
    this.conn.exec('PRAGMA foreign_keys = ON');
    this.conn.exec('PRAGMA busy_timeout = 5000');

    for (const stmt of SCHEMA_STATEMENTS) {
      this.conn.exec(stmt);
    }

    // Safe additive migration for existing SQLite databases
    const teacherCols = this.conn.prepare('PRAGMA table_info(teachers)').all();
    const colNames = new Set(teacherCols.map((c) => c.name));
    if (!colNames.has('last_seen_at')) {
      this.conn.exec('ALTER TABLE teachers ADD COLUMN last_seen_at TEXT');
    }
    if (!colNames.has('trial_ends_at')) {
      this.conn.exec('ALTER TABLE teachers ADD COLUMN trial_ends_at TEXT');
    }
    if (!colNames.has('subscription_ends_at')) {
      this.conn.exec('ALTER TABLE teachers ADD COLUMN subscription_ends_at TEXT');
    }
    if (!colNames.has('subscription_plan')) {
      this.conn.exec('ALTER TABLE teachers ADD COLUMN subscription_plan TEXT');
    }
    if (!colNames.has('has_password')) {
      this.conn.exec('ALTER TABLE teachers ADD COLUMN has_password INTEGER NOT NULL DEFAULT 1');
    }
    const ticketCols = this.conn.prepare('PRAGMA table_info(claim_tickets)').all();
    const ticketColNames = new Set(ticketCols.map((c) => c.name));
    if (!ticketColNames.has('geo_failures')) {
      this.conn.exec('ALTER TABLE claim_tickets ADD COLUMN geo_failures INTEGER NOT NULL DEFAULT 0');
    }
    const emailVerifCols = this.conn.prepare('PRAGMA table_info(email_verifications)').all();
    const emailVerifColNames = new Set(emailVerifCols.map((c) => c.name));
    if (!emailVerifColNames.has('signup_nonce')) {
      this.conn.exec("ALTER TABLE email_verifications ADD COLUMN signup_nonce TEXT NOT NULL DEFAULT ''");
    }
    const defaultTrialEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    this.conn
      .prepare('UPDATE teachers SET trial_ends_at = ? WHERE trial_ends_at IS NULL')
      .run(defaultTrialEnd);
  }

  async query(sql, params = []) {
    const stmt = this.conn.prepare(sql);
    const rows = stmt.all(...params);
    return rows.map((r) => ({ ...r }));
  }

  async queryOne(sql, params = []) {
    const stmt = this.conn.prepare(sql);
    return normalizeRow(stmt.get(...params));
  }

  async execute(sql, params = []) {
    const stmt = this.conn.prepare(sql);
    const result = stmt.run(...params);
    return { changes: Number(result.changes || 0) };
  }

  async transaction(fn) {
    const run = async () => {
      this.conn.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(this);
        this.conn.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          this.conn.exec('ROLLBACK');
        } catch {}
        throw err;
      }
    };
    const next = this._txChain.then(run, run);
    this._txChain = next.catch(() => {});
    return next;
  }

  async close() {
    if (this.conn) {
      this.conn.close();
      this.conn = null;
    }
  }
}

class PostgresAdapter {
  constructor(connectionString, unpooledConnectionString = '') {
    this.dialect = 'postgres';
    this.connectionString = connectionString;
    this.unpooledConnectionString = unpooledConnectionString;
    this.pool = null;
  }

  async init() {
    const pgMod = await import('pg');
    const Pool = pgMod.default?.Pool || pgMod.Pool;
    const Client = pgMod.default?.Client || pgMod.Client;
    let isLocalhost = false;
    try {
      const parsedHost = new URL(this.connectionString).hostname.toLowerCase();
      isLocalhost = parsedHost === 'localhost' || parsedHost === '127.0.0.1' || parsedHost === '::1';
    } catch {
      isLocalhost = false;
    }
    const disableSsl = process.env.DATABASE_SSL === 'false' || isLocalhost;
    const rejectUnauthorized = process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false';
    const sslConfig = disableSsl ? false : { rejectUnauthorized };
    const isServerless = Boolean(process.env.VERCEL);

    this.pool = new Pool({
      connectionString: this.connectionString,
      ssl: sslConfig,
      max: isServerless ? 3 : 10,
      idleTimeoutMillis: isServerless ? 10000 : 30000,
      connectionTimeoutMillis: 20000,
    });

    // Vercel Fluid compute best practice: attach pool so idle connections release cleanly before suspend
    if (isServerless) {
      try {
        const vercelFn = await import('@vercel/functions');
        if (typeof vercelFn.attachDatabasePool === 'function') {
          vercelFn.attachDatabasePool(this.pool);
        }
      } catch {
        // Optional when running outside Vercel Fluid compute
      }
    }

    // Neon best practice: run schema DDL over the direct (unpooled) connection when provided
    const useDirectForSchema =
      Boolean(this.unpooledConnectionString) &&
      this.unpooledConnectionString !== this.connectionString;

    const defaultTrialEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const pgTeacherMigrations = [
      'ALTER TABLE teachers ADD COLUMN IF NOT EXISTS last_seen_at TEXT',
      'ALTER TABLE teachers ADD COLUMN IF NOT EXISTS trial_ends_at TEXT',
      'ALTER TABLE teachers ADD COLUMN IF NOT EXISTS subscription_ends_at TEXT',
      'ALTER TABLE teachers ADD COLUMN IF NOT EXISTS subscription_plan TEXT',
      'ALTER TABLE teachers ADD COLUMN IF NOT EXISTS has_password INTEGER NOT NULL DEFAULT 1',
      'ALTER TABLE claim_tickets ADD COLUMN IF NOT EXISTS geo_failures INTEGER NOT NULL DEFAULT 0',
      "ALTER TABLE email_verifications ADD COLUMN IF NOT EXISTS signup_nonce TEXT NOT NULL DEFAULT ''",
    ];

    if (useDirectForSchema) {
      const ddlClient = new Client({
        connectionString: this.unpooledConnectionString,
        ssl: sslConfig,
        connectionTimeoutMillis: 20000,
      });
      await ddlClient.connect();
      try {
        for (const stmt of SCHEMA_STATEMENTS) {
          await ddlClient.query(stmt);
        }
        for (const stmt of pgTeacherMigrations) {
          await ddlClient.query(stmt);
        }
        await ddlClient.query(
          'UPDATE teachers SET trial_ends_at = $1 WHERE trial_ends_at IS NULL',
          [defaultTrialEnd]
        );
      } finally {
        await ddlClient.end();
      }
    } else {
      for (const stmt of SCHEMA_STATEMENTS) {
        await this.pool.query(stmt);
      }
      for (const stmt of pgTeacherMigrations) {
        await this.pool.query(stmt);
      }
      await this.pool.query(
        'UPDATE teachers SET trial_ends_at = $1 WHERE trial_ends_at IS NULL',
        [defaultTrialEnd]
      );
    }
  }

  async query(sql, params = []) {
    const res = await this.pool.query(convertPlaceholdersToPg(sql), params);
    return res.rows;
  }

  async queryOne(sql, params = []) {
    const rows = await this.query(sql, params);
    return rows[0] || null;
  }

  async execute(sql, params = []) {
    const res = await this.pool.query(convertPlaceholdersToPg(sql), params);
    return { changes: Number(res.rowCount || 0) };
  }

  async transaction(fn) {
    const client = await this.pool.connect();
    const tx = {
      dialect: 'postgres',
      query: async (sql, params = []) => {
        const res = await client.query(convertPlaceholdersToPg(sql), params);
        return res.rows;
      },
      queryOne: async (sql, params = []) => {
        const res = await client.query(convertPlaceholdersToPg(sql), params);
        return res.rows[0] || null;
      },
      execute: async (sql, params = []) => {
        const res = await client.query(convertPlaceholdersToPg(sql), params);
        return { changes: Number(res.rowCount || 0) };
      },
    };
    try {
      await client.query('BEGIN');
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {}
      throw err;
    } finally {
      client.release();
    }
  }

  async close() {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}

let dbInstance = null;
let initPromise = null;

export async function initDatabase() {
  if (dbInstance) return dbInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const databaseUrl = (process.env.DATABASE_URL || '').trim();
    if (!databaseUrl && process.env.VERCEL) {
      throw new Error(
        'DATABASE_URL is required when running on Vercel. Connect a Neon PostgreSQL database and set DATABASE_URL in Vercel Environment Variables.'
      );
    }
    let adapter;
    if (databaseUrl) {
      const unpooledUrl = (process.env.DATABASE_URL_UNPOOLED || '').trim();
      adapter = new PostgresAdapter(databaseUrl, unpooledUrl);
    } else {
      const sqlitePath = (process.env.SQLITE_PATH || '').trim() || DEFAULT_SQLITE_PATH;
      adapter = new SqliteAdapter(sqlitePath);
    }
    await adapter.init();
    dbInstance = adapter;
    return dbInstance;
  })().catch((err) => {
    initPromise = null;
    throw err;
  });

  return initPromise;
}

export function getDb() {
  if (!dbInstance) {
    throw new Error('Database has not been initialized. Call initDatabase() first.');
  }
  return dbInstance;
}

export function getLegacyJsonPath() {
  return path.join(DEFAULT_DATA_DIR, 'attendance.json');
}
