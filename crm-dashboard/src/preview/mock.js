// Preview build only (VITE_PREVIEW=1): answers the app's /api calls inside the browser, with the same
// rules and sample data as server/index.js + server/seed.js, so the screens can be tried without the
// server, PostgreSQL or Keycloak. Changes are kept in this browser (localStorage) until "Reset preview".
const STEP_COUNT = 18;
const KEY = 'tendr-preview-v1';
const RANK = { viewer: 0, agent: 1, manager: 2, admin: 3 };
const now = () => Date.now();
const iso = (t) => (t == null ? null : new Date(t).toISOString());
const ago = (mins) => now() - mins * 60000;

let S = null;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* full or private: keep in memory */ } };
const nid = () => ++S.next;

function seed() {
  S = { next: 1, users: [], teams: [], companies: [], contacts: [], cases: [], steps: {}, comments: [], articles: [], activity: [] };
  S.users.push({ id: nid(), name: 'You (preview)', email: 'you@tendr.preview', role: 'admin', title: 'Owner', seed: 6, active: true, linked: true, sample: false });
  S.me = S.users[0].id;
  seedSample();
}

function seedSample() {
  let r = 7; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const staff = [['Amara Osei', 'Support lead', 'manager', 3], ['Lukas Brandt', 'Billing specialist', 'agent', 11], ['Mei Ishikawa', 'Success manager', 'agent', 7],
    ['Dante Rivers', 'Tier 1 agent', 'agent', 14], ['Inês Carvalho', 'QA engineer', 'agent', 5], ['Omar Farouk', 'Integrations engineer', 'agent', 9],
    ['Kiran Patel', 'Solutions architect', 'agent', 2], ['Hana Seo', 'Tier 1 agent', 'agent', 16], ['Nils Ekberg', 'Senior engineer', 'agent', 8], ['Zara Ahmed', 'Tier 2 agent', 'agent', 12]];
  const uids = staff.map(([name, title, role, seed]) => {
    const u = { id: nid(), name, title, role, seed, active: true, linked: false, sample: true,
      email: name.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(' ', '.') + '@sample.tendr' };
    S.users.push(u); return u.id;
  });
  const tids = [['Team Cedar', 'Front-line support'], ['Team Slate', 'Billing & accounts'], ['Team Ember', 'Engineering escalations']].map(([name, description]) => {
    const ex = S.teams.find((t) => t.name === name); if (ex) return ex.id;
    const t = { id: nid(), name, description }; S.teams.push(t); return t.id;
  });
  const names = ['Bluepeak Outfitters', 'Riverstone Clinic', 'Copper & Pine', 'Lanternfield', 'Harbor Mutual', 'Northlight Studio', 'Trailmark',
    'Granite Freight', 'Willow & Wren', 'Skyline Air', 'Parcelwise', 'Mosaic Labs', 'Fernway Goods', 'Brightfold'];
  const cids = names.map((n, i) => {
    const c = { id: nid(), name: n, industry: ['Retail', 'Healthcare', 'Software', 'Logistics', 'Finance'][i % 5], email: `hello@${n.toLowerCase().replace(/[^a-z]/g, '')}.example`,
      phone: `+91 90000 ${String(10000 + i * 731).slice(0, 5)}`, website: '', address: '', notes: '', sample: true };
    S.companies.push(c);
    S.contacts.push({ id: nid(), company_id: c.id, name: ['Priya Nair', 'Tom Becker', 'Ana Ruiz', 'Sam Okoye', 'Lea Martin', 'Raj Iyer', 'Eva Novak'][i % 7],
      title: 'Operations', email: `contact${i}@example.com`, phone: '', notes: '', sample: true });
    return c.id;
  });
  const open = [
    ['Payouts not reconciling', 0, 'new', 30, 'billing', 1, 'Payout batches from the payment provider stop matching ledger entries after the nightly cut-over.', 18400, 'high'],
    ['Magic link expires instantly', 1, 'new', 10, 'access', 0, 'Sign-in links are rejected as expired the moment users open them from mobile mail apps.', 6200, 'normal'],
    ['Webhook storm on retries', 2, 'new', 25, 'integration', 2, 'Failed webhook deliveries are retried without backoff, flooding the client endpoint.', 12900, 'high'],
    ['PDF export hangs', 3, 'new', 1800, 'other', 0, 'Exports over 200 pages stall at the rendering step and never finish.', 4800, 'normal'],
    ['Licence count drift', 4, 'new', 42, 'billing', 1, 'Seat totals on invoices do not match the active users shown in admin.', 9100, 'normal'],
    ['Shared calendar duplicates', 5, 'working', 300, 'integration', 0, 'Recurring events appear twice when a calendar is shared across workspaces.', 7300, 'normal'],
    ['Delayed mobile alerts', 6, 'working', 500, 'integration', 2, 'Push notifications arrive several minutes late on Android devices.', 15600, 'high'],
    ['API throttling spikes', 7, 'working', 200, 'integration', 2, 'Bursty 429 responses during the morning sync window.', 21000, 'urgent'],
    ['Import freezes at 90%', 8, 'working', 420, 'other', 2, 'CSV imports with custom fields stall just before completion.', 8800, 'normal'],
    ['Credit note missing', 9, 'waiting', 2400, 'billing', 1, 'A refund was approved but no credit note was generated for the client.', 5400, 'normal'],
    ['Permissions lost on upgrade', 10, 'waiting', 140, 'access', 0, 'Custom roles revert to defaults after a plan upgrade.', 6900, 'normal'],
    ['Dashboards load slowly', 11, 'waiting', 90, 'other', 2, 'Analytics dashboards take over 20 seconds to render for large accounts.', 11200, 'low'],
  ];
  const add = (c) => { const x = { id: nid(), contact_id: null, csat: null, sample: true, created_by: S.me, updated_at: now(), ...c }; S.cases.push(x); return x.id; };
  open.forEach(([title, ci, status, mins, category, ti, summary, budget, priority], k) => {
    const id = add({ title, summary, company_id: cids[ci], status, priority, category, team_id: tids[ti], owner_id: uids[k % uids.length], budget, sla_hours: 24,
      opened_at: ago(mins + 60 * (k % 5)), status_changed_at: ago(mins), first_reply_at: status === 'new' ? null : ago(mins + 50), resolved_at: null });
    const depth = { new: 1, working: 6, waiting: 9 }[status];
    S.steps[id] = {};
    for (let i = 0; i < depth + 2; i++) S.steps[id][i] = { assignee_id: uids[(k * 3 + i) % uids.length], done: i < depth };
  });
  const cats = ['billing', 'billing', 'billing', 'integration', 'integration', 'access', 'other'];
  for (let d = 90; d >= 1; d--) {
    const n = Math.round(10 + Math.sin(d / 3) * 4 + rnd() * 5);
    for (let k = 0; k < n; k++) {
      const om = d * 1440 + Math.round(rnd() * 600); const rm = Math.max(1, om - Math.round(60 + rnd() * 2000));
      const id = add({ title: `${['Billing query', 'Sync error', 'Login trouble', 'Export issue'][k % 4]} #${d}${k}`, summary: 'Sample resolved case.',
        company_id: cids[(d + k) % cids.length], status: 'resolved', priority: 'normal', category: cats[Math.floor(rnd() * cats.length)], team_id: tids[k % 3],
        owner_id: uids[(d + k) % uids.length], budget: Math.round(1000 + rnd() * 9000), sla_hours: 24, opened_at: ago(om), status_changed_at: ago(rm),
        first_reply_at: ago(om - 30 - Math.round(rnd() * 120)), resolved_at: ago(rm), csat: rnd() > 0.15 ? 5 : 3 + Math.round(rnd()) });
      if (d <= 15) { S.steps[id] = {}; for (let i = 0; i < STEP_COUNT; i++) S.steps[id][i] = { assignee_id: uids[(i + k) % uids.length], done: true }; }
    }
  }
  [['Reconciling payouts with your ledger', 'billing', 'review', true], ['When refunds do not settle', 'billing', 'draft', false],
    ['Seats, licences and proration', 'billing', 'published', false], ['Roles after a plan upgrade', 'access', 'published', false],
    ['Fixing sign-in link problems', 'access', 'published', false], ['Webhook retries and backoff', 'integration', 'published', false]]
    .forEach(([title, category, status, pinned], i) => S.articles.push({ id: nid(), title, body: `Step-by-step guide: ${title.toLowerCase()}.`, category, status, pinned,
      owner_id: uids[(i * 2) % uids.length], sample: true, updated_at: ago(60 * 24 * (i + 1)) }));
}

