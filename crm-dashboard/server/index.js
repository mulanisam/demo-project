import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, q, one, tx, log, migrate, STEP_COUNT } from './db.js';
import { seedSample, removeSample } from './seed.js';
import * as kc from './keycloak.js';

const PORT = Number(process.env.PORT || 5190);
const HOST = process.env.HOST || '127.0.0.1';
const APP_URL = (process.env.APP_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const SESSION_DAYS = 14;
const SECURE = APP_URL.startsWith('https://');
const STATE_KEY = crypto.createHash('sha256').update((process.env.KEYCLOAK_CLIENT_SECRET || 'dev') + ':state').digest();

// ---------- helpers ----------
const ROLE_RANK = { viewer: 0, agent: 1, manager: 2, admin: 3 };
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const need = (cond, status, msg) => { if (!cond) throw new HttpError(status, msg); };
const str = (v, max = 500) => (v == null ? '' : String(v).trim().slice(0, max));
const pick = (v, allowed, dflt) => (allowed.includes(v) ? v : dflt);
const idOrNull = (v) => (v === '' || v == null ? null : Number.isInteger(Number(v)) ? Number(v) : null);
const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').filter((c) => c.includes('=')).map((c) => {
  const k = c.indexOf('='); return [c.slice(0, k).trim(), decodeURIComponent(c.slice(k + 1).trim())];
}));
const cookie = (name, value, maxAge, sameSite = 'Lax') => `${name}=${value}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${maxAge}${SECURE ? '; Secure' : ''}`;
// the short-lived sign-in state rides in an encrypted cookie (AES-GCM), so nothing is stored before sign-in
const seal = (obj) => { const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', STATE_KEY, iv);
  const d = Buffer.concat([c.update(JSON.stringify(obj)), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]).toString('base64url'); };
const unseal = (s) => { try { const b = Buffer.from(s, 'base64url'); const d = crypto.createDecipheriv('aes-256-gcm', STATE_KEY, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28)); return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()])); } catch { return null; } };

function caseView(c, steps) {
  const done = steps.filter((s) => s.done).length;
  const now = Date.now();
  return {
    id: c.id, title: c.title, summary: c.summary, status: c.status, priority: c.priority, category: c.category,
    company_id: c.company_id, client: c.company_name || '—', contact_id: c.contact_id, contact: c.contact_name || null,
    team: c.team_id, owner: c.owner_id, budget: c.budget, sla_hours: c.sla_hours, csat: c.csat,
    opened_at: c.opened_at, resolved_at: c.resolved_at, updated_at: c.updated_at,
    minutes: Math.max(0, Math.round((now - c.status_changed_at.getTime()) / 60000)),
    progress: Math.round((done / STEP_COUNT) * 100),
    late: c.status !== 'resolved' && now - c.opened_at.getTime() > c.sla_hours * 3600e3,
    seed: (c.company_id || c.id) * 3 + 1, sample: c.sample,
  };
}
const CASE_SQL = `SELECT c.*, co.name company_name, ct.name contact_name FROM cases c
  LEFT JOIN companies co ON co.id=c.company_id LEFT JOIN contacts ct ON ct.id=c.contact_id`;
async function casesWithSteps(rows) {
  const steps = rows.length ? await q('SELECT case_id, step_index, assignee_id, done FROM case_steps WHERE case_id = ANY($1)', [rows.map((r) => r.id)]) : [];
  const by = {};
  steps.forEach((s) => (by[s.case_id] ||= []).push(s));
  return rows.map((c) => ({ view: caseView(c, by[c.id] || []), steps: by[c.id] || [] }));
}
const getCase = async (id) => { const c = await one(`${CASE_SQL} WHERE c.id=$1`, [id]); return c ? (await casesWithSteps([c]))[0].view : null; };
const userView = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, title: u.title, seed: u.seed, active: u.active, linked: !!u.sub, sample: u.sample });

// ---------- app ----------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'self'");
  next();
});
app.use(express.json({ limit: '200kb' }));
const wrap = (fn) => async (req, res, next) => {
  try { const out = await fn(req, res); if (out !== undefined && !res.headersSent) res.json(out); }
  catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    if (e.code === '23505') return res.status(409).json({ error: 'That already exists' });
    if (e.code === '23503') return res.status(409).json({ error: 'It is still used elsewhere' });
    console.error(e); res.status(500).json({ error: 'Something went wrong' });
  }
};

