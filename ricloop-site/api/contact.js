import { Resend } from 'resend';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_TEMPLATE_ID = 'ricloop-contact-inquiry';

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
  return value.trim().slice(0, maxLen);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
  }
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ error: 'Missing request payload' });
  }

  // Honeypot anti-spam check: silently accept without sending
  if (cleanField(body.website, 200)) {
    return res.status(200).json({ ok: true });
  }

  const name = cleanField(body.name, 120);
  const contact = cleanField(body.contact, 160);
  const topic = cleanField(body.topic, 120) || 'Ricloop Inquiry';
  const message = cleanField(body.message, 1600);

  if (!name || !contact || !message) {
    return res.status(400).json({ error: 'Please fill in your name, contact info, and message.' });
  }

  const apiKey = process.env.RESEND_API_KEY;
  const toEmail = process.env.CONTACT_TO_EMAIL;
  const fromEmail = process.env.RESEND_FROM_EMAIL || 'Ricloop <noreply@mail.ricloop.site>';
  const templateId = process.env.RESEND_TEMPLATE_ID || DEFAULT_TEMPLATE_ID;

  if (!apiKey || !toEmail) {
    console.error('Contact form misconfigured: RESEND_API_KEY or CONTACT_TO_EMAIL is missing.');
    return res.status(503).json({ error: 'Contact form is temporarily unavailable. Please try again shortly.' });
  }

  const resend = new Resend(apiKey);
  const payload = {
    from: fromEmail,
    to: [toEmail],
    subject: `[Ricloop] ${topic} — ${name}`,
    template: {
      id: templateId,
      variables: {
        SENDER_NAME: escapeHtml(name).slice(0, 1900),
        SENDER_CONTACT: escapeHtml(contact).slice(0, 1900),
        INQUIRY_TOPIC: escapeHtml(topic).slice(0, 1900),
        INQUIRY_MESSAGE: escapeHtml(message).slice(0, 1900),
      },
    },
  };

  if (EMAIL_RE.test(contact)) {
    payload.replyTo = contact;
  }

  const rawIdempotencyKey = cleanField(
    req.headers?.['x-idempotency-key'] || body.idempotencyKey,
    128
  );
  const sendOptions = rawIdempotencyKey ? { idempotencyKey: rawIdempotencyKey } : undefined;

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
