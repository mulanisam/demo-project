// Leads, the all-channel inbox and connected channels (WhatsApp first).
// Every lead and message belongs to one business (row-level security, like cases); the WhatsApp webhook
// finds its business by the secret key in its address, checks Meta's signature, then works in that
// business's scope only.
import { q, one, tx, log, withTenant, withPlatform } from './db.js';
import * as billing from './billing.js';
import * as wa from './whatsapp.js';
import { limit } from './ratelimit.js';

export const STAGES = ['NEW', 'CONTACTED', 'QUALIFIED', 'QUOTE', 'WON', 'LOST'];
export const SOURCES = ['MANUAL', 'WHATSAPP', 'CALL', 'SMS', 'EMAIL', 'INSTAGRAM', 'FACEBOOK', 'WEB', 'IMPORT'];
const LOG_CHANNELS = ['CALL', 'EMAIL', 'SMS']; // logged by hand until those channels are connected
const STATUS_RANK = { queued: 0, sent: 1, delivered: 2, read: 3, failed: 4 };

export function leadView(l) {
  const now = Date.now();
  return {
    id: l.id, name: l.name, phone: l.phone, email: l.email, company: l.company, source: l.source, source_detail: l.source_detail,
    stage: l.stage, value: l.value == null ? null : Number(l.value), owner: l.owner_id, company_id: l.company_id, contact_id: l.contact_id,
    next_at: l.next_at, next_note: l.next_note, notes: l.notes, lost_reason: l.lost_reason,
    unread: l.unread, last_message_at: l.last_message_at, last_inbound_at: l.last_inbound_at, last_preview: l.last_preview, last_channel: l.last_channel,
    created_at: l.created_at, updated_at: l.updated_at, sample: l.sample,
    window_open: !!l.last_inbound_at && now - new Date(l.last_inbound_at).getTime() < wa.WINDOW_HOURS * 3600e3,
    due: !!l.next_at && new Date(l.next_at).getTime() <= now && !['WON', 'LOST'].includes(l.stage),
  };
}
const messageView = (m) => ({ id: Number(m.id), lead_id: m.lead_id, channel: m.channel, direction: m.direction, kind: m.kind, body: m.body,
  status: m.status, error: m.error, user_id: m.user_id, created_at: m.created_at });
const channelView = (c, appUrl) => {
  const acc = c.account || {}; const sec = wa.openSecrets(c.secrets) || {};
  return { kind: c.kind, status: c.status, last_event_at: c.last_event_at, last_error: c.last_error,
    webhook_url: `${appUrl}/hooks/whatsapp/${c.hook_key}`, verify_token: c.verify_token,
    phone_number_id: acc.phone_number_id || '', waba_id: acc.waba_id || '', display_phone: acc.display_phone || '', verified_name: acc.verified_name || '',
    has_token: !!sec.token, has_app_secret: !!sec.appSecret };
};

/** The next salesperson in turn for a new lead (active, real people who can work leads). */
async function nextOwner(c) {
  const people = await c.q("SELECT id FROM users WHERE active AND NOT sample AND role IN ('agent','manager','admin') ORDER BY id");
  if (!people.length) return null;
  const last = Number((await c.one("SELECT value FROM meta WHERE key='lead_rr'"))?.value || 0);
  const next = people.find((p) => p.id > last) || people[0];
  await c.q("INSERT INTO meta (key, value) VALUES ('lead_rr', $1) ON CONFLICT (tenant_id, key) DO UPDATE SET value=EXCLUDED.value", [String(next.id)]);
  return next.id;
}