// ---------- sign-in through Keycloak ----------
const redirectUri = `${APP_URL}/auth/callback`;
app.get('/auth/login', (req, res) => {
  const st = { state: kc.randomId(), nonce: kc.randomId(), verifier: kc.randomId(48), next: str(req.query.next, 200).startsWith('/') ? str(req.query.next, 200) : '/' };
  res.setHeader('Set-Cookie', cookie('tendr_oidc', seal(st), 600));
  res.redirect(kc.authorizeUrl({ redirectUri, ...st, action: req.query.action === 'password' ? 'UPDATE_PASSWORD' : undefined }));
});
app.get('/auth/callback', wrap(async (req, res) => {
  const st = unseal(cookies(req).tendr_oidc || '');
  const clearState = cookie('tendr_oidc', '', 0);
  res.setHeader('Set-Cookie', clearState);
  if (req.query.error) return res.redirect('/?signin=' + encodeURIComponent(str(req.query.error, 60)));
  if (!st || st.state !== req.query.state || !req.query.code) return res.redirect('/auth/login');
  const tokens = await kc.exchangeCode({ code: String(req.query.code), verifier: st.verifier, redirectUri });
  const claims = await kc.verifyIdToken(tokens.id_token, st.nonce);
  const email = str(claims.email || claims.preferred_username, 200).toLowerCase();
  const name = str(claims.name || [claims.given_name, claims.family_name].filter(Boolean).join(' ') || email, 80);
  const user = await tx(async (c) => {
    let u = await c.one('SELECT * FROM users WHERE sub=$1', [claims.sub]);
    if (!u) u = await c.one('UPDATE users SET sub=$1 WHERE lower(email)=$2 AND sub IS NULL AND NOT sample RETURNING *', [claims.sub, email]);
    if (!u) {
      // the very first person to sign in owns Tendr; anyone else made outside Tendr starts read-only
      const first = !(await c.one('SELECT 1 FROM users WHERE sub IS NOT NULL LIMIT 1'));
      u = await c.one('INSERT INTO users (sub, name, email, role, title, seed) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
        [claims.sub, name, email, first ? 'admin' : 'viewer', first ? 'Owner' : '', Math.floor(Math.random() * 18)]);
    }
    return u;
  });
  if (!user.active) return res.redirect(kc.logoutUrl({ idToken: tokens.id_token, redirectUri: `${APP_URL}/?signin=disabled` }));
  const sid = kc.randomId();
  await q(`INSERT INTO sessions (id, user_id, id_token, expires_at) VALUES ($1,$2,$3, now() + interval '${SESSION_DAYS} days')`, [sid, user.id, tokens.id_token]);
  await q('DELETE FROM sessions WHERE expires_at < now()');
  await log(user.id, 'user', user.id, 'signed_in');
  res.setHeader('Set-Cookie', [clearState, cookie('tendr_session', sid, SESSION_DAYS * 86400)]);
  res.redirect(st.next || '/');
}));
app.get('/auth/logout', wrap(async (req, res) => {
  const sid = cookies(req).tendr_session;
  const s = sid && await one('DELETE FROM sessions WHERE id=$1 RETURNING id_token', [sid]);
  res.setHeader('Set-Cookie', cookie('tendr_session', '', 0));
  res.redirect(kc.logoutUrl({ idToken: s?.id_token, redirectUri: `${APP_URL}/` }));
}));

// ---------- API: CSRF guard + session ----------
app.use('/api', (req, res, next) => {
  if (!['GET', 'HEAD'].includes(req.method) && req.get('X-Tendr') !== '1') return res.status(403).json({ error: 'Missing request header' });
  next();
});
app.get('/api/health', wrap(async () => { await one('SELECT 1'); return { ok: true }; }));
app.use('/api', async (req, res, next) => {
  try {
    const sid = cookies(req).tendr_session;
    const u = sid && await one('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=$1 AND s.expires_at > now() AND u.active', [sid]);
    if (!u) return res.status(401).json({ error: 'Please sign in' });
    req.user = u;
    next();
  } catch (e) { next(e); }
});
const role = (min) => (req, res, next) => (ROLE_RANK[req.user.role] >= ROLE_RANK[min] ? next() : res.status(403).json({ error: 'Your role cannot do this' }));

