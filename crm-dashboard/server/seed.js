import { one, tx, STEP_COUNT } from './db.js';

const ago = (mins) => new Date(Date.now() - mins * 60000);

const staff = [
  ['Amara Osei', 'Support lead', 'manager', 3], ['Lukas Brandt', 'Billing specialist', 'agent', 11],
  ['Mei Ishikawa', 'Success manager', 'agent', 7], ['Dante Rivers', 'Tier 1 agent', 'agent', 14],
  ['Inês Carvalho', 'QA engineer', 'agent', 5], ['Omar Farouk', 'Integrations engineer', 'agent', 9],
  ['Kiran Patel', 'Solutions architect', 'agent', 2], ['Hana Seo', 'Tier 1 agent', 'agent', 16],
  ['Nils Ekberg', 'Senior engineer', 'agent', 8], ['Zara Ahmed', 'Tier 2 agent', 'agent', 12],
];
const teams = [['Team Cedar', 'Front-line support'], ['Team Slate', 'Billing & accounts'], ['Team Ember', 'Engineering escalations']];
const companies = ['Bluepeak Outfitters', 'Riverstone Clinic', 'Copper & Pine', 'Lanternfield', 'Harbor Mutual', 'Northlight Studio', 'Trailmark',
  'Granite Freight', 'Willow & Wren', 'Skyline Air', 'Parcelwise', 'Mosaic Labs', 'Fernway Goods', 'Brightfold'];
const open = [
  ['Payouts not reconciling', 0, 'new', 30, 'billing', 1, 'Payout batches from the payment provider stop matching ledger entries after the nightly cut-over.', 18400, 'high'],
  ['Magic link expires instantly', 1, 'new', 10, 'access', 0, 'Sign-in links are rejected as expired the moment users open them from mobile mail apps.', 6200, 'normal'],
  ['Webhook storm on retries', 2, 'new', 25, 'integration', 2, 'Failed webhook deliveries are retried without backoff, flooding the client endpoint.', 12900, 'high'],
  ['PDF export hangs', 3, 'new', 60 * 30, 'other', 0, 'Exports over 200 pages stall at the rendering step and never finish.', 4800, 'normal'],
  ['Licence count drift', 4, 'new', 42, 'billing', 1, 'Seat totals on invoices do not match the active users shown in admin.', 9100, 'normal'],
  ['Shared calendar duplicates', 5, 'working', 300, 'integration', 0, 'Recurring events appear twice when a calendar is shared across workspaces.', 7300, 'normal'],
  ['Delayed mobile alerts', 6, 'working', 500, 'integration', 2, 'Push notifications arrive several minutes late on Android devices.', 15600, 'high'],
  ['API throttling spikes', 7, 'working', 200, 'integration', 2, 'Bursty 429 responses during the morning sync window.', 21000, 'urgent'],
  ['Import freezes at 90%', 8, 'working', 420, 'other', 2, 'CSV imports with custom fields stall just before completion.', 8800, 'normal'],
  ['Credit note missing', 9, 'waiting', 60 * 40, 'billing', 1, 'A refund was approved but no credit note was generated for the client.', 5400, 'normal'],
  ['Permissions lost on upgrade', 10, 'waiting', 140, 'access', 0, 'Custom roles revert to defaults after a plan upgrade.', 6900, 'normal'],
  ['Dashboards load slowly', 11, 'waiting', 90, 'other', 2, 'Analytics dashboards take over 20 seconds to render for large accounts.', 11200, 'low'],
];
const articles = [
  ['Reconciling payouts with your ledger', 'billing', 'review', true], ['When refunds do not settle', 'billing', 'draft', false],
  ['Seats, licences and proration', 'billing', 'published', false], ['Roles after a plan upgrade', 'access', 'published', false],
  ['Fixing sign-in link problems', 'access', 'published', false], ['Webhook retries and backoff', 'integration', 'published', false],
];