/** A message arriving from a customer: find or make their lead, store it once (Meta may send it twice). */
export async function receive({ channel, phone, name, externalId, at, kind, text, sourceDetail = '' }) {
  return tx(async (c) => {
    let lead = await c.one('SELECT * FROM leads WHERE phone=$1 FOR UPDATE', [phone]);
    if (!lead) {
      lead = await c.one(`INSERT INTO leads (name, phone, source, source_detail, owner_id) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [name || '+' + phone, phone, channel, sourceDetail, await nextOwner(c)]);
      await c.q("INSERT INTO activity (user_id, entity, entity_id, action, detail) VALUES (NULL,'lead',$1,'created',$2)", [lead.id, `${lead.name} from ${channel.toLowerCase()}`]);
    } else if (name && lead.name === '+' + phone) {
      lead = await c.one('UPDATE leads SET name=$1 WHERE id=$2 RETURNING *', [name, lead.id]);
    }
    const m = await c.one(`INSERT INTO messages (lead_id, channel, direction, kind, body, external_id, status, created_at)
      VALUES ($1,$2,'IN',$3,$4,$5,'received',$6) ON CONFLICT (tenant_id, channel, external_id) WHERE external_id IS NOT NULL DO NOTHING RETURNING *`,
      [lead.id, channel, kind, text, externalId, at]);
    if (!m) return { lead, duplicate: true };
    await c.q(`UPDATE leads SET last_message_at=$1, last_inbound_at=$1, last_preview=$2, last_channel=$3, unread=unread+1, updated_at=now() WHERE id=$4`,
      [m.created_at, text.slice(0, 140), channel, lead.id]);
    return { lead, message: m };
  });
}

export function mountLeads(app, { wrap, need, str, pick, idOrNull, role, ROLE_RANK, appUrl }) {
  const LEAD_SQL = 'SELECT * FROM leads';
  const getLead = async (id) => { const l = await one(`${LEAD_SQL} WHERE id=$1`, [id]); need(l, 404, 'Lead not found'); return l; };
  const money = (v) => { if (v === '' || v == null) return null; const n = Math.round(Number(String(v).replace(/[,₹\s]/g, ''))); return Number.isFinite(n) && n >= 0 ? n : null; };
  const when = (v) => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d; };
  const fields = async (b, cur = {}) => {
    const phone = b.phone === undefined ? cur.phone : b.phone ? wa.normalPhone(b.phone) : null;
    need(b.phone === undefined || !b.phone || phone, 400, 'That phone number does not look right');
    const email = b.email === undefined ? cur.email || '' : str(b.email, 200).toLowerCase();
    need(!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 400, 'That email does not look right');
    const owner = b.owner === undefined ? cur.owner_id ?? null : idOrNull(b.owner);
    if (owner) need(await one('SELECT 1 FROM users WHERE id=$1 AND active', [owner]), 400, 'Pick someone from your team');
    return {
      name: str(b.name ?? cur.name, 120), phone, email, company: str(b.company ?? cur.company ?? '', 120),
      source: pick(b.source ?? cur.source, SOURCES, 'MANUAL'), source_detail: str(b.source_detail ?? cur.source_detail ?? '', 160),
      stage: pick(b.stage ?? cur.stage, STAGES, 'NEW'), value: b.value === undefined ? cur.value ?? null : money(b.value), owner_id: owner,
      next_at: b.next_at === undefined ? cur.next_at ?? null : when(b.next_at), next_note: str(b.next_note ?? cur.next_note ?? '', 200),
      notes: str(b.notes ?? cur.notes ?? '', 4000), lost_reason: str(b.lost_reason ?? cur.lost_reason ?? '', 200),
    };
  };

  // ---------- leads ----------
  app.get('/api/leads', wrap(async (req) => {
    const where = []; const p = [];
    const add = (sql, v) => { p.push(v); where.push(sql.replace('?', '$' + p.length)); };
    if (STAGES.includes(req.query.stage)) add('stage=?', req.query.stage);
    else where.push(`(stage NOT IN ('WON','LOST') OR stage_changed_at > now() - interval '30 days')`);
    if (SOURCES.includes(req.query.source)) add('source=?', req.query.source);
    if (req.query.owner === 'me') add('owner_id=?', req.user.id);
    const t = str(req.query.q, 80);
    if (t) add(`(name ILIKE ? OR company ILIKE $${p.length} OR email ILIKE $${p.length} OR phone LIKE $${p.length})`, `%${t.replace(/[%_\\]/g, '\\$&')}%`);
    const rows = await q(`${LEAD_SQL} WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT 600`, p);
    const totals = await one(`SELECT count(*) FILTER (WHERE stage NOT IN ('WON','LOST'))::int open,
      coalesce(sum(value) FILTER (WHERE stage NOT IN ('WON','LOST')),0)::bigint open_value,
      count(*) FILTER (WHERE stage='WON' AND stage_changed_at >= date_trunc('month', now()))::int won_month,
      coalesce(sum(value) FILTER (WHERE stage='WON' AND stage_changed_at >= date_trunc('month', now())),0)::bigint won_value,
      count(*) FILTER (WHERE next_at <= now() AND stage NOT IN ('WON','LOST'))::int due FROM leads`);
    const bySource = await q(`SELECT source, count(*)::int n, count(*) FILTER (WHERE stage='WON')::int won FROM leads
      WHERE created_at > now() - interval '30 days' GROUP BY source ORDER BY n DESC`);
    return { leads: rows.map(leadView), totals: { ...totals, open_value: Number(totals.open_value), won_value: Number(totals.won_value) }, bySource };
  }));
  app.get('/api/leads/:id', wrap(async (req) => {
    const l = await getLead(req.params.id);
    const messages = (await q('SELECT * FROM messages WHERE lead_id=$1 ORDER BY id DESC LIMIT 300', [l.id])).reverse();
    return { lead: leadView(l), messages: messages.map(messageView) };
  }));
  app.post('/api/leads', role('agent'), wrap(async (req) => {
    const f = await fields(req.body || {});
    need(f.name || f.phone || f.email, 400, 'Give the lead a name, phone or email');
    f.name ||= f.phone ? '+' + f.phone : f.email;
    if (f.phone) { const dup = await one('SELECT id, name FROM leads WHERE phone=$1', [f.phone]); need(!dup, 409, `${dup?.name} already has this number`); }
    f.owner_id ||= req.body?.owner === undefined ? req.user.id : null;
    const keys = Object.keys(f);
    const l = await one(`INSERT INTO leads (${keys.join(',')}, created_by) VALUES (${keys.map((_, i) => '$' + (i + 1)).join(',')}, $${keys.length + 1}) RETURNING *`,
      [...keys.map((k) => f[k]), req.user.id]);
    await log(req.user.id, 'lead', l.id, 'created', l.name);
    return { lead: leadView(l) };
  }));
  app.put('/api/leads/:id', role('agent'), wrap(async (req) => {
    const cur = await getLead(req.params.id);
    const f = await fields(req.body || {}, cur);
    need(f.name, 400, 'Name is required');
    if (f.phone && f.phone !== cur.phone) { const dup = await one('SELECT name FROM leads WHERE phone=$1 AND id<>$2', [f.phone, cur.id]); need(!dup, 409, `${dup?.name} already has this number`); }
    const keys = Object.keys(f);
    const l = await one(`UPDATE leads SET ${keys.map((k, i) => `${k}=$${i + 1}`).join(',')}, updated_at=now()
      ${f.stage !== cur.stage ? ', stage_changed_at=now()' : ''} WHERE id=$${keys.length + 1} RETURNING *`, [...keys.map((k) => f[k]), cur.id]);
    await log(req.user.id, 'lead', l.id, f.stage !== cur.stage ? 'moved' : 'edited', f.stage !== cur.stage ? `${l.name} → ${f.stage.toLowerCase()}` : l.name);
    return { lead: leadView(l) };
  }));
  app.patch('/api/leads/:id/stage', role('agent'), wrap(async (req) => {
    const cur = await getLead(req.params.id);
    const stage = pick(req.body?.stage, STAGES, null); need(stage, 400, 'Unknown stage');
    const reason = str(req.body?.lost_reason, 200);
    const l = await one(`UPDATE leads SET stage=$1, lost_reason=CASE WHEN $1='LOST' THEN $2 ELSE '' END, stage_changed_at=now(), updated_at=now()
      ${stage === 'WON' || stage === 'LOST' ? ', next_at=NULL' : ''} WHERE id=$3 RETURNING *`, [stage, reason, cur.id]);
    if (stage !== cur.stage) await log(req.user.id, 'lead', l.id, 'moved', `${l.name} → ${stage.toLowerCase()}`);
    return { lead: leadView(l) };
  }));
  app.post('/api/leads/:id/read', wrap(async (req) => {
    const l = await one('UPDATE leads SET unread=0 WHERE id=$1 RETURNING *', [req.params.id]); need(l, 404, 'Lead not found');
    return { lead: leadView(l) };
  }));
  app.delete('/api/leads/:id', role('manager'), wrap(async (req) => {
    const l = await one('DELETE FROM leads WHERE id=$1 RETURNING *', [req.params.id]); need(l, 404, 'Lead not found');
    await log(req.user.id, 'lead', l.id, 'deleted', l.name);
    return { ok: true };
  }));
  // won: the lead becomes a client (company + contact) you can open cases for
  app.post('/api/leads/:id/convert', role('agent'), wrap(async (req) => {
    const cur = await getLead(req.params.id);
    need(!cur.company_id, 409, 'This lead is already a client');
    await billing.allowMore('clients', 1);
    const out = await tx(async (c) => {
      const co = await c.one('INSERT INTO companies (name, phone, email, notes) VALUES ($1,$2,$3,$4) RETURNING *',
        [cur.company || cur.name, cur.phone ? '+' + cur.phone : '', cur.email, `From lead #${cur.id} (${cur.source.toLowerCase()})`]);
      const ct = await c.one('INSERT INTO contacts (company_id, name, phone, email) VALUES ($1,$2,$3,$4) RETURNING *', [co.id, cur.name, cur.phone ? '+' + cur.phone : '', cur.email]);
      const l = await c.one(`UPDATE leads SET company_id=$1, contact_id=$2, stage='WON', next_at=NULL, stage_changed_at=CASE WHEN stage='WON' THEN stage_changed_at ELSE now() END,
        updated_at=now() WHERE id=$3 RETURNING *`, [co.id, ct.id, cur.id]);
      return { lead: l, company: co, contact: ct };
    });
    await log(req.user.id, 'lead', cur.id, 'converted', `${cur.name} → client ${out.company.name}`);
    return { lead: leadView(out.lead), company: out.company, contact: out.contact };
  }));

  // ---------- inbox ----------
  app.get('/api/inbox', wrap(async (req) => {
    const where = ['last_message_at IS NOT NULL']; const p = [];
    const add = (sql, v) => { p.push(v); where.push(sql.replace('?', '$' + p.length)); };
    if ([...SOURCES, 'NOTE'].includes(req.query.channel)) add('last_channel=?', req.query.channel);
    if (req.query.filter === 'unread') where.push('unread > 0');
    if (req.query.filter === 'mine') add('owner_id=?', req.user.id);
    const t = str(req.query.q, 80);
    if (t) add(`(name ILIKE ? OR phone LIKE $${p.length} OR last_preview ILIKE $${p.length})`, `%${t.replace(/[%_\\]/g, '\\$&')}%`);
    if (req.query.before) add('last_message_at < ?', new Date(String(req.query.before)));
    const rows = await q(`${LEAD_SQL} WHERE ${where.join(' AND ')} ORDER BY last_message_at DESC LIMIT 60`, p);
    const counts = await one(`SELECT count(*) FILTER (WHERE unread > 0)::int unread, count(*) FILTER (WHERE unread > 0 AND owner_id=$1)::int mine_unread,
      count(*) FILTER (WHERE next_at <= now() AND stage NOT IN ('WON','LOST') AND owner_id=$1)::int due FROM leads`, [req.user.id]);
    const byChannel = await q('SELECT last_channel channel, count(*)::int n FROM leads WHERE last_message_at IS NOT NULL GROUP BY last_channel');
    const ch = await one("SELECT status FROM channels WHERE kind='WHATSAPP'");
    return { threads: rows.map(leadView), counts, byChannel, whatsapp: ch?.status || 'NONE' };
  }));
  app.get('/api/leads/:id/messages', wrap(async (req) => {
    const after = Number(req.query.after) || 0;
    const l = await getLead(req.params.id);
    const rows = await q('SELECT * FROM messages WHERE lead_id=$1 AND id>$2 ORDER BY id LIMIT 300', [l.id, after]);
    // ticks on recent WhatsApp replies move on (sent → delivered → read) after they were first loaded
    const statuses = await q(`SELECT id, status, error FROM messages WHERE lead_id=$1 AND direction='OUT' AND channel='WHATSAPP' AND id<=$2 ORDER BY id DESC LIMIT 20`, [l.id, after]);
    return { lead: leadView(l), messages: rows.map(messageView), statuses: statuses.map((x) => ({ id: Number(x.id), status: x.status, error: x.error })) };
  }));
  app.post('/api/leads/:id/messages', role('agent'), wrap(async (req) => {
    const l = await getLead(req.params.id);
    const b = req.body || {};
    const channel = pick(b.channel, ['WHATSAPP', 'NOTE', ...LOG_CHANNELS], null); need(channel, 400, 'Pick how to reply');
    const body = str(b.body, 4000);
    let m;
    if (channel === 'NOTE' || LOG_CHANNELS.includes(channel)) {
      need(body, 400, channel === 'NOTE' ? 'Write the note first' : 'Say what was said');
      m = await one(`INSERT INTO messages (lead_id, channel, direction, body, status, user_id, meta) VALUES ($1,$2,$3,$4,'logged',$5,$6) RETURNING *`,
        [l.id, channel, channel === 'NOTE' ? 'NOTE' : 'OUT', body, req.user.id, { manual: true }]);
    } else {
      need(l.phone, 400, 'This lead has no mobile number for WhatsApp');
      const ch = await one("SELECT * FROM channels WHERE kind='WHATSAPP'");
      need(ch && ch.status !== 'OFF', 409, 'Connect WhatsApp first in Settings › Channels');
      const sec = wa.openSecrets(ch.secrets); need(sec?.token, 409, 'WhatsApp needs its access token again in Settings › Channels');
      const tpl = b.template && typeof b.template === 'object' ? { name: str(b.template.name, 120), language: str(b.template.language, 20) || 'en', params: (Array.isArray(b.template.params) ? b.template.params : []).slice(0, 10).map((x) => str(x, 300)) } : null;
      need(tpl?.name || body, 400, 'Write the message first');
      need(tpl || leadView(l).window_open, 409, 'More than 24 hours since they last wrote: WhatsApp only allows an approved template now.');
      const r = tpl ? await wa.sendTemplate(ch.account, sec, l.phone, tpl.name, tpl.language, tpl.params) : await wa.sendText(ch.account, sec, l.phone, body);
      const text = tpl ? `[template ${tpl.name}]${tpl.params.length ? ' ' + tpl.params.join(' · ') : ''}` : body;
      m = await one(`INSERT INTO messages (lead_id, channel, direction, kind, body, external_id, status, user_id) VALUES ($1,'WHATSAPP','OUT',$2,$3,$4,'sent',$5)
        ON CONFLICT (tenant_id, channel, external_id) WHERE external_id IS NOT NULL DO UPDATE SET body=EXCLUDED.body RETURNING *`,
        [l.id, tpl ? 'template' : 'text', text, r.messages?.[0]?.id || null, req.user.id]);
    }
    const lead = await one(`UPDATE leads SET last_message_at=$1, last_preview=$2, last_channel=$3, unread=0, updated_at=now(),
      stage=CASE WHEN stage='NEW' AND $4 THEN 'CONTACTED' ELSE stage END,
      stage_changed_at=CASE WHEN stage='NEW' AND $4 THEN now() ELSE stage_changed_at END WHERE id=$5 RETURNING *`,
      [m.created_at, (m.direction === 'NOTE' ? 'Note: ' : 'You: ') + m.body.slice(0, 130), channel, m.direction === 'OUT', l.id]);
    return { lead: leadView(lead), message: messageView(m) };
  }));

  // ---------- channels (business admin) ----------
  app.get('/api/channels', role('admin'), wrap(async () => {
    const rows = await q('SELECT * FROM channels ORDER BY kind');
    return { channels: rows.map((c) => channelView(c, appUrl)) };
  }));
  // step 1 makes the webhook address and verify token (to paste in Meta); step 2 saves the number and keys and checks them
  app.post('/api/channels/whatsapp', role('admin'), wrap(async (req) => {
    let c = await one("SELECT * FROM channels WHERE kind='WHATSAPP'");
    if (!c) c = await one("INSERT INTO channels (kind, hook_key, verify_token) VALUES ('WHATSAPP',$1,$2) RETURNING *", [wa.randomKey(24), wa.randomKey(18)]);
    return { channel: channelView(c, appUrl) };
  }));
  app.put('/api/channels/whatsapp', role('admin'), wrap(async (req) => {
    const b = req.body || {};
    let c = await one("SELECT * FROM channels WHERE kind='WHATSAPP'");
    if (!c) c = await one("INSERT INTO channels (kind, hook_key, verify_token) VALUES ('WHATSAPP',$1,$2) RETURNING *", [wa.randomKey(24), wa.randomKey(18)]);
    const old = wa.openSecrets(c.secrets) || {};
    const acc = { ...(c.account || {}), phone_number_id: str(b.phone_number_id, 40).replace(/\D/g, ''), waba_id: str(b.waba_id, 40).replace(/\D/g, '') };
    need(acc.phone_number_id, 400, 'Phone number ID is required (WhatsApp Manager › API setup)');
    const sec = { token: str(b.token, 1000) || old.token, appSecret: str(b.app_secret, 200) || old.appSecret };
    need(sec.token, 400, 'Access token is required'); need(sec.appSecret, 400, 'App secret is required, so Tendr can check messages really come from Meta');
    let status = 'CONNECTED'; let error = null;
    try { const info = await wa.checkNumber(acc, sec); acc.display_phone = info.display_phone_number || ''; acc.verified_name = info.verified_name || ''; }
    catch (e) { status = 'ERROR'; error = e.message; }
    c = await one(`UPDATE channels SET account=$1, secrets=$2, status=$3, last_error=$4, updated_at=now() WHERE id=$5 RETURNING *`,
      [acc, wa.sealSecrets(sec), status, error, c.id]);
    await log(req.user.id, 'system', null, 'channel', `WhatsApp ${status === 'CONNECTED' ? 'connected' : 'saved, not working yet'}`);
    return { channel: channelView(c, appUrl) };
  }));
  app.delete('/api/channels/whatsapp', role('admin'), wrap(async (req) => {
    await q("DELETE FROM channels WHERE kind='WHATSAPP'");
    await log(req.user.id, 'system', null, 'channel', 'WhatsApp disconnected');
    return { ok: true };
  }));
  app.get('/api/channels/whatsapp/templates', role('agent'), wrap(async () => {
    const c = await one("SELECT * FROM channels WHERE kind='WHATSAPP'"); need(c, 409, 'Connect WhatsApp first');
    const sec = wa.openSecrets(c.secrets); need(sec?.token, 409, 'WhatsApp needs its access token again');
    return { templates: await wa.templates(c.account, sec) };
  }));

  // ---------- Meta's webhook (no sign-in: the key in the address and Meta's signature) ----------
  const hookLimit = limit('hook', 1200, 60, (req) => req.params.key || 'x');
  const findHook = (key) => withPlatform(() => one("SELECT * FROM channels WHERE hook_key=$1 AND kind='WHATSAPP'", [String(key)]));
  app.get('/hooks/whatsapp/:key', hookLimit, wrap(async (req, res) => {
    const c = await findHook(req.params.key);
    if (!c || req.query['hub.mode'] !== 'subscribe' || req.query['hub.verify_token'] !== c.verify_token) return res.status(403).send('no');
    res.type('text/plain').send(String(req.query['hub.challenge'] || ''));
  }));
  app.post('/hooks/whatsapp/:key', hookLimit, wrap(async (req, res) => {
    const c = await findHook(req.params.key);
    if (!c) return res.status(404).send('no');
    const sec = wa.openSecrets(c.secrets);
    if (!wa.signatureOk(req.rawBody, req.get('X-Hub-Signature-256'), sec?.appSecret)) return res.status(401).send('bad signature');
    const { messages, statuses } = wa.readWebhook(req.body);
    await withTenant(c.tenant_id, async () => {
      for (const m of messages) {
        if (c.account?.phone_number_id && m.phoneNumberId && m.phoneNumberId !== c.account.phone_number_id) continue;
        const phone = wa.normalPhone(m.from); if (!phone) continue;
        await receive({ channel: 'WHATSAPP', phone, name: m.name, externalId: m.id, at: m.at, kind: m.kind, text: m.text || `[${m.kind}]` });
      }
      for (const s of statuses) {
        await q(`UPDATE messages SET status=$1, error=coalesce($2, error) WHERE channel='WHATSAPP' AND external_id=$3
          AND (status NOT IN ('read','failed') AND array_position(ARRAY['queued','sent','delivered','read','failed'], status) < array_position(ARRAY['queued','sent','delivered','read','failed'], $1::text))`,
          [s.status in STATUS_RANK ? s.status : 'sent', s.error, s.id]);
      }
      await q("UPDATE channels SET last_event_at=now(), status=CASE WHEN status='ERROR' THEN 'CONNECTED' ELSE status END, last_error=NULL WHERE id=$1", [c.id]);
    });
    res.sendStatus(200);
  }));
}