function removeSample() {
  const gone = new Set(S.cases.filter((c) => c.sample).map((c) => c.id));
  S.cases = S.cases.filter((c) => !c.sample); gone.forEach((id) => delete S.steps[id]);
  S.comments = S.comments.filter((c) => !gone.has(c.case_id));
  for (const t of ['contacts', 'companies', 'articles']) S[t] = S[t].filter((x) => !x.sample);
  if (S.leads) { const gl = new Set(S.leads.filter((l) => l.sample).map((l) => l.id)); S.leads = S.leads.filter((l) => !l.sample); S.messages = S.messages.filter((x) => !gl.has(x.lead_id)); }
  const su = new Set(S.users.filter((u) => u.sample).map((u) => u.id));
  S.users = S.users.filter((u) => !u.sample);
  S.cases.forEach((c) => { if (su.has(c.owner_id)) c.owner_id = null; });
  S.teams = S.teams.filter((t) => !['Team Cedar', 'Team Slate', 'Team Ember'].includes(t.name) || S.cases.some((c) => c.team_id === t.id));
}

// ---------- views (as server/index.js) ----------
class E extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const need = (c, s, m) => { if (!c) throw new E(s, m); };
const str = (v, max = 500) => (v == null ? '' : String(v).trim().slice(0, max));
const pick = (v, a, d) => (a.includes(v) ? v : d);
const idOrNull = (v) => (v === '' || v == null ? null : Number.isInteger(Number(v)) ? Number(v) : null);
const byId = (list, id) => list.find((x) => x.id === Number(id));
const me = () => byId(S.users, S.me);
const userView = ({ id, name, email, role, title, seed, active, linked, sample }) => ({ id, name, email, role, title, seed, active, linked, sample });
function caseView(c) {
  const st = Object.values(S.steps[c.id] || {});
  return { id: c.id, title: c.title, summary: c.summary, status: c.status, priority: c.priority, category: c.category,
    company_id: c.company_id, client: byId(S.companies, c.company_id)?.name || '—', contact_id: c.contact_id, contact: byId(S.contacts, c.contact_id)?.name || null,
    team: c.team_id, owner: c.owner_id, budget: c.budget, sla_hours: c.sla_hours, csat: c.csat,
    opened_at: iso(c.opened_at), resolved_at: iso(c.resolved_at), updated_at: iso(c.updated_at),
    minutes: Math.max(0, Math.round((now() - c.status_changed_at) / 60000)), progress: Math.round((st.filter((s) => s.done).length / STEP_COUNT) * 100),
    late: c.status !== 'resolved' && now() - c.opened_at > c.sla_hours * 3600e3, seed: (c.company_id || c.id) * 3 + 1, sample: c.sample };
}
const log = (entity, entity_id, action, detail = '') => S.activity.push({ id: nid(), user_id: S.me, entity, entity_id, action, detail, created_at: now() });
const actView = (a) => ({ ...a, created_at: iso(a.created_at), user_name: byId(S.users, a.user_id)?.name || null, user_seed: byId(S.users, a.user_id)?.seed });
const commentView = (c) => ({ ...c, created_at: iso(c.created_at), user_name: byId(S.users, c.user_id)?.name || null, user_seed: byId(S.users, c.user_id)?.seed });
const role = (min) => need(RANK[me().role] >= RANK[min], 403, 'Your role cannot do this');
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function caseFields(b, cur = {}) {
  const has = (k) => b[k] !== undefined;
  const f = { title: str(has('title') ? b.title : cur.title, 160), summary: str(has('summary') ? b.summary : cur.summary, 4000),
    company_id: idOrNull(has('company_id') ? b.company_id : cur.company_id), contact_id: idOrNull(has('contact_id') ? b.contact_id : cur.contact_id),
    priority: pick(has('priority') ? b.priority : cur.priority, ['low', 'normal', 'high', 'urgent'], 'normal'),
    category: pick(has('category') ? b.category : cur.category, ['billing', 'integration', 'access', 'other'], 'other'),
    team_id: idOrNull(has('team') ? b.team : cur.team_id), owner_id: idOrNull(has('owner') ? b.owner : cur.owner_id),
    budget: Math.max(0, Number(has('budget') ? b.budget : cur.budget) || 0),
    sla_hours: Math.min(720, Math.max(1, Number(has('sla_hours') ? b.sla_hours : cur.sla_hours) || 24)) };
  need(f.title, 400, 'Title is required');
  return f;
}
const CRUD = {
  companies: [[['name', 's'], ['industry', 's'], ['phone', 's'], ['email', 's'], ['website', 's'], ['address', 's'], ['notes', 'text']], 'agent', 'manager', 'company'],
  contacts: [[['name', 's'], ['company_id', 'id'], ['title', 's'], ['email', 's'], ['phone', 's'], ['notes', 'text']], 'agent', 'manager', 'contact'],
  articles: [[['title', 's'], ['body', 'text'], ['category', 'enum:other|billing|integration|access'], ['status', 'enum:draft|review|published'], ['pinned', 'bool']], 'agent', 'manager', 'article'],
  teams: [[['name', 's'], ['description', 's']], 'admin', 'admin', 'team'],
};
const clean = (fields, b) => Object.fromEntries(fields.map(([k, t]) => [k, t === 'id' ? idOrNull(b[k]) : t === 'bool' ? !!b[k]
  : t.startsWith('enum:') ? pick(b[k], t.slice(5).split('|'), t.slice(5).split('|')[0]) : str(b[k], t === 'text' ? 4000 : 200)]));