app.get('/api/me', wrap(async (req) => ({ user: userView(req.user), accountUrl: kc.accountUrl() })));
app.put('/api/me', wrap(async (req) => {
  const name = str(req.body?.name, 80); need(name, 400, 'Name is required');
  const u = await one('UPDATE users SET name=$1, title=$2, seed=$3 WHERE id=$4 RETURNING *', [name, str(req.body?.title, 80), Number(req.body?.seed) || 0, req.user.id]);
  if (u.sub && kc.keycloakConfigured()) await kc.updateSignIn(u.sub, { name }).catch(() => {});
  return { user: userView(u) };
}));

app.get('/api/bootstrap', wrap(async () => {
  const rows = await q(`${CASE_SQL} WHERE c.status <> 'resolved' OR c.resolved_at >= now() - interval '14 days' ORDER BY c.opened_at DESC`);
  const cs = await casesWithSteps(rows);
  return {
    cases: cs.map((x) => x.view),
    journeys: Object.fromEntries(cs.map(({ view, steps }) => {
      const assigned = {}, done = {};
      steps.forEach((s) => { if (s.assignee_id) assigned[s.step_index] = s.assignee_id; if (s.done) done[s.step_index] = true; });
      return [view.id, { assigned, done }];
    })),
    users: (await q('SELECT * FROM users ORDER BY active DESC, name')).map(userView),
    teams: await q('SELECT * FROM teams ORDER BY name'),
    companies: await q(`SELECT c.*, (SELECT count(*) FROM cases WHERE company_id=c.id)::int case_count,
      (SELECT count(*) FROM contacts WHERE company_id=c.id)::int contact_count FROM companies c ORDER BY name`),
    contacts: await q('SELECT * FROM contacts ORDER BY name'),
    articles: await q('SELECT * FROM articles ORDER BY pinned DESC, updated_at DESC'),
    hasSample: !!(await one('SELECT 1 FROM cases WHERE sample UNION ALL SELECT 1 FROM companies WHERE sample LIMIT 1')),
  };
}));

