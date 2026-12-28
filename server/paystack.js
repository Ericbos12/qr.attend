/**
 * Paystack billing plans, transaction initialization, and webhook signature verification.
 */
import crypto from 'node:crypto';

const PAYSTACK_API_BASE = 'https://api.paystack.co';
const PAYSTACK_TIMEOUT_MS = 15000;

function parsePositiveNumber(raw, fallback) {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function getPaystackSecretKey() {
  return String(process.env.PAYSTACK_SECRET_KEY || '').trim();
}

export function isPaystackConfigured() {
  const key = getPaystackSecretKey();
  return key.startsWith('sk_live_') || key.startsWith('sk_test_');
}

export function getPaystackMode() {
  const key = getPaystackSecretKey();
  if (key.startsWith('sk_live_')) return 'live';
  if (key.startsWith('sk_test_')) return 'test';
  return 'unconfigured';
}

export function getBillingPlans() {
  const monthlyGhs = Math.round(parsePositiveNumber(process.env.PAYSTACK_MONTHLY_GHS, 50) * 100) / 100;
  const semesterGhs = Math.round(parsePositiveNumber(process.env.PAYSTACK_SEMESTER_GHS, 200) * 100) / 100;

  return [
    {
      code: 'monthly',
      name: 'Monthly Pass',
      summary: 'For day-to-day classroom attendance.',
      currency: 'GHS',
      symbol: 'GH₵',
      amountGhs: monthlyGhs,
      amountPesewas: Math.round(monthlyGhs * 100),
      periodDays: 30,
      periodLabel: '30 days',
      savingsGhs: 0,
      includesHeader: 'Includes',
      features: [
        'Unlimited courses and live attendance sessions',
        'Auto-rotating QR codes (3–30s refresh) to block screenshots',
        'One-device-per-session lock to stop duplicate check-ins',
        'Live projector view with automatic Present & Late tracking',
        'Manual student check-in and attendance record editing',
        'Single-session CSV & PDF attendance export',
      ],
    },
    {
      code: 'semester',
      name: 'Semester Pass',
      summary: 'Full-term coverage with classroom geofencing and semester analytics.',
      currency: 'GHS',
      symbol: 'GH₵',
      amountGhs: semesterGhs,
      amountPesewas: Math.round(semesterGhs * 100),
      periodDays: 150,
      periodLabel: '5 months (150 days)',
      savingsGhs: Math.max(0, Math.round((monthlyGhs * 5 - semesterGhs) * 100) / 100),
      includesHeader: 'Everything in Monthly Pass, plus',
      features: [
        '5 full months of uninterrupted coverage in one payment',
        'Classroom GPS geofencing to verify in-room presence',
        'Cross-session Attendance Reports & student rate analytics',
        'Bulk semester CSV & official PDF summary reports',
        'Priority support for course and session issues',
      ],
    },
  ];
}

export function getPlanByCode(planCode) {
  const clean = String(planCode || '').trim().toLowerCase();
  return getBillingPlans().find((p) => p.code === clean) || null;
}

export function generatePaymentReference() {
  const rand = crypto.randomBytes(8).toString('hex').toUpperCase();
  return `AQR_${Date.now().toString(36).toUpperCase()}_${rand}`;
}

async function paystackRequest(endpoint, { method = 'GET', body = null } = {}) {
  const secretKey = getPaystackSecretKey();
  if (!isPaystackConfigured()) {
    const err = new Error(
      'Online payments are temporarily unavailable. Please try again later or contact support.'
    );
    err.code = 'PAYSTACK_NOT_CONFIGURED';
    err.status = 503;
    throw err;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PAYSTACK_TIMEOUT_MS);

  try {
    const res = await fetch(`${PAYSTACK_API_BASE}${endpoint}`, {
      method,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.status) {
      const err = new Error(
        data?.message || `Paystack request failed (${res.status}). Please try again.`
      );
      err.code = 'PAYSTACK_API_ERROR';
      err.status = 502;
      throw err;
    }
    return data.data;
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error('Paystack took too long to respond. Please try again.');
      timeoutErr.code = 'PAYSTACK_TIMEOUT';
      timeoutErr.status = 504;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export async function initializePaystackTransaction({
  email,
  amountPesewas,
  currency = 'GHS',
  reference,
  callbackUrl,
  metadata = {},
}) {
  const data = await paystackRequest('/transaction/initialize', {
    method: 'POST',
    body: {
      email,
      amount: Math.round(Number(amountPesewas)),
      currency,
      reference,
      callback_url: callbackUrl,
      channels: ['mobile_money', 'card', 'bank', 'ussd'],
      metadata,
    },
  });

  if (!data?.authorization_url) {
    const err = new Error('Paystack did not return a checkout URL.');
    err.code = 'PAYSTACK_API_ERROR';
    err.status = 502;
    throw err;
  }

  return {
    authorizationUrl: data.authorization_url,
    accessCode: data.access_code || '',
    reference: data.reference || reference,
  };
}

export async function verifyPaystackTransaction(reference) {
  const cleanRef = String(reference || '').trim();
  if (!cleanRef) {
    const err = new Error('Payment reference is required.');
    err.status = 400;
    throw err;
  }
  return paystackRequest(`/transaction/verify/${encodeURIComponent(cleanRef)}`, {
    method: 'GET',
  });
}

export function verifyPaystackWebhookSignature(rawBody, signatureHeader) {
  const secretKey = getPaystackSecretKey();
  if (!isPaystackConfigured() || !rawBody || typeof signatureHeader !== 'string') {
    return false;
  }
  const cleanSig = signatureHeader.trim().toLowerCase();
  if (!/^[0-9a-f]{128}$/.test(cleanSig)) {
    return false;
  }
  const expected = crypto
    .createHmac('sha512', secretKey)
    .update(rawBody)
    .digest('hex');

  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(cleanSig, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