// ---------- leads, inbox, WhatsApp (as server/leads.js; WhatsApp is simulated in the preview) ----------
const STAGES = ['NEW', 'CONTACTED', 'QUALIFIED', 'QUOTE', 'WON', 'LOST'];
const SOURCES = ['MANUAL', 'WHATSAPP', 'CALL', 'SMS', 'EMAIL', 'INSTAGRAM', 'FACEBOOK', 'WEB', 'IMPORT'];
const normalPhone = (v) => { let d = String(v || '').replace(/\D/g, ''); if (d.length === 11 && d.startsWith('0')) d = d.slice(1); if (d.length === 10 && /^[6-9]/.test(d)) d = '91' + d; return /^[0-9]{8,15}$/.test(d) ? d : null; };
function seedLeads() {
  S.leads ||= []; S.messages ||= [];
  if (S.channel === undefined) S.channel = { status: 'CONNECTED', phone_number_id: '100200300', waba_id: '400500', display_phone: '+91 98000 00000 (preview)', verified_name: 'Your business', last_event_at: now() };
  const staff = S.users.filter((u) => u.sample).map((u) => u.id);
  const rows = [
    ['Meera Kulkarni', '919800011101', 'WHATSAPP', 'NEW', 45000, 'Bulk order enquiry', [['IN', 'WHATSAPP', 'Hi, do you deliver to Pune? Need pricing for 200 units.', 35], ['IN', 'WHATSAPP', 'Also need GST invoice.', 33]], 2],
    ['Arjun Shetty', '919800011102', 'WHATSAPP', 'CONTACTED', 120000, 'Ad: Diwali offer', [['IN', 'WHATSAPP', 'Saw your Diwali offer, is it still on?', 300], ['OUT', 'WHATSAPP', 'Yes! It runs till Sunday. Shall I send the catalogue?', 290], ['IN', 'WHATSAPP', 'Please send', 120]], 1],
    ['Fatima Sheikh', '919800011103', 'INSTAGRAM', 'NEW', 18000, 'Instagram DM', [['IN', 'INSTAGRAM', 'Price for the gift hamper?', 80]], 1],
    ['Rohit Verma', '919800011104', 'CALL', 'QUALIFIED', 260000, 'Missed call', [['IN', 'CALL', 'Missed call, 0:00', 1500], ['OUT', 'CALL', 'Called back: wants annual contract for 3 outlets.', 1440]], 0],
    ['Sneha Pillai', '919800011105', 'EMAIL', 'QUOTE', 340000, 'Website contact form', [['IN', 'EMAIL', 'Requesting a formal quote for 12 months of service.', 4200], ['OUT', 'EMAIL', 'Quote TQ-118 sent, valid 15 days.', 2900]], 0],
    ['Kabir Malhotra', '919800011106', 'FACEBOOK', 'CONTACTED', 60000, 'Lead form: Winter sale', [['IN', 'FACEBOOK', 'Interested in winter sale bundle', 2000], ['OUT', 'WHATSAPP', 'Thanks Kabir, sharing details on WhatsApp.', 1900]], 0],
    ['Ishita Rao', '919800011107', 'SMS', 'NEW', 25000, 'Missed-call number', [['IN', 'SMS', 'Pls call me back re: membership', 600]], 1],
    ['Vikram Joshi', '919800011108', 'WEB', 'QUALIFIED', 180000, 'Pricing page', [], 0],
    ['Ananya Das', '919800011109', 'WHATSAPP', 'QUOTE', 95000, 'Click-to-WhatsApp ad', [['IN', 'WHATSAPP', 'Can you do 10% off if I pay upfront?', 200], ['OUT', 'WHATSAPP', 'Let me check with my manager and confirm today.', 190]], 0],
    ['Nikhil Bansal', '919800011110', 'MANUAL', 'WON', 210000, 'Referral', [['OUT', 'CALL', 'Closed on call, advance paid.', 3000]], 0],
    ['Pooja Menon', '919800011111', 'INSTAGRAM', 'LOST', 40000, 'Instagram DM', [['IN', 'INSTAGRAM', 'Found a cheaper option, thanks', 5000]], 0],
    ['Siddharth Gupta', '919800011112', 'WHATSAPP', 'CONTACTED', 75000, 'QR at store', [['IN', 'WHATSAPP', 'Hello, I scanned the QR at your store', 1600], ['OUT', 'WHATSAPP', 'Welcome Siddharth! How can we help?', 1590]], 0],
  ];
  rows.forEach(([name, phone, source, stage, value, detail, msgs, unread], i) => {
    const last = msgs[msgs.length - 1]; const lastIn = msgs.filter((x) => x[0] === 'IN').at(-1);
    const next = ['WON', 'LOST'].includes(stage) ? null : i % 3 === 0 ? ago(60) : i % 3 === 1 ? ago(-1440) : null;
    const l = { id: nid(), name, phone, email: '', company: '', source, source_detail: detail, stage, value, owner_id: staff.length ? staff[i % staff.length] : S.me,
      next_at: next, next_note: next ? 'Follow up on price' : '', notes: '', lost_reason: stage === 'LOST' ? 'Price' : '', company_id: null, contact_id: null,
      unread, last_message_at: last ? ago(last[3]) : null, last_inbound_at: lastIn ? ago(lastIn[3]) : null,
      last_preview: last ? (last[0] === 'OUT' ? 'You: ' : '') + last[2] : '', last_channel: last ? last[1] : null, sample: true,
      created_at: ago((msgs[0]?.[3] || 3000) + 10), updated_at: ago(last ? last[3] : 2000), stage_changed_at: ago(last ? last[3] : 2000) };
    S.leads.push(l);
    msgs.forEach(([dir, ch, body, mins]) => S.messages.push({ id: nid(), lead_id: l.id, channel: ch, direction: dir, kind: 'text', body, status: dir === 'IN' ? 'received' : ch === 'WHATSAPP' ? 'read' : 'logged', error: null, user_id: dir === 'IN' ? null : l.owner_id, created_at: ago(mins) }));
  });
}
const leadView = (l) => ({ id: l.id, name: l.name, phone: l.phone, email: l.email, company: l.company, source: l.source, source_detail: l.source_detail, stage: l.stage, value: l.value,
  owner: l.owner_id, company_id: l.company_id, contact_id: l.contact_id, next_at: iso(l.next_at), next_note: l.next_note, notes: l.notes, lost_reason: l.lost_reason, unread: l.unread,
  last_message_at: iso(l.last_message_at), last_inbound_at: iso(l.last_inbound_at), last_preview: l.last_preview, last_channel: l.last_channel, created_at: iso(l.created_at), updated_at: iso(l.updated_at), sample: l.sample,
  window_open: !!l.last_inbound_at && now() - l.last_inbound_at < 24 * 3600e3, due: !!l.next_at && l.next_at <= now() && !['WON', 'LOST'].includes(l.stage) });