// ---------- cases ----------
function caseFields(b, cur = {}) {
  const has = (k) => b[k] !== undefined;
  const f = {
    title: str(has('title') ? b.title : cur.title, 160), summary: str(has('summary') ? b.summary : cur.summary, 4000),
    company_id: idOrNull(has('company_id') ? b.company_id : cur.company_id), contact_id: idOrNull(has('contact_id') ? b.contact_id : cur.contact_id),
    priority: pick(has('priority') ? b.priority : cur.priority, ['low', 'normal', 'high', 'urgent'], 'normal'),
    category: pick(has('category') ? b.category : cur.category, ['billing', 'integration', 'access', 'other'], 'other'),
    team_id: idOrNull(has('team') ? b.team : cur.team_id), owner_id: idOrNull(has('owner') ? b.owner : cur.owner_id),
    budget: Math.max(0, Number(has('budget') ? b.budget : cur.budget) || 0),
    sla_hours: Math.min(720, Math.max(1, Number(has('sla_hours') ? b.sla_hours : cur.sla_hours) || 24)),
  };
  need(f.title, 400, 'Title is required');
  return f;
}
const CASE_COLS = ['title', 'summary', 'company_id', 'contact_id', 'priority', 'category', 'team_id', 'owner_id', 'budget', 'sla_hours'];
app.post('/api/cases', role('agent'), wrap(async (req) => {
  const f = caseFields(req.body || {});
  const { id } = await one(`INSERT INTO cases (${CASE_COLS.join(',')}, created_by) VALUES (${CASE_COLS.map((_, i) => '$' + (i + 1)).join(',')}, $11) RETURNING id`,
    [...CASE_COLS.map((k) => f[k]), req.user.id]);
  if (f.owner_id) await q('INSERT INTO case_steps (case_id, step_index, assignee_id) VALUES ($1,0,$2)', [id, f.owner_id]);
  await log(req.user.id, 'case', id, 'created', f.title);
  return { case: await getCase(id) };
}));
app.get('/api/cases', wrap(async (req) => {
  const like = `%${str(req.query.q)}%`;
  const rows = await q(`${CASE_SQL} WHERE (c.title ILIKE $1 OR co.name ILIKE $1) AND ($2 = '' OR c.status = $2) ORDER BY c.opened_at DESC LIMIT 500`, [like, str(req.query.status)]);
  return { cases: (await casesWithSteps(rows)).map((x) => x.view) };
}));
app.get('/api/cases/:id', wrap(async (req) => { const c = await getCase(req.params.id); need(c, 404, 'Case not found'); return { case: c }; }));
app.put('/api/cases/:id', role('agent'), wrap(async (req) => {
  const cur = await one('SELECT * FROM cases WHERE id=$1', [req.params.id]); need(cur, 404, 'Case not found');
  const f = caseFields(req.body || {}, cur);
  const csat = req.body?.csat === null ? null : req.body?.csat !== undefined ? Math.min(5, Math.max(1, Number(req.body.csat) || 5)) : cur.csat;
  await q(`UPDATE cases SET ${CASE_COLS.map((k, i) => `${k}=$${i + 1}`).join(',')}, csat=$11, updated_at=now() WHERE id=$12`, [...CASE_COLS.map((k) => f[k]), csat, cur.id]);
  await log(req.user.id, 'case', cur.id, 'edited', f.title);
  return { case: await getCase(cur.id) };
}));
app.patch('/api/cases/:id/status', role('agent'), wrap(async (req) => {
  const cur = await one('SELECT * FROM cases WHERE id=$1', [req.params.id]); need(cur, 404, 'Case not found');
  const s = pick(req.body?.status, ['new', 'working', 'waiting', 'resolved'], null); need(s, 400, 'Unknown status');
  if (s !== cur.status) {
    await q(`UPDATE cases SET status=$1, status_changed_at=now(), updated_at=now(),
      first_reply_at=COALESCE(first_reply_at, CASE WHEN $1='new' THEN NULL ELSE now() END),
      resolved_at=CASE WHEN $1='resolved' THEN now() ELSE NULL END WHERE id=$2`, [s, cur.id]);
    await log(req.user.id, 'case', cur.id, 'status', `${cur.status} → ${s}`);
  }
  return { case: await getCase(cur.id) };
}));
app.delete('/api/cases/:id', role('manager'), wrap(async (req) => {
  const c = await one('DELETE FROM cases WHERE id=$1 RETURNING title', [req.params.id]); need(c, 404, 'Case not found');
  await log(req.user.id, 'case', Number(req.params.id), 'deleted', c.title);
  return { ok: true };
}));
app.put('/api/cases/:id/steps/:idx', role('agent'), wrap(async (req) => {
  const idx = Number(req.params.idx); need(Number.isInteger(idx) && idx >= 0 && idx < STEP_COUNT, 400, 'Unknown step');
  const c = await one('SELECT id FROM cases WHERE id=$1', [req.params.id]); need(c, 404, 'Case not found');
  const cur = (await one('SELECT * FROM case_steps WHERE case_id=$1 AND step_index=$2', [c.id, idx])) || { assignee_id: null, done: false };
  const assignee = req.body?.assignee !== undefined ? idOrNull(req.body.assignee) : cur.assignee_id;
  const done = req.body?.done !== undefined ? !!req.body.done : cur.done;
  await q(`INSERT INTO case_steps (case_id, step_index, assignee_id, done, done_at) VALUES ($1,$2,$3,$4, CASE WHEN $4 THEN now() END)
    ON CONFLICT (case_id, step_index) DO UPDATE SET assignee_id=EXCLUDED.assignee_id, done=EXCLUDED.done, done_at=EXCLUDED.done_at`, [c.id, idx, assignee, done]);
  await q('UPDATE cases SET updated_at=now() WHERE id=$1', [c.id]);
  await log(req.user.id, 'case', c.id, done && !cur.done ? 'step_done' : 'step_assigned', `step ${idx + 1}`);
  return { case: await getCase(c.id) };
}));
const COMMENT_SQL = 'SELECT cm.*, u.name user_name, u.seed user_seed FROM comments cm LEFT JOIN users u ON u.id=cm.user_id';
app.get('/api/cases/:id/comments', wrap(async (req) => ({
  comments: await q(`${COMMENT_SQL} WHERE case_id=$1 ORDER BY cm.created_at`, [req.params.id]),
  activity: await q("SELECT a.*, u.name user_name FROM activity a LEFT JOIN users u ON u.id=a.user_id WHERE entity='case' AND entity_id=$1 ORDER BY a.id DESC LIMIT 40", [req.params.id]),
})));
app.post('/api/cases/:id/comments', role('agent'), wrap(async (req) => {
  const body = str(req.body?.body, 4000); need(body, 400, 'Write something first');
  const c = await one('SELECT id FROM cases WHERE id=$1', [req.params.id]); need(c, 404, 'Case not found');
  const { id } = await one('INSERT INTO comments (case_id, user_id, body) VALUES ($1,$2,$3) RETURNING id', [c.id, req.user.id, body]);
  await q('UPDATE cases SET first_reply_at=COALESCE(first_reply_at, now()), updated_at=now() WHERE id=$1', [c.id]);
  await log(req.user.id, 'case', c.id, 'commented', body.slice(0, 80));
  return { comment: await one(`${COMMENT_SQL} WHERE cm.id=$1`, [id]) };
}));
app.delete('/api/comments/:id', role('agent'), wrap(async (req) => {
  const cm = await one('SELECT * FROM comments WHERE id=$1', [req.params.id]); need(cm, 404, 'Not found');
  need(cm.user_id === req.user.id || ROLE_RANK[req.user.role] >= 2, 403, 'Only the writer or a manager can delete this');
  await q('DELETE FROM comments WHERE id=$1', [cm.id]);
  return { ok: true };
}));

