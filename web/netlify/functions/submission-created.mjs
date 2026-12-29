// Netlify runs a function with this exact name after every Netlify Forms submission that
// passes the spam filter. It emails each estimate request to Jack through Resend, with the
// visitor's photos attached, and sends the visitor a short confirmation if they left an email.
// The submission also stays in Netlify > Forms > estimate, so nothing is lost if email fails.
//
// Netlify env vars:
//   RESEND_API_KEY      required
//   NOTIFY_EMAIL        optional, overrides the inbox (default: Business info email in Sanity)
//   FROM_EMAIL          optional, default "Stansky Construction <estimates@stanskyconstruction.com>"
//   SEND_CONFIRMATION   optional, "false" turns off the visitor's confirmation email

const FALLBACK = { phone: '(336) 399-5500', email: 'stanskyconstruction@gmail.com' };
const FROM = () => process.env.FROM_EMAIL || 'Stansky Construction <estimates@stanskyconstruction.com>';
const SANITY = 'https://983tg09r.apicdn.sanity.io/v2025-01-01/data/query/production';

export const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clean = (s = '') => String(s ?? '').replace(/[\r\n]+/g, ' ').trim();
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s || '');

/** Phone and inbox from Business info in Sanity, so edits there carry over. */
async function businessInfo() {
  try {
    const q = encodeURIComponent('*[_id=="business"][0]{phone, email}');
    const res = await fetch(`${SANITY}?query=${q}`, { signal: AbortSignal.timeout(4000) });
    const { result } = await res.json();
    return { phone: result?.phone || FALLBACK.phone, email: result?.email || FALLBACK.email };
  } catch {
    return FALLBACK;
  }
}

/** Uploaded photos from the submission. Netlify gives each file field as an object with a url. */
export function photosFrom(data = {}) {
  return ['photo_1', 'photo_2', 'photo_3']
    .map((key) => data[key])
    .map((f) => (typeof f === 'string' ? { url: f } : f))
    .filter((f) => f && typeof f.url === 'string' && /^https:\/\//.test(f.url))
    .map((f, i) => ({ url: f.url, filename: clean(f.filename) || `photo-${i + 1}.jpg` }));
}

const row = (label, value) =>
  `<tr><td style="padding:6px 16px 6px 0;color:#6b6257;vertical-align:top;white-space:nowrap">${label}</td><td style="padding:6px 0;color:#1e1b17">${value}</td></tr>`;

const wrap = (inner) => `<!doctype html><html><body style="margin:0;background:#f4efe6;padding:24px;font-family:Georgia,'Times New Roman',serif">
<div style="max-width:560px;margin:0 auto;background:#fffdf8;border:1px solid #e4dccd;padding:28px 32px;font-size:16px;line-height:1.5;color:#1e1b17">${inner}
<p style="margin:28px 0 0;font-size:13px;color:#8a7f70;font-family:Arial,sans-serif">Stansky Construction · stanskyconstruction.com</p></div></body></html>`;

const telLink = (p) => `<a href="tel:${esc(String(p).replace(/[^\d+]/g, ''))}" style="color:#8a6a3b">${esc(p)}</a>`;

/** The email to Jack. Replying goes to the visitor when they left an email. */
export function requestEmail(data, { to, from }) {
  const name = clean(data.name) || 'Someone';
  const email = isEmail(clean(data.email)) ? clean(data.email) : '';
  const town = clean(data.town);
  const photos = photosFrom(data);
  const fields = [
    ['Name', name],
    ['Phone', clean(data.phone)],
    ['Email', email],
    // Older forms asked for these separately.
    ['Project', clean(data.project)],
    ['Town', town],
    ['Photos', photos.length ? `${photos.length} attached` : ''],
    ['Came from', clean(data.lead_source)],
  ].filter(([, v]) => v);
  const html = (k, v) =>
    k === 'Phone' ? telLink(v) : k === 'Email' ? `<a href="mailto:${esc(v)}" style="color:#8a6a3b">${esc(v)}</a>` : esc(v);
  const message = String(data.message ?? '').trim();

  return {
    from,
    to: [to],
    ...(email && { reply_to: email }),
    subject: `New consultation request: ${name}${town ? ` (${town})` : ''}`,
    html: wrap(`<h1 style="font-weight:400;font-size:26px;margin:0 0 16px">New consultation request</h1>
<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:15px">${fields.map(([k, v]) => row(k, html(k, v))).join('')}</table>
<p style="margin:20px 0 6px;font-family:Arial,sans-serif;font-size:13px;color:#6b6257;text-transform:uppercase;letter-spacing:.08em">What they need done</p>
<p style="margin:0;white-space:pre-wrap">${message ? esc(message) : '<span style="color:#8a7f70">Nothing</span>'}</p>`),
    text: [...fields.map(([k, v]) => `${k}: ${v}`), '', message || '(no message)'].join('\n'),
    ...(photos.length && { attachments: photos.map((p) => ({ path: p.url, filename: p.filename })) }),
  };
}

/** The confirmation to the visitor, or null when they left no email. */
export function confirmationEmail(data, { replyTo, from, phone }) {
  const email = clean(data.email);
  if (!isEmail(email)) return null;
  const first = (clean(data.name) || 'there').split(' ')[0];
  return {
    from,
    to: [email],
    reply_to: replyTo,
    subject: 'We got your consultation request – Stansky Construction',
    html: wrap(`<h1 style="font-weight:400;font-size:26px;margin:0 0 16px">Thanks, ${esc(first)}.</h1>
<p>We got your consultation request. Jack will call you to set up a time to see your home.</p>
<p>If anything changes or it's urgent, call or text ${telLink(phone)}, or just reply to this email.</p>
<p style="margin-top:24px">– Jack Stansky, Stansky Construction</p>`),
    text: `Thanks, ${first}.\n\nWe got your consultation request. Jack will call you to set up a time to see your home.\n\nIf anything changes or it's urgent, call or text ${phone}, or just reply to this email.\n\n– Jack Stansky, Stansky Construction`,
  };
}

async function send(body) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
  return res.json();
}

export const handler = async (event) => {
  const { payload } = JSON.parse(event.body || '{}');
  if (payload?.form_name !== 'estimate') return { statusCode: 200, body: 'ignored' };
  if (!process.env.RESEND_API_KEY) {
    console.error('RESEND_API_KEY is not set; skipping email.');
    return { statusCode: 200, body: 'no api key' };
  }

  const data = payload.data || {};
  const info = await businessInfo();
  const to = process.env.NOTIFY_EMAIL || info.email;
  const from = FROM();

  // 1. The request to Jack. If Resend can't fetch the photos, send it without them rather
  //    than lose the request; they're still in Netlify > Forms.
  const request = requestEmail(data, { to, from });
  try {
    await send(request);
  } catch (err) {
    if (!request.attachments) throw err;
    console.error('Sending with photos failed, retrying without:', err.message);
    const { attachments, ...withoutPhotos } = request;
    withoutPhotos.text += `\n\n${attachments.length} photo(s) couldn't be attached. See Netlify > Forms > estimate.`;
    await send(withoutPhotos);
  }

  // 2. Confirmation to the visitor, only if they left an email.
  const confirmation = process.env.SEND_CONFIRMATION === 'false' ? null : confirmationEmail(data, { replyTo: to, from, phone: info.phone });
  if (confirmation) {
    try {
      await send(confirmation);
    } catch (err) {
      console.error('Confirmation email failed:', err.message); // Jack's copy already went out.
    }
  }
  return { statusCode: 200, body: 'sent' };
};