const msgView = (m) => ({ ...m, created_at: iso(m.created_at) });
const TEMPLATES = [{ name: 'follow_up', language: 'en', category: 'MARKETING', body: 'Hi {{1}}, just checking in about {{2}}. Any questions?', params: 2 },
  { name: 'quote_ready', language: 'en', category: 'UTILITY', body: 'Hi {{1}}, your quote is ready. Reply here to go ahead.', params: 1 }];
function leadFields(b, cur = {}) {
  const has = (k) => b[k] !== undefined;
  const phone = has('phone') ? (b.phone ? normalPhone(b.phone) : null) : cur.phone ?? null;
  need(!has('phone') || !b.phone || phone, 400, 'That phone number does not look right');
  const v = has('value') ? (b.value === '' || b.value == null ? null : Math.round(Number(String(b.value).replace(/[,₹\s]/g, '')))) : cur.value ?? null;
  const when = has('next_at') ? (b.next_at ? new Date(b.next_at).getTime() : null) : cur.next_at ?? null;
  return { name: str(has('name') ? b.name : cur.name, 120), phone, email: str(has('email') ? b.email : cur.email, 200).toLowerCase(), company: str(has('company') ? b.company : cur.company, 120),
    source: pick(has('source') ? b.source : cur.source, SOURCES, 'MANUAL'), source_detail: str(has('source_detail') ? b.source_detail : cur.source_detail, 160),
    stage: pick(has('stage') ? b.stage : cur.stage, STAGES, 'NEW'), value: Number.isFinite(v) && v >= 0 ? v : null, owner_id: has('owner') ? idOrNull(b.owner) : cur.owner_id ?? null,
    next_at: Number.isFinite(when) ? when : null, next_note: str(has('next_note') ? b.next_note : cur.next_note, 200), notes: str(has('notes') ? b.notes : cur.notes, 4000), lost_reason: cur.lost_reason || '' };
}
function leadRoute(method, path, query, b) {
  let m;
  const open = (l) => !['WON', 'LOST'].includes(l.stage);
  const leadOr404 = (id) => { const l = byId(S.leads, id); need(l, 404, 'Lead not found'); return l; };
  if (path === '/api/leads' && method === 'GET') {
    const t = str(query.get('q'), 80).toLowerCase(); const cut = now() - 30 * 864e5;
    const list = S.leads.filter((l) => (STAGES.includes(query.get('stage')) ? l.stage === query.get('stage') : open(l) || l.stage_changed_at > cut)
      && (!SOURCES.includes(query.get('source')) || l.source === query.get('source')) && (query.get('owner') !== 'me' || l.owner_id === S.me)
      && (!t || [l.name, l.company, l.email, l.phone].join(' ').toLowerCase().includes(t))).sort((a, c) => c.updated_at - a.updated_at);
    const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
    const won = S.leads.filter((l) => l.stage === 'WON' && l.stage_changed_at >= month.getTime());
    const src = {}; S.leads.filter((l) => l.created_at > cut).forEach((l) => { src[l.source] ||= { source: l.source, n: 0, won: 0 }; src[l.source].n++; if (l.stage === 'WON') src[l.source].won++; });
    return { leads: list.map(leadView), totals: { open: S.leads.filter(open).length, open_value: S.leads.filter(open).reduce((a, l) => a + (l.value || 0), 0), won_month: won.length,
      won_value: won.reduce((a, l) => a + (l.value || 0), 0), due: S.leads.filter((l) => open(l) && l.next_at && l.next_at <= now()).length },
      bySource: Object.values(src).sort((a, c) => c.n - a.n) };
  }
  if (path === '/api/leads' && method === 'POST') {
    role('agent'); const f = leadFields(b); need(f.name || f.phone || f.email, 400, 'Give the lead a name, phone or email');
    f.name ||= f.phone ? '+' + f.phone : f.email;
    if (f.phone) { const dup = S.leads.find((l) => l.phone === f.phone); need(!dup, 409, `${dup?.name} already has this number`); }
    if (b.owner === undefined) f.owner_id = S.me;
    const l = { id: nid(), ...f, company_id: null, contact_id: null, unread: 0, last_message_at: null, last_inbound_at: null, last_preview: '', last_channel: null, sample: false, created_at: now(), updated_at: now(), stage_changed_at: now() };
    S.leads.push(l); log('lead', l.id, 'created', l.name); return { lead: leadView(l) };
  }
  if ((m = path.match(/^\/api\/leads\/(\d+)$/))) {
    const l = leadOr404(m[1]);
    if (method === 'GET') return { lead: leadView(l), messages: S.messages.filter((x) => x.lead_id === l.id).sort((a, c) => a.id - c.id).slice(-300).map(msgView) };
    if (method === 'PUT') {
      role('agent'); const f = leadFields(b, l); need(f.name, 400, 'Name is required');
      if (f.phone && f.phone !== l.phone) { const dup = S.leads.find((x) => x.phone === f.phone && x !== l); need(!dup, 409, `${dup?.name} already has this number`); }
      if (f.stage !== l.stage) l.stage_changed_at = now();
      Object.assign(l, f, { updated_at: now() }); log('lead', l.id, 'edited', l.name); return { lead: leadView(l) };
    }
    if (method === 'DELETE') { role('manager'); S.leads = S.leads.filter((x) => x !== l); S.messages = S.messages.filter((x) => x.lead_id !== l.id); log('lead', l.id, 'deleted', l.name); return { ok: true }; }
  }
  if ((m = path.match(/^\/api\/leads\/(\d+)\/stage$/))) {
    role('agent'); const l = leadOr404(m[1]); const st = pick(b.stage, STAGES, null); need(st, 400, 'Unknown stage');
    if (st !== l.stage) { log('lead', l.id, 'moved', `${l.name} → ${st.toLowerCase()}`); l.stage_changed_at = now(); }
    Object.assign(l, { stage: st, lost_reason: st === 'LOST' ? str(b.lost_reason, 200) : '', updated_at: now() }); if (!open(l)) l.next_at = null;
    return { lead: leadView(l) };
  }
  if ((m = path.match(/^\/api\/leads\/(\d+)\/read$/))) { const l = leadOr404(m[1]); l.unread = 0; return { lead: leadView(l) }; }
  if ((m = path.match(/^\/api\/leads\/(\d+)\/convert$/))) {
    role('agent'); const l = leadOr404(m[1]); need(!l.company_id, 409, 'This lead is already a client');
    const co = { id: nid(), name: l.company || l.name, industry: '', email: l.email, phone: l.phone ? '+' + l.phone : '', website: '', address: '', notes: `From lead #${l.id}`, sample: false };
    S.companies.push(co); const ct = { id: nid(), company_id: co.id, name: l.name, title: '', email: l.email, phone: co.phone, notes: '', sample: false }; S.contacts.push(ct);
    if (l.stage !== 'WON') l.stage_changed_at = now();
    Object.assign(l, { company_id: co.id, contact_id: ct.id, stage: 'WON', next_at: null, updated_at: now() }); log('lead', l.id, 'converted', `${l.name} → client ${co.name}`);
    return { lead: leadView(l), company: co, contact: ct };
  }
  if (path === '/api/inbox') {
    const t = str(query.get('q'), 80).toLowerCase(); const f = query.get('filter'); const ch = query.get('channel');
    const threads = S.leads.filter((l) => l.last_message_at && (!ch || l.last_channel === ch) && (f !== 'unread' || l.unread > 0) && (f !== 'mine' || l.owner_id === S.me)
      && (!t || [l.name, l.phone, l.last_preview].join(' ').toLowerCase().includes(t))).sort((a, c) => c.last_message_at - a.last_message_at).slice(0, 60);
    const by = {}; S.leads.filter((l) => l.last_message_at).forEach((l) => { by[l.last_channel] = (by[l.last_channel] || 0) + 1; });
    return { threads: threads.map(leadView), counts: { unread: S.leads.filter((l) => l.unread > 0).length, mine_unread: S.leads.filter((l) => l.unread > 0 && l.owner_id === S.me).length,
      due: S.leads.filter((l) => open(l) && l.next_at && l.next_at <= now() && l.owner_id === S.me).length },
      byChannel: Object.entries(by).map(([channel, n]) => ({ channel, n })), whatsapp: S.channel ? S.channel.status : 'NONE' };
  }
  if ((m = path.match(/^\/api\/leads\/(\d+)\/messages$/))) {
    const l = leadOr404(m[1]);
    if (method === 'GET') { const after = Number(query.get('after')) || 0; return { lead: leadView(l), messages: S.messages.filter((x) => x.lead_id === l.id && x.id > after).sort((a, c) => a.id - c.id).map(msgView),
      statuses: S.messages.filter((x) => x.lead_id === l.id && x.id <= after && x.direction === 'OUT' && x.channel === 'WHATSAPP').slice(-20).map((x) => ({ id: x.id, status: x.status, error: x.error })) }; }
    role('agent'); const ch = pick(b.channel, ['WHATSAPP', 'NOTE', 'CALL', 'EMAIL', 'SMS'], null); need(ch, 400, 'Pick how to reply');
    const body = str(b.body, 4000); let msg;
    if (ch !== 'WHATSAPP') {
      need(body, 400, ch === 'NOTE' ? 'Write the note first' : 'Say what was said');
      msg = { id: nid(), lead_id: l.id, channel: ch, direction: ch === 'NOTE' ? 'NOTE' : 'OUT', kind: 'text', body, status: 'logged', error: null, user_id: S.me, created_at: now() };
    } else {
      need(l.phone, 400, 'This lead has no mobile number for WhatsApp'); need(S.channel, 409, 'Connect WhatsApp first in Settings › Channels');
      const tpl = b.template && b.template.name ? TEMPLATES.find((x) => x.name === b.template.name) : null;
      need(tpl || body, 400, 'Write the message first');
      need(tpl || leadView(l).window_open, 409, 'More than 24 hours since they last wrote: WhatsApp only allows an approved template now.');
      const ps = (b.template?.params || []).map((x) => str(x, 300));
      msg = { id: nid(), lead_id: l.id, channel: 'WHATSAPP', direction: 'OUT', kind: tpl ? 'template' : 'text', body: tpl ? tpl.body.replace(/\{\{(\d+)\}\}/g, (_, n) => ps[n - 1] || '') : body, status: 'sent', error: null, user_id: S.me, created_at: now() };
      // the preview pretends the customer's phone got it, read it and, the first time, wrote back
      const id = msg.id;
      setTimeout(() => { const x = S.messages.find((y) => y.id === id); if (x) { x.status = 'delivered'; save(); } }, 1500);
      setTimeout(() => {
        const x = S.messages.find((y) => y.id === id); if (!x) return; x.status = 'read';
        if (!l.previewReplied) {
          l.previewReplied = true;
          S.messages.push({ id: nid(), lead_id: l.id, channel: 'WHATSAPP', direction: 'IN', kind: 'text', body: 'Thanks! 👍 (an automatic reply in this preview)', status: 'received', error: null, user_id: null, created_at: now() });
          Object.assign(l, { last_message_at: now(), last_inbound_at: now(), last_preview: 'Thanks! 👍', last_channel: 'WHATSAPP', unread: (l.unread || 0) + 1 });
        }
        save();
      }, 4000);
    }
    S.messages.push(msg);
    Object.assign(l, { last_message_at: msg.created_at, last_preview: (msg.direction === 'NOTE' ? 'Note: ' : 'You: ') + msg.body.slice(0, 130), last_channel: ch, unread: 0, updated_at: now() });
    if (l.stage === 'NEW' && msg.direction === 'OUT') { l.stage = 'CONTACTED'; l.stage_changed_at = now(); }
    return { lead: leadView(l), message: msgView(msg) };
  }
  const chView = () => ({ kind: 'WHATSAPP', status: S.channel.status, last_event_at: iso(S.channel.last_event_at), last_error: null,
    webhook_url: 'https://tendr.sohelchicken.in/hooks/whatsapp/preview-key', verify_token: 'preview-verify-token', phone_number_id: S.channel.phone_number_id || '',
    waba_id: S.channel.waba_id || '', display_phone: S.channel.display_phone || '', verified_name: S.channel.verified_name || '', has_token: !!S.channel.phone_number_id, has_app_secret: !!S.channel.phone_number_id });
  if (path === '/api/channels') { role('admin'); return { channels: S.channel ? [chView()] : [] }; }
  if (path === '/api/channels/whatsapp') {
    role('admin');
    if (method === 'POST') { S.channel ||= { status: 'PENDING' }; return { channel: chView() }; }
    if (method === 'PUT') {
      const pn = str(b.phone_number_id, 40).replace(/\D/g, ''); need(pn, 400, 'Phone number ID is required (WhatsApp Manager › API setup)');
      S.channel = { ...(S.channel || {}), status: 'CONNECTED', phone_number_id: pn, waba_id: str(b.waba_id, 40).replace(/\D/g, ''), display_phone: '+91 98000 00000 (preview)', verified_name: 'Your business' };
      return { channel: chView() };
    }
    if (method === 'DELETE') { S.channel = null; return { ok: true }; }
  }
  if (path === '/api/channels/whatsapp/templates') { need(S.channel, 409, 'Connect WhatsApp first'); return { templates: TEMPLATES }; }
  return undefined;
}