// ---------- companies / contacts / articles / teams ----------
function crud(route, table, fields, minWrite, minDelete) {
  const cols = fields.map(([k]) => k);
  const clean = (b) => Object.fromEntries(fields.map(([k, t]) => [k, t === 'id' ? idOrNull(b[k]) : t === 'bool' ? !!b[k]
    : t.startsWith('enum:') ? pick(b[k], t.slice(5).split('|'), t.slice(5).split('|')[0]) : str(b[k], t === 'text' ? 4000 : 200)]));
  const label = table.replace(/ies$/, 'y').replace(/s$/, '');
  app.post(`/api/${route}`, role(minWrite), wrap(async (req) => {
    const f = clean(req.body || {}); need(f[cols[0]], 400, `${cols[0][0].toUpperCase() + cols[0].slice(1)} is required`);
    if (table === 'articles') f.owner_id = req.user.id;
    const keys = Object.keys(f);
    const item = await one(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING *`, keys.map((k) => f[k]));
    await log(req.user.id, label, item.id, 'created', f[cols[0]]);
    return { item };
  }));
  app.put(`/api/${route}/:id`, role(minWrite), wrap(async (req) => {
    const cur = await one(`SELECT * FROM ${table} WHERE id=$1`, [req.params.id]); need(cur, 404, 'Not found');
    const f = clean({ ...cur, ...req.body }); need(f[cols[0]], 400, `${cols[0]} is required`);
    const item = await one(`UPDATE ${table} SET ${cols.map((k, i) => `${k}=$${i + 1}`).join(',')}${table === 'articles' ? ', updated_at=now()' : ''} WHERE id=$${cols.length + 1} RETURNING *`,
      [...cols.map((k) => f[k]), cur.id]);
    await log(req.user.id, label, cur.id, 'edited', f[cols[0]]);
    return { item };
  }));
  app.delete(`/api/${route}/:id`, role(minDelete), wrap(async (req) => {
    const cur = await one(`DELETE FROM ${table} WHERE id=$1 RETURNING *`, [req.params.id]); need(cur, 404, 'Not found');
    await log(req.user.id, label, cur.id, 'deleted', cur[cols[0]]);
    return { ok: true };
  }));
}
crud('companies', 'companies', [['name', 's'], ['industry', 's'], ['phone', 's'], ['email', 's'], ['website', 's'], ['address', 's'], ['notes', 'text']], 'agent', 'manager');
crud('contacts', 'contacts', [['name', 's'], ['company_id', 'id'], ['title', 's'], ['email', 's'], ['phone', 's'], ['notes', 'text']], 'agent', 'manager');
crud('articles', 'articles', [['title', 's'], ['body', 'text'], ['category', 'enum:other|billing|integration|access'], ['status', 'enum:draft|review|published'], ['pinned', 'bool']], 'agent', 'manager');
crud('teams', 'teams', [['name', 's'], ['description', 's']], 'admin', 'admin');

// ---------- people (admin): Tendr role + their Keycloak sign-in ----------
app.post('/api/users', role('admin'), wrap(async (req) => {
  const b = req.body || {};
  const name = str(b.name, 80), email = str(b.email, 120).toLowerCase(), pw = String(b.password || '');
  need(name && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 400, 'Name and a valid email are required');
  need(pw.length >= 8, 400, 'Temporary password must be at least 8 characters');
  need(kc.keycloakConfigured(), 503, 'Keycloak is not set up for Tendr yet');
  need(!(await one('SELECT 1 FROM users WHERE lower(email)=$1', [email])), 409, 'Someone with that email is already in Tendr');
  const sub = await kc.createSignIn({ name, email, password: pw });
  const u = await one('INSERT INTO users (sub,name,email,role,title,seed) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
    [sub, name, email, pick(b.role, ['admin', 'manager', 'agent', 'viewer'], 'agent'), str(b.title, 80), Math.floor(Math.random() * 18)]);
  await log(req.user.id, 'user', u.id, 'created', email);
  return { user: userView(u) };
}));
app.put('/api/users/:id', role('admin'), wrap(async (req) => {
  const u = await one('SELECT * FROM users WHERE id=$1', [req.params.id]); need(u, 404, 'Not found');
  const b = req.body || {};
  const r = pick(b.role, ['admin', 'manager', 'agent', 'viewer'], u.role);
  const active = b.active === undefined ? u.active : !!b.active;
  if (u.id === req.user.id) need(r === 'admin' && active, 400, 'You cannot remove your own admin access');
  const name = str(b.name ?? u.name, 80) || u.name;
  const nu = await one('UPDATE users SET name=$1, title=$2, role=$3, active=$4 WHERE id=$5 RETURNING *', [name, str(b.title ?? u.title, 80), r, active, u.id]);
  if (u.sub && kc.keycloakConfigured()) {
    await kc.updateSignIn(u.sub, { name, enabled: active });
    if (!active) { await kc.signOutEverywhere(u.sub).catch(() => {}); await q('DELETE FROM sessions WHERE user_id=$1', [u.id]); }
    if (b.password) { need(String(b.password).length >= 8, 400, 'Temporary password must be at least 8 characters'); await kc.resetPassword(u.sub, String(b.password)); }
  } else if (!u.sub && b.invite && kc.keycloakConfigured()) {
    // a person added before (e.g. sample crew) gets a sign-in now
    need(String(b.password || '').length >= 8, 400, 'Temporary password must be at least 8 characters');
    const sub = (await kc.findSignIn(u.email)) || (await kc.createSignIn({ name, email: u.email, password: String(b.password) }));
    await q('UPDATE users SET sub=$1 WHERE id=$2', [sub, u.id]);
  }
  await log(req.user.id, 'user', u.id, 'edited', u.email);
  return { user: userView(await one('SELECT * FROM users WHERE id=$1', [u.id])) };
}));

// ---------- reports / activity ----------
app.get('/api/reports', wrap(async (req) => {
  const days = Math.min(90, Math.max(7, Number(req.query.days) || 14));
  const tz = process.env.TZ_REPORTS || 'Asia/Kolkata';
  const series = await q(`SELECT to_char(d, 'YYYY-MM-DD') AS day,
      (SELECT count(*) FROM cases WHERE (opened_at AT TIME ZONE $2)::date = d)::int opened,
      (SELECT count(*) FROM cases WHERE (resolved_at AT TIME ZONE $2)::date = d)::int resolved
    FROM generate_series((now() AT TIME ZONE $2)::date - ($1::int - 1), (now() AT TIME ZONE $2)::date, interval '1 day') d`, [days, tz]);
  const drivers = async (d) => {
    const rows = await q(`SELECT category, count(*)::int n FROM cases WHERE opened_at >= now() - make_interval(days => $1) GROUP BY category`, [d]);
    const total = rows.reduce((s, r) => s + r.n, 0);
    return { total, rows: ['billing', 'integration', 'access', 'other'].map((k) => {
      const n = rows.find((r) => r.category === k)?.n || 0; return { category: k, n, pct: total ? Math.round((n / total) * 100) : 0 };
    }) };
  };
  const fr = (await one(`SELECT avg(extract(epoch FROM first_reply_at - opened_at) / 3600) h FROM cases WHERE first_reply_at IS NOT NULL AND opened_at >= now() - interval '30 days'`)).h;
  const cs = (await one(`SELECT avg(csat) v FROM cases WHERE csat IS NOT NULL AND resolved_at >= now() - interval '90 days'`)).v;
  const today = await one(`SELECT (SELECT count(*) FROM cases WHERE (opened_at AT TIME ZONE $1)::date = (now() AT TIME ZONE $1)::date)::int opened,
    (SELECT count(*) FROM cases WHERE (resolved_at AT TIME ZONE $1)::date = (now() AT TIME ZONE $1)::date)::int resolved`, [tz]);
  return { series, drivers: { 30: await drivers(30), 90: await drivers(90) }, firstReplyHours: fr ? Math.round(fr * 10) / 10 : null, csat: cs ? Math.round(cs * 10) / 10 : null, today };
}));
app.get('/api/activity', wrap(async (req) => ({
  activity: await q('SELECT a.*, u.name user_name, u.seed user_seed FROM activity a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT $1', [Math.min(200, Number(req.query.limit) || 30)]),
})));

// ---------- CSV export ----------
const csv = (rows, cols) => '﻿' + [cols.map((c) => c[0]).join(','), ...rows.map((r) => cols.map(([, k]) => {
  let v = typeof k === 'function' ? k(r) : r[k]; v = v == null ? '' : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // spreadsheet formula guard
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}).join(','))].join('\r\n');
app.get('/api/export/:what', wrap(async (req, res) => {
  const send = (name, body) => { res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`); res.send(body); };
  const users = Object.fromEntries((await q('SELECT id, name FROM users')).map((u) => [u.id, u.name]));
  const teams = Object.fromEntries((await q('SELECT id, name FROM teams')).map((t) => [t.id, t.name]));
  const what = req.params.what.replace(/\.csv$/, '');
  if (what === 'cases') {
    const rows = (await casesWithSteps(await q(`${CASE_SQL} ORDER BY c.opened_at DESC`))).map((x) => x.view);
    return send('tendr-cases', csv(rows, [['ID', 'id'], ['Title', 'title'], ['Client', 'client'], ['Contact', 'contact'], ['Status', 'status'], ['Priority', 'priority'],
      ['Category', 'category'], ['Team', (r) => teams[r.team]], ['Owner', (r) => users[r.owner]], ['Budget', 'budget'], ['SLA hours', 'sla_hours'],
      ['Late', (r) => (r.late ? 'yes' : '')], ['Progress %', 'progress'], ['CSAT', 'csat'], ['Opened', 'opened_at'], ['Resolved', 'resolved_at'], ['Summary', 'summary']]));
  }
  if (what === 'companies') return send('tendr-clients', csv(await q('SELECT * FROM companies ORDER BY name'),
    [['ID', 'id'], ['Name', 'name'], ['Industry', 'industry'], ['Phone', 'phone'], ['Email', 'email'], ['Website', 'website'], ['Address', 'address'], ['Notes', 'notes']]));
  if (what === 'contacts') return send('tendr-contacts', csv(await q('SELECT ct.*, co.name company FROM contacts ct LEFT JOIN companies co ON co.id=ct.company_id ORDER BY ct.name'),
    [['ID', 'id'], ['Name', 'name'], ['Company', 'company'], ['Title', 'title'], ['Email', 'email'], ['Phone', 'phone'], ['Notes', 'notes']]));
  throw new HttpError(404, 'Unknown export');
}));

// ---------- admin tools ----------
app.post('/api/admin/sample', role('admin'), wrap(async (req) => {
  if (req.body?.action === 'remove') { await removeSample(); await log(req.user.id, 'system', null, 'removed_sample'); }
  else { await q("DELETE FROM meta WHERE key='sample_seeded'"); await seedSample(req.user.id); await log(req.user.id, 'system', null, 'added_sample'); }
  return { ok: true };
}));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// ---------- screens ----------
app.use(express.static(DIST, { index: false, maxAge: '1y', setHeaders: (res, p) => { if (p.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); } }));
app.get('*', (req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(DIST, 'index.html')); });

// ---------- start ----------
await migrate();
if (process.env.TENDR_SAMPLE_DATA !== 'false') await seedSample();
if (!kc.keycloakConfigured()) console.warn('[tendr] KEYCLOAK_CLIENT_SECRET is not set: sign-in will not work');
const server = app.listen(PORT, HOST, () => console.log(`[tendr] listening on http://${HOST}:${PORT} (public ${APP_URL})`));
const stop = () => server.close(() => pool.end().then(() => process.exit(0)));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
