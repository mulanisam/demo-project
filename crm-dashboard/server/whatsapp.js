// WhatsApp through Meta's WhatsApp Business Cloud API, with the business's OWN Meta app and number.
// Each business gives Tendr its phone number ID, WhatsApp Business account ID, a permanent access token
// (a System User token) and its app secret. Tendr gives back a webhook address and verify token unique
// to that business, which they paste into their Meta app. Messages are signed by Meta with their app
// secret (X-Hub-Signature-256), and Tendr checks that before reading anything.
import crypto from 'node:crypto';

export const GRAPH = (process.env.TENDR_META_GRAPH_URL || 'https://graph.facebook.com/v21.0').replace(/\/$/, '');
// key for secrets stored in the database (tokens, app secrets); set TENDR_DATA_KEY in production
const DATA_KEY = crypto.createHash('sha256').update(process.env.TENDR_DATA_KEY || ((process.env.KEYCLOAK_CLIENT_SECRET || 'dev') + ':channels')).digest();

export function sealSecrets(obj) {
  const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', DATA_KEY, iv);
  const d = Buffer.concat([c.update(JSON.stringify(obj)), c.final()]);
  return 'v1.' + Buffer.concat([iv, c.getAuthTag(), d]).toString('base64url');
}
export function openSecrets(s) {
  if (!s || !s.startsWith('v1.')) return null;
  try {
    const b = Buffer.from(s.slice(3), 'base64url'); const d = crypto.createDecipheriv('aes-256-gcm', DATA_KEY, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28)); return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]));
  } catch { return null; }
}
export const randomKey = (n = 24) => crypto.randomBytes(n).toString('base64url');

/** Meta signs the raw body with the app secret: "sha256=<hex>". */
export function signatureOk(raw, header, appSecret) {
  if (!raw || !header || !appSecret || !String(header).startsWith('sha256=')) return false;
  const want = Buffer.from(crypto.createHmac('sha256', appSecret).update(raw).digest('hex'));
  const got = Buffer.from(String(header).slice(7));
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

/** Indian numbers typed as 10 digits get 91 in front; Meta sends and wants digits with the country code. */
export function normalPhone(v) {
  let d = String(v || '').replace(/[^0-9]/g, '');
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10 && /^[6-9]/.test(d)) d = '91' + d;
  return d.length >= 8 && d.length <= 15 ? d : null;
}

/** The parts of a webhook Tendr uses: new messages (with the sender's profile name) and delivery statuses. */
export function readWebhook(body) {
  const messages = []; const statuses = [];
  for (const entry of body?.entry || []) for (const ch of entry.changes || []) {
    const v = ch.value || {}; if (ch.field !== 'messages') continue;
    const names = Object.fromEntries((v.contacts || []).map((c) => [c.wa_id, c.profile?.name || '']));
    for (const m of v.messages || []) {
      const kind = m.type || 'text';
      const text = kind === 'text' ? m.text?.body
        : kind === 'button' ? m.button?.text
        : kind === 'interactive' ? (m.interactive?.button_reply?.title || m.interactive?.list_reply?.title)
        : kind === 'location' ? `Location: ${m.location?.name || ''} ${m.location?.latitude},${m.location?.longitude}`.trim()
        : m[kind]?.caption ? `[${kind}] ${m[kind].caption}` : `[${kind}]`;
      messages.push({ id: m.id, from: m.from, name: names[m.from] || '', at: m.timestamp ? new Date(Number(m.timestamp) * 1000) : new Date(), kind, text: String(text || '').slice(0, 4000), phoneNumberId: v.metadata?.phone_number_id });
    }
    for (const s of v.statuses || []) statuses.push({ id: s.id, status: s.status, error: s.errors?.[0] ? `${s.errors[0].code} ${s.errors[0].title || s.errors[0].message || ''}`.trim() : null });
  }
  return { messages, statuses };
}

async function graph(token, method, pathAndQuery, body) {
  const r = await fetch(`${GRAPH}/${pathAndQuery}`, {
    method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000),
  }).catch((e) => { throw Object.assign(new Error(`Could not reach WhatsApp (${e.name === 'TimeoutError' ? 'timed out' : e.message})`), { status: 502 }); });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`WhatsApp said: ${j.error?.error_user_msg || j.error?.message || r.status}`), { status: 502, meta: j.error });
  return j;
}

/** Checks the number ID and token work; returns what Meta knows about the number. */
export const checkNumber = (acc, sec) => graph(sec.token, 'GET', `${encodeURIComponent(acc.phone_number_id)}?fields=display_phone_number,verified_name,quality_rating`);
export const sendText = (acc, sec, to, text) => graph(sec.token, 'POST', `${encodeURIComponent(acc.phone_number_id)}/messages`,
  { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { preview_url: true, body: text } });
export const sendTemplate = (acc, sec, to, name, lang, params) => graph(sec.token, 'POST', `${encodeURIComponent(acc.phone_number_id)}/messages`, {
  messaging_product: 'whatsapp', to, type: 'template',
  template: { name, language: { code: lang }, ...(params.length ? { components: [{ type: 'body', parameters: params.map((t) => ({ type: 'text', text: t })) }] } : {}) },
});
/** Approved message templates, the only messages allowed more than 24 hours after the customer last wrote. */
export async function templates(acc, sec) {
  if (!acc.waba_id) return [];
  const j = await graph(sec.token, 'GET', `${encodeURIComponent(acc.waba_id)}/message_templates?status=APPROVED&limit=100&fields=name,language,category,components`);
  return (j.data || []).map((t) => {
    const body = (t.components || []).find((c) => c.type === 'BODY')?.text || '';
    return { name: t.name, language: t.language, category: t.category, body, params: new Set(body.match(/\{\{\d+\}\}/g) || []).size };
  });
}
export const WINDOW_HOURS = 24;