function route(method, path, query, b) {
  let m;
  if (path.startsWith('/api/leads') || path === '/api/inbox' || path.startsWith('/api/channels')) { const r = leadRoute(method, path, query, b); if (r !== undefined) return r; }
  const caseOr404 = (id) => { const c = byId(S.cases, id); need(c, 404, 'Case not found'); return c; };
  if (path === '/api/health') return { ok: true };
  if (path === '/api/me') {
    if (method === 'GET') return { user: userView(me()) };
    const name = str(b.name, 80); need(name, 400, 'Name is required');
    Object.assign(me(), { name, title: str(b.title, 80), seed: Number(b.seed) || 0 }); return { user: userView(me()) };
  }
  if (path === '/api/bootstrap') {
    const cut = now() - 14 * 864e5;
    const cs = S.cases.filter((c) => c.status !== 'resolved' || c.resolved_at >= cut).sort((a, b2) => b2.opened_at - a.opened_at);
    return { cases: cs.map(caseView),
      journeys: Object.fromEntries(cs.map((c) => { const assigned = {}, done = {};
        Object.entries(S.steps[c.id] || {}).forEach(([i, s]) => { if (s.assignee_id) assigned[i] = s.assignee_id; if (s.done) done[i] = true; }); return [c.id, { assigned, done }]; })),
      users: [...S.users].sort((a, b2) => (b2.active - a.active) || a.name.localeCompare(b2.name)).map(userView),
      teams: [...S.teams].sort((a, b2) => a.name.localeCompare(b2.name)),
      companies: [...S.companies].sort((a, b2) => a.name.localeCompare(b2.name)).map((c) => ({ ...c,
        case_count: S.cases.filter((x) => x.company_id === c.id).length, contact_count: S.contacts.filter((x) => x.company_id === c.id).length })),
      contacts: [...S.contacts].sort((a, b2) => a.name.localeCompare(b2.name)),
      articles: [...S.articles].sort((a, b2) => (b2.pinned - a.pinned) || b2.updated_at - a.updated_at).map((a) => ({ ...a, updated_at: iso(a.updated_at) })),
      hasSample: S.cases.some((c) => c.sample) || S.companies.some((c) => c.sample) || (S.leads || []).some((l) => l.sample) };
  }
  if (path === '/api/cases' && method === 'POST') {
    role('agent'); const f = caseFields(b);
    const c = { id: nid(), ...f, status: 'new', csat: null, sample: false, created_by: S.me, opened_at: now(), status_changed_at: now(), first_reply_at: null, resolved_at: null, updated_at: now() };
    S.cases.push(c); S.steps[c.id] = f.owner_id ? { 0: { assignee_id: f.owner_id, done: false } } : {};
    log('case', c.id, 'created', f.title); return { case: caseView(c) };
  }
  if ((m = path.match(/^\/api\/cases\/(\d+)$/))) {
    const c = caseOr404(m[1]);
    if (method === 'GET') return { case: caseView(c) };
    if (method === 'PUT') {
      role('agent'); const f = caseFields(b, c);
      const csat = b.csat === null ? null : b.csat !== undefined ? Math.min(5, Math.max(1, Number(b.csat) || 5)) : c.csat;
      Object.assign(c, f, { csat, updated_at: now() }); log('case', c.id, 'edited', f.title); return { case: caseView(c) };
    }
    if (method === 'DELETE') { role('manager'); S.cases = S.cases.filter((x) => x !== c); delete S.steps[c.id]; log('case', c.id, 'deleted', c.title); return { ok: true }; }
  }
  if ((m = path.match(/^\/api\/cases\/(\d+)\/status$/))) {
    role('agent'); const c = caseOr404(m[1]); const s = pick(b.status, ['new', 'working', 'waiting', 'resolved'], null); need(s, 400, 'Unknown status');
    if (s !== c.status) {
      log('case', c.id, 'status', `${c.status} → ${s}`);
      Object.assign(c, { status: s, status_changed_at: now(), updated_at: now(), first_reply_at: c.first_reply_at ?? (s === 'new' ? null : now()), resolved_at: s === 'resolved' ? now() : null });
    }
    return { case: caseView(c) };
  }
  if ((m = path.match(/^\/api\/cases\/(\d+)\/steps\/(\d+)$/))) {
    role('agent'); const c = caseOr404(m[1]); const idx = Number(m[2]); need(idx < STEP_COUNT, 400, 'Unknown step');
    const st = (S.steps[c.id] ||= {}); const cur = st[idx] || { assignee_id: null, done: false };
    const next = { assignee_id: b.assignee !== undefined ? idOrNull(b.assignee) : cur.assignee_id, done: b.done !== undefined ? !!b.done : cur.done };
    st[idx] = next; c.updated_at = now(); log('case', c.id, next.done && !cur.done ? 'step_done' : 'step_assigned', `step ${idx + 1}`);
    return { case: caseView(c) };
  }
  if ((m = path.match(/^\/api\/cases\/(\d+)\/comments$/))) {
    const c = caseOr404(m[1]);
    if (method === 'GET') return { comments: S.comments.filter((x) => x.case_id === c.id).map(commentView),
      activity: S.activity.filter((a) => a.entity === 'case' && a.entity_id === c.id).slice(-40).reverse().map(actView) };
    role('agent'); const body = str(b.body, 4000); need(body, 400, 'Write something first');
    const cm = { id: nid(), case_id: c.id, user_id: S.me, body, created_at: now() }; S.comments.push(cm);
    c.first_reply_at ??= now(); c.updated_at = now(); log('case', c.id, 'commented', body.slice(0, 80)); return { comment: commentView(cm) };
  }
  if ((m = path.match(/^\/api\/comments\/(\d+)$/))) {
    role('agent'); const cm = byId(S.comments, m[1]); need(cm, 404, 'Not found');
    need(cm.user_id === S.me || RANK[me().role] >= 2, 403, 'Only the writer or a manager can delete this');
    S.comments = S.comments.filter((x) => x !== cm); return { ok: true };
  }
  if ((m = path.match(/^\/api\/(companies|contacts|articles|teams)(?:\/(\d+))?$/))) {
    const [fields, minW, minD, label] = CRUD[m[1]]; const list = S[m[1]]; const first = fields[0][0];
    if (method === 'POST') {
      role(minW); const f = clean(fields, b); need(f[first], 400, `${first[0].toUpperCase() + first.slice(1)} is required`);
      if (m[1] === 'teams') need(!S.teams.some((t) => t.name.toLowerCase() === f.name.toLowerCase()), 409, 'That already exists');
      const item = { id: nid(), ...f, sample: false, ...(m[1] === 'articles' ? { owner_id: S.me, updated_at: now() } : {}) };
      list.push(item); log(label, item.id, 'created', f[first]); return { item: { ...item, updated_at: iso(item.updated_at) } };
    }
    const cur = byId(list, m[2]); need(cur, 404, 'Not found');
    if (method === 'PUT') {
      role(minW); const f = clean(fields, { ...cur, ...b }); need(f[first], 400, `${first} is required`);
      Object.assign(cur, f, m[1] === 'articles' ? { updated_at: now() } : {}); log(label, cur.id, 'edited', f[first]); return { item: { ...cur, updated_at: iso(cur.updated_at) } };
    }
    if (method === 'DELETE') {
      role(minD); S[m[1]] = list.filter((x) => x !== cur);
      const fk = { companies: 'company_id', teams: 'team_id', contacts: 'contact_id' }[m[1]];
      if (fk) { S.cases.forEach((c) => { if (c[fk] === cur.id) c[fk] = null; }); if (m[1] === 'companies') S.contacts.forEach((c) => { if (c.company_id === cur.id) c.company_id = null; }); }
      log(label, cur.id, 'deleted', cur[first]); return { ok: true };
    }
  }
  if ((m = path.match(/^\/api\/users(?:\/(\d+))?$/))) {
    role('admin');
    if (method === 'POST') {
      const name = str(b.name, 80), email = str(b.email, 120).toLowerCase();
      need(name && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 400, 'Name and a valid email are required');
      need(String(b.password || '').length >= 8, 400, 'Temporary password must be at least 8 characters');
      need(!S.users.some((u) => u.email === email), 409, 'Someone with that email is already in Tendr');
      const u = { id: nid(), name, email, role: pick(b.role, ['admin', 'manager', 'agent', 'viewer'], 'agent'), title: str(b.title, 80), seed: Math.floor(Math.random() * 18), active: true, linked: true, sample: false };
      S.users.push(u); log('user', u.id, 'created', email); return { user: userView(u) };
    }
    const u = byId(S.users, m[1]); need(u, 404, 'Not found');
    const r = pick(b.role, ['admin', 'manager', 'agent', 'viewer'], u.role); const active = b.active === undefined ? u.active : !!b.active;
    if (u.id === S.me) need(r === 'admin' && active, 400, 'You cannot remove your own admin access');
    if (b.password) need(String(b.password).length >= 8, 400, 'Temporary password must be at least 8 characters');
    Object.assign(u, { name: str(b.name ?? u.name, 80) || u.name, title: str(b.title ?? u.title, 80), role: r, active, linked: u.linked || !!(b.invite && b.password) });
    log('user', u.id, 'edited', u.email); return { user: userView(u) };
  }
  if (path === '/api/reports') {
    const days = Math.min(90, Math.max(7, Number(query.get('days')) || 14));
    const opened = {}, resolved = {};
    S.cases.forEach((c) => { opened[dayKey(c.opened_at)] = (opened[dayKey(c.opened_at)] || 0) + 1; if (c.resolved_at) resolved[dayKey(c.resolved_at)] = (resolved[dayKey(c.resolved_at)] || 0) + 1; });
    const series = Array.from({ length: days }, (_, i) => { const k = dayKey(now() - (days - 1 - i) * 864e5); return { day: k, opened: opened[k] || 0, resolved: resolved[k] || 0 }; });
    const drivers = (d) => { const rows = S.cases.filter((c) => c.opened_at >= now() - d * 864e5); const total = rows.length;
      return { total, rows: ['billing', 'integration', 'access', 'other'].map((k) => { const n = rows.filter((c) => c.category === k).length; return { category: k, n, pct: total ? Math.round((n / total) * 100) : 0 }; }) }; };
    const fr = S.cases.filter((c) => c.first_reply_at && c.opened_at >= now() - 30 * 864e5).map((c) => (c.first_reply_at - c.opened_at) / 3600e3);
    const cs = S.cases.filter((c) => c.csat && c.resolved_at >= now() - 90 * 864e5).map((c) => c.csat);
    const avg = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);
    const t = dayKey(now());
    return { series, drivers: { 30: drivers(30), 90: drivers(90) }, firstReplyHours: avg(fr), csat: avg(cs), today: { opened: opened[t] || 0, resolved: resolved[t] || 0 } };
  }
  if (path === '/api/activity') return { activity: S.activity.slice(-Math.min(200, Number(query.get('limit')) || 30)).reverse().map(actView) };
  if (path === '/api/admin/sample') {
    role('admin');
    if (b.action === 'remove') { removeSample(); log('system', null, 'removed_sample'); } else { if (!S.cases.some((c) => c.sample)) seedSample(); if (!(S.leads || []).some((l) => l.sample)) seedLeads(); log('system', null, 'added_sample'); }
    return { ok: true };
  }
  throw new E(404, 'Not found');
}

