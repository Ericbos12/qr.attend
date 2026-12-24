import { Resend } from 'resend';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9._-]{8,128}$/;

// Per-warm-instance IP rate limiter (5 inquiries per 15 minutes)
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 5;
const rateBuckets = new Map();

function getClientIp(req) {
  const vercelFwd = req.headers?.['x-vercel-forwarded-for'];
  const realIp = req.headers?.['x-real-ip'];
  const fwd = req.headers?.['x-forwarded-for'];
  const raw =
    (typeof vercelFwd === 'string' && vercelFwd.split(',')[0]) ||
    (typeof realIp === 'string' && realIp) ||
    (typeof fwd === 'string' && fwd.split(',')[0]) ||
    req.socket?.remoteAddress ||
    'unknown';
  return String(raw).trim().replace(/^::ffff:/, '');
}

function consumeRateLimit(ip) {
  const now = Date.now();
  let entry = rateBuckets.get(ip);
  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + RATE_WINDOW_MS };
    rateBuckets.set(ip, entry);
  }
  entry.count += 1;
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets.entries()) {
      if (now > v.resetAt) rateBuckets.delete(k);
    }
  }
  const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
  return { allowed: entry.count <= RATE_MAX_REQUESTS, retryAfterSec };
}

function isAllowedOrigin(req) {
  const fetchSite = String(req.headers?.['sec-fetch-site'] || '').trim().toLowerCase();
  if (fetchSite === 'cross-site') return false;

  const rawOrigin = typeof req.headers?.origin === 'string' ? req.headers.origin.trim().replace(/\/+$/, '') : '';
  if (!rawOrigin) return true;

  const rawHost = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!rawHost) return false;

  try {
    const parsed = new URL(rawOrigin);
    if (parsed.host.toLowerCase() === rawHost) return true;
    const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    return !process.env.VERCEL && isLocal;
  } catch {
    return false;
  }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanField(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\x00-\x1F\x7F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function cleanMultilineField(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n/g, '\n')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!isAllowedOrigin(req)) {
    return res.status(403).json({ error: 'Cross-site request blocked.' });
  }

  const contentType = String(req.headers?.['content-type'] || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return res.status(415).json({ error: 'Content-Type must be application/json.' });
  }

  const ip = getClientIp(req);
  const limit = consumeRateLimit(ip);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    return res.status(429).json({
      error: 'Too many inquiries submitted recently. Please wait a few minutes and try again.',
    });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Missing request payload' });
  }

  // Honeypot anti-spam check: silently accept without sending
  if (cleanField(body.website, 200)) {
    return res.status(200).json({ ok: true });
  }

  const name = cleanField(body.name, 120);
  const contact = cleanField(body.contact, 160);
  const topic = cleanField(body.topic, 120) || 'Ricloop Inquiry';
  const message = cleanMultilineField(body.message, 1600);

  if (!name || !contact || !message) {
    return res.status(400).json({ error: 'Please fill in your name, contact info, and message.' });
  }

  const apiKey = process.env.RESEND_API_KEY;
  const toEmail = process.env.CONTACT_TO_EMAIL;
  const fromEmail = process.env.RESEND_FROM_EMAIL || 'Ricloop <inquiries@mail.ricloop.site>';
  const templateId = (process.env.RESEND_TEMPLATE_ID || '').trim();

  if (!apiKey || !toEmail) {
    console.error('Contact form misconfigured: RESEND_API_KEY or CONTACT_TO_EMAIL is missing.');
    return res.status(503).json({ error: 'Contact form is temporarily unavailable. Please try again shortly.' });
  }

  const resend = new Resend(apiKey);
  const safeName = escapeHtml(name);
  const safeContact = escapeHtml(contact);
  const safeTopic = escapeHtml(topic);
  const safeMessage = escapeHtml(message);

  const payload = {
    from: fromEmail,
    to: [toEmail],
    subject: `[Ricloop] ${topic} - ${name}`,
  };

  if (templateId) {
    payload.template = {
      id: templateId,
      variables: {
        SENDER_NAME: safeName.slice(0, 1900),
        SENDER_CONTACT: safeContact.slice(0, 1900),
        INQUIRY_TOPIC: safeTopic.slice(0, 1900),
        INQUIRY_MESSAGE: safeMessage.slice(0, 1900),
      },
    };
  } else {
    payload.text = [
      'New Ricloop Website Inquiry',
      '',
      `Name: ${name}`,
      `Contact: ${contact}`,
      `Topic: ${topic}`,
      '',
      'Message:',
      message,
    ].join('\n');
    payload.html = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0a0a0a;">
        <div style="font-size:18px;font-weight:700;margin-bottom:16px;">Ricloop Inquiry</div>
        <div style="background:#fbfbfb;border:1px solid #e5e7eb;border-radius:12px;padding:14px 16px;margin-bottom:16px;font-size:14px;line-height:1.6;">
          <div><strong>Name:</strong> ${safeName}</div>
          <div><strong>Contact:</strong> ${safeContact}</div>
          <div><strong>Topic:</strong> ${safeTopic}</div>
        </div>
        <div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;padding:16px;font-size:14px;line-height:1.65;white-space:pre-wrap;">${safeMessage}</div>
      </div>
    `;
  }

  if (EMAIL_RE.test(contact)) {
    payload.replyTo = contact;
  }

  const rawIdempotencyKey = cleanField(
    req.headers?.['x-idempotency-key'] || body.idempotencyKey,
    128
  );
  const sendOptions = IDEMPOTENCY_KEY_RE.test(rawIdempotencyKey)
    ? { idempotencyKey: rawIdempotencyKey }
    : undefined;

  try {
    const { data, error } = await resend.emails.send(payload, sendOptions);

    if (error) {
      console.error('Resend send error:', error);
      return res.status(502).json({ error: 'Could not send your inquiry right now. Please try again.' });
    }

    console.log('Ricloop contact inquiry sent:', data?.id);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Contact form network error:', err);
    return res.status(502).json({ error: 'Could not send your inquiry right now. Please try again.' });
  }
}