/** Fictional sample data for the current business (everything flagged sample=true, removable from Settings). */
export async function seedSample(byUserId = null) {
  if (await one("SELECT 1 FROM meta WHERE key='sample_seeded'")) return false;
  let r = 7;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  await tx(async (c) => {
    const uids = [];
    for (const [name, title, role, seed] of staff) {
      const email = name.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(' ', '.') + '@sample.tendr';
      uids.push((await c.one(`INSERT INTO users (name,email,role,title,seed,sample) VALUES ($1,$2,$3,$4,$5,true)
        ON CONFLICT (tenant_id, (lower(email))) DO UPDATE SET name=EXCLUDED.name RETURNING id`, [name, email, role, title, seed])).id);
    }
    const tids = [];
    for (const [n, d] of teams) tids.push((await c.one('INSERT INTO teams (name, description) VALUES ($1,$2) ON CONFLICT (tenant_id, name) DO UPDATE SET name=EXCLUDED.name RETURNING id', [n, d])).id);
    const cids = [];
    for (const [i, n] of companies.entries()) {
      cids.push((await c.one('INSERT INTO companies (name, industry, email, phone, sample) VALUES ($1,$2,$3,$4,true) RETURNING id',
        [n, ['Retail', 'Healthcare', 'Software', 'Logistics', 'Finance'][i % 5], `hello@${n.toLowerCase().replace(/[^a-z]/g, '')}.example`, `+91 90000 ${String(10000 + i * 731).slice(0, 5)}`])).id);
    }
    for (const [i, cid] of cids.entries()) {
      await c.q('INSERT INTO contacts (company_id, name, title, email, sample) VALUES ($1,$2,$3,$4,true)',
        [cid, ['Priya Nair', 'Tom Becker', 'Ana Ruiz', 'Sam Okoye', 'Lea Martin', 'Raj Iyer', 'Eva Novak'][i % 7], 'Operations', `contact${i}@example.com`]);
    }
    const insCase = (v) => c.one(`INSERT INTO cases (title, summary, company_id, status, priority, category, team_id, owner_id, budget, sla_hours,
      opened_at, status_changed_at, first_reply_at, resolved_at, csat, created_by, sample) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,true) RETURNING id`, v);
    const steps = [];
    for (const [k, [t, ci, st, mins, cat, ti, sum, budget, pr]] of open.entries()) {
      const { id } = await insCase([t, sum, cids[ci], st, pr, cat, tids[ti], uids[k % uids.length], budget, 24, ago(mins + 60 * (k % 5)), ago(mins),
        st === 'new' ? null : ago(mins + 50), null, null, byUserId]);
      const depth = { new: 1, working: 6, waiting: 9 }[st];
      for (let i = 0; i < depth + 2; i++) steps.push([id, i, uids[(k * 3 + i) % uids.length], i < depth, i < depth ? ago(mins) : null]);
    }
    // 90 days of resolved history so Insights and the drivers donut show real figures
    const cats = ['billing', 'billing', 'billing', 'integration', 'integration', 'access', 'other'];
    for (let d = 90; d >= 1; d--) {
      const n = Math.round(10 + Math.sin(d / 3) * 4 + rnd() * 5);
      for (let k = 0; k < n; k++) {
        const openedMins = d * 1440 + Math.round(rnd() * 600);
        const resolvedMins = Math.max(1, openedMins - Math.round(60 + rnd() * 2000));
        const { id } = await insCase([`${['Billing query', 'Sync error', 'Login trouble', 'Export issue'][k % 4]} #${d}${k}`, 'Sample resolved case.',
          cids[(d + k) % cids.length], 'resolved', 'normal', cats[Math.floor(rnd() * cats.length)], tids[k % 3], uids[(d + k) % uids.length],
          Math.round(1000 + rnd() * 9000), 24, ago(openedMins), ago(resolvedMins), ago(openedMins - 30 - Math.round(rnd() * 120)),
          ago(resolvedMins), rnd() > 0.15 ? 5 : 3 + Math.round(rnd()), byUserId]);
        for (let i = 0; i < STEP_COUNT; i++) steps.push([id, i, uids[(i + k) % uids.length], true, ago(resolvedMins)]);
      }
    }
    // bulk insert steps
    for (let i = 0; i < steps.length; i += 1000) {
      const chunk = steps.slice(i, i + 1000);
      await c.q(`INSERT INTO case_steps (case_id, step_index, assignee_id, done, done_at) SELECT * FROM unnest($1::int[], $2::int[], $3::int[], $4::bool[], $5::timestamptz[])`,
        [0, 1, 2, 3, 4].map((j) => chunk.map((s) => s[j])));
    }
    for (const [i, [t, cat, s, p]] of articles.entries()) {
      await c.q('INSERT INTO articles (title, body, category, status, pinned, owner_id, sample) VALUES ($1,$2,$3,$4,$5,$6,true)',
        [t, `Step-by-step guide: ${t.toLowerCase()}.`, cat, s, p, uids[(i * 2) % uids.length]]);
    }
    await c.q("INSERT INTO meta (key, value) VALUES ('sample_seeded', now()::text) ON CONFLICT (tenant_id, key) DO UPDATE SET value=EXCLUDED.value");
  });
  return true;
}

export async function removeSample() {
  await tx(async (c) => {
    for (const t of ['cases', 'contacts', 'companies', 'articles']) await c.q(`DELETE FROM ${t} WHERE sample`);
    await c.q('DELETE FROM users WHERE sample');
    await c.q("DELETE FROM teams WHERE name IN ('Team Cedar','Team Slate','Team Ember') AND NOT EXISTS (SELECT 1 FROM cases WHERE team_id=teams.id)");
  });
}