export function installPreview() {
  try { S = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { S = null; }
  if (!S || !S.users) { seed(); save(); }
  if (!S.leads) { seedLeads(); save(); }
  const real = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, window.location.href);
    if (!url.pathname.startsWith('/api/')) return real(input, init);
    const method = (init.method || 'GET').toUpperCase();
    let status = 200, out;
    try {
      out = route(method, url.pathname, url.searchParams, init.body ? JSON.parse(init.body) : {});
      if (method !== 'GET') save();
    } catch (e) { status = e.status || 500; out = { error: e.status ? e.message : 'Something went wrong' }; if (!e.status) console.error(e); }
    await new Promise((r) => setTimeout(r, 60));
    return new Response(JSON.stringify(out), { status, headers: { 'Content-Type': 'application/json' } });
  };
}

export function resetPreview() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } window.location.hash = '#/cases'; window.location.reload(); }

/** CSV exports, made in the browser for the preview (the live server sends the same columns). */
export function exportCsv(what) {
  const users = Object.fromEntries(S.users.map((u) => [u.id, u.name])); const teams = Object.fromEntries(S.teams.map((t) => [t.id, t.name]));
  const csv = (rows, cols) => '﻿' + [cols.map((c) => c[0]).join(','), ...rows.map((r) => cols.map(([, k]) => {
    let v = typeof k === 'function' ? k(r) : r[k]; v = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
    return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }).join(','))].join('\r\n');
  if (what === 'cases') return csv(S.cases.map(caseView), [['ID', 'id'], ['Title', 'title'], ['Client', 'client'], ['Status', 'status'], ['Priority', 'priority'], ['Category', 'category'],
    ['Team', (r) => teams[r.team]], ['Owner', (r) => users[r.owner]], ['Budget', 'budget'], ['Late', (r) => (r.late ? 'yes' : '')], ['CSAT', 'csat'], ['Opened', 'opened_at'], ['Resolved', 'resolved_at']]);
  if (what === 'companies') return csv(S.companies, [['ID', 'id'], ['Name', 'name'], ['Industry', 'industry'], ['Phone', 'phone'], ['Email', 'email']]);
  return csv(S.contacts, [['ID', 'id'], ['Name', 'name'], ['Company', (r) => byId(S.companies, r.company_id)?.name], ['Title', 'title'], ['Email', 'email'], ['Phone', 'phone']]);
}
