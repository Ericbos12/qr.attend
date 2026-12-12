import { Resend } from 'resend';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
