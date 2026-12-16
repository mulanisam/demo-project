// Plans, a business's subscription, plan limits, pay-by-UPI and GST invoices - the way PoultryBook does it.
//
// Stages (tenants.status): TRIAL (14 days) -> ACTIVE (paid) -> PAST_DUE (renewal missed: 7 days' grace, the app
// works) -> READ_ONLY (can see and export, cannot add or change) -> CLOSED (only by the super admin).
// A confirmed payment at any stage makes it ACTIVE again.
//
// Paying: the business picks a plan and period; the amount (GST included) and a reference are fixed here. It
// pays Tendr's UPI ID from any UPI app and types the 12-digit UPI reference (UTR). The super admin checks the
// bank and confirms (invoice made, paid-until moved on) or rejects with a reason. Nothing is marked paid
// without that confirmation.
import { q, one, tx, withPlatform, currentTenant } from './db.js';

export const TRIAL_DAYS = 14;
export const GRACE_DAYS = 7;
const WAIT_DAYS = 3; // working days given while the super admin checks a UTR
const GST = 0.18;
export const PERIODS = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 };

export class PaymentRequired extends Error { constructor(msg) { super(msg); this.status = 402; } }
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });

export const UPI = { id: (process.env.TENDR_UPI_ID || '').trim(), name: (process.env.TENDR_UPI_NAME || 'Tendr').trim() };
export const upiConfigured = () => /^[\w.-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/.test(UPI.id);
export const SELLER = {
  name: process.env.TENDR_SELLER_NAME || 'Tendr', address: process.env.TENDR_SELLER_ADDRESS || '',
  gstin: process.env.TENDR_SELLER_GSTIN || '', email: process.env.TENDR_SELLER_EMAIL || '',
};

// dates as 'YYYY-MM-DD' in India time
const TZ = process.env.TZ_REPORTS || 'Asia/Kolkata';
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
export const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const addMonths = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
const financialYear = (d) => { const [y, m] = d.split('-').map(Number); const s = m >= 4 ? y : y - 1; return `${s}-${String((s + 1) % 100).padStart(2, '0')}`; };
export const withGst = (paise) => Math.round(paise * (1 + GST));

// ---------- plans (platform table: no business column) ----------
export const plans = (all = false) => q(`SELECT * FROM plans ${all ? '' : 'WHERE active'} ORDER BY sort_order, code`);
export const plan = (code) => one('SELECT * FROM plans WHERE code=$1', [code]);
export const publicPlan = (p) => ({ code: p.code, name: p.name, blurb: p.blurb, monthly: p.monthly, quarterly: p.quarterly, yearly: p.yearly,
  limits: p.limits, features: p.features, active: p.active });

// ---------- the current business ----------
export const subscription = () => one('SELECT * FROM subscriptions');

export async function usage() {
  return one(`SELECT (SELECT count(*) FROM users WHERE active AND NOT sample)::int users,
    (SELECT count(*) FROM companies WHERE NOT sample)::int clients`);
}

/** Refuses going past the plan's limit for users or clients ("adding" more than there are now). */
export async function allowMore(what, adding = 1) {
  const sub = await subscription(); if (!sub) return;
  const p = await plan(sub.plan_code); const limit = p?.limits?.[what];
  if (limit == null) return;
  const now = (await usage())[what];
  if (now + adding > limit) throw new PaymentRequired(`Your ${p.name} plan allows ${limit} ${limit === 1 ? { users: 'team member', clients: 'client' }[what] : { users: 'team members', clients: 'clients' }[what]}. Move to a bigger plan under Settings › Subscription.`);
}

export async function hasFeature(f) {
  const sub = await subscription(); if (!sub) return true;
  return ((await plan(sub.plan_code))?.features || []).includes(f);
}

export async function summary() {
  const [sub, t, use] = await Promise.all([subscription(), one('SELECT status, name FROM tenants'), usage()]);
  const p = sub && (await plan(sub.plan_code));
  const d = today();
  const days = (to) => (to ? Math.round((new Date(to) - new Date(d)) / 864e5) : null);
  return { status: t.status, business: t.name, plan: p ? publicPlan(p) : null, period: sub?.period, trialEndsOn: sub?.trial_ends_on, paidUntil: sub?.paid_until,
    graceUntil: sub?.grace_until, trialDaysLeft: t.status === 'TRIAL' ? Math.max(0, days(sub?.trial_ends_on)) : null,
    graceDaysLeft: t.status === 'PAST_DUE' ? Math.max(0, days(sub?.grace_until)) : null, usage: use };
}

/** A new business's subscription (inside its creating transaction, platform scope, explicit business). */
export async function startTrial(c, tenantId, planCode) {
  const p = await c.one('SELECT * FROM plans WHERE code=$1 AND active', [planCode]);
  await c.q('INSERT INTO subscriptions (tenant_id, plan_code, trial_ends_on) VALUES ($1,$2,$3)', [tenantId, p ? p.code : 'GROWTH', addDays(today(), TRIAL_DAYS)]);
}

// ---------- pay by UPI ----------
const upiUrl = (paise, ref) => `upi://pay?${new URLSearchParams({ pa: UPI.id, pn: UPI.name, am: (paise / 100).toFixed(2), cu: 'INR', tn: `Tendr ${ref}` })}`;
const paymentView = (p) => p && ({ ...p, upi_url: ['OPEN', 'REJECTED'].includes(p.status) && upiConfigured() ? upiUrl(p.amount_paise, p.reference) : null });

export async function payments() { return (await q('SELECT * FROM payments ORDER BY id DESC LIMIT 20')).map(paymentView); }
export const invoices = () => q('SELECT * FROM invoices ORDER BY id DESC');

export async function startPayment(planCode, period, userId) {
  if (!upiConfigured()) throw bad('Paying by UPI is not set up yet. Please contact Tendr.', 503);
  const p = await plan(planCode); if (!p || !p.active) throw bad('No such plan.');
  if (!PERIODS[period]) throw bad('Choose monthly, quarterly or yearly.');
  const price = p[period.toLowerCase()]; if (!price) throw bad(`${p.name} is not sold ${period.toLowerCase()}.`);
  return tx(async (c) => {
    await c.q("UPDATE payments SET status='CANCELLED' WHERE status='OPEN'");
    const n = (await c.one('SELECT count(*)::int n FROM payments')).n + 1;
    const reference = `T${currentTenant()}-${String(n).padStart(3, '0')}`;
    return paymentView(await c.one(`INSERT INTO payments (reference, plan_code, period, amount_paise, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [reference, p.code, period, withGst(price), userId]));
  });
}

export async function submitUtr(id, utr) {
  utr = String(utr || '').replace(/\s/g, '');
  if (!/^[0-9]{12}$/.test(utr)) throw bad("The UPI reference is the 12-digit number in your UPI app's payment details.");
  return tx(async (c) => {
    const p = await c.one('SELECT * FROM payments WHERE id=$1 FOR UPDATE', [id]);
    if (!p) throw bad('Payment not found.', 404);
    if (!['OPEN', 'REJECTED'].includes(p.status)) throw bad('This payment is already with us.');
    try {
      await c.q("UPDATE payments SET status='SUBMITTED', utr=$1, submitted_at=now(), reason=NULL WHERE id=$2", [utr, id]);
    } catch (e) { if (e.code === '23505') throw bad('That UPI reference has already been given for a payment. Check the number.', 409); throw e; }
    // keep working while we check the bank
    const t = await c.one('SELECT status FROM tenants');
    if (['READ_ONLY', 'PAST_DUE'].includes(t.status)) {
      await c.q('UPDATE subscriptions SET grace_until = GREATEST(coalesce(grace_until, $1::date), $1::date), updated_at=now()', [addDays(today(), WAIT_DAYS)]);
      await c.q("UPDATE tenants SET status='PAST_DUE'");
    }
    return paymentView(await c.one('SELECT * FROM payments WHERE id=$1', [id]));
  });
}

export async function cancelPayment(id) {
  const p = await one("UPDATE payments SET status='CANCELLED' WHERE id=$1 AND status IN ('OPEN','REJECTED') RETURNING *", [id]);
  if (!p) throw bad('Only a payment not yet sent can be cancelled.');
  return paymentView(p);
}

// ---------- the super admin (platform scope) ----------
export async function confirmPayment(id) {
  return withPlatform(() => tx(async (c) => {
    const p = await c.one('SELECT * FROM payments WHERE id=$1 FOR UPDATE', [id]);
    if (!p || p.status !== 'SUBMITTED') throw bad('Only a payment waiting for a check can be confirmed.');
    const sub = await c.one('SELECT * FROM subscriptions WHERE tenant_id=$1 FOR UPDATE', [p.tenant_id]);
    const t = await c.one('SELECT * FROM tenants WHERE id=$1', [p.tenant_id]);
    const d = today();
    const from = sub?.paid_until && sub.paid_until >= d ? sub.paid_until : d;
    const until = addMonths(from, PERIODS[p.period]);
    const fy = financialYear(d);
    const { last_number: n } = await c.one(`INSERT INTO invoice_counter (financial_year, last_number) VALUES ($1, 1)
      ON CONFLICT (financial_year) DO UPDATE SET last_number = invoice_counter.last_number + 1 RETURNING last_number`, [fy]);
    const number = `TENDR/${fy}/${String(n).padStart(5, '0')}`;
    const amount = Math.round(p.amount_paise / (1 + GST));
    await c.q(`INSERT INTO invoices (tenant_id, number, invoice_date, plan_code, period, amount, gst, total, paid_from, paid_until, payment_ref, business_name)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [p.tenant_id, number, d, p.plan_code, p.period, amount, p.amount_paise - amount, p.amount_paise, from, until, `UPI ${p.utr}`, t.name]);
    if (sub) await c.q('UPDATE subscriptions SET plan_code=$1, period=$2, paid_until=$3, grace_until=NULL, updated_at=now() WHERE tenant_id=$4', [p.plan_code, p.period, until, p.tenant_id]);
    else await c.q('INSERT INTO subscriptions (tenant_id, plan_code, period, paid_until) VALUES ($1,$2,$3,$4)', [p.tenant_id, p.plan_code, p.period, until]);
    await c.q("UPDATE tenants SET status='ACTIVE' WHERE id=$1 AND status <> 'CLOSED'", [p.tenant_id]);
    await c.q("UPDATE payments SET status='CONFIRMED', decided_at=now(), invoice=$1 WHERE id=$2", [number, id]);
    return { invoice: number, paidUntil: until };
  }));
}

export async function rejectPayment(id, reason) {
  reason = String(reason || '').trim().slice(0, 300); if (!reason) throw bad('Say why, so the business can fix it.');
  return withPlatform(async () => {
    const p = await one("UPDATE payments SET status='REJECTED', decided_at=now(), reason=$1 WHERE id=$2 AND status='SUBMITTED' RETURNING *", [reason, id]);
    if (!p) throw bad('Only a payment waiting for a check can be rejected.');
    return p;
  });
}

/** Trials ending, renewals missed, grace running out, unpaid payment requests lapsing. Runs every half hour. */
export function renewals() {
  return withPlatform(async () => {
    const d = today();
    const moved = await q(`
      WITH s AS (SELECT t.id, t.status, s.trial_ends_on, s.paid_until, s.grace_until FROM tenants t JOIN subscriptions s ON s.tenant_id=t.id)
      UPDATE tenants t SET status = CASE
          WHEN s.status='TRIAL' AND s.trial_ends_on < $1 AND (s.paid_until IS NULL OR s.paid_until < $1) THEN 'READ_ONLY'
          WHEN s.status='ACTIVE' AND s.paid_until < $1 THEN 'PAST_DUE'
          WHEN s.status='PAST_DUE' AND coalesce(s.grace_until, s.paid_until) < $1 THEN 'READ_ONLY'
          ELSE t.status END
      FROM s WHERE s.id=t.id AND t.status <> CASE
          WHEN s.status='TRIAL' AND s.trial_ends_on < $1 AND (s.paid_until IS NULL OR s.paid_until < $1) THEN 'READ_ONLY'
          WHEN s.status='ACTIVE' AND s.paid_until < $1 THEN 'PAST_DUE'
          WHEN s.status='PAST_DUE' AND coalesce(s.grace_until, s.paid_until) < $1 THEN 'READ_ONLY'
          ELSE t.status END
      RETURNING t.id, t.status`, [d]);
    // a renewal just missed gets its grace period
    await q("UPDATE subscriptions s SET grace_until = s.paid_until + $1::int FROM tenants t WHERE t.id=s.tenant_id AND t.status='PAST_DUE' AND s.grace_until IS NULL",
      [GRACE_DAYS]);
    await q("UPDATE payments SET status='EXPIRED' WHERE status='OPEN' AND created_at < now() - interval '1 day'");
    if (moved.length) console.log(`[tendr] renewals: ${moved.map((m) => `business ${m.id} -> ${m.status}`).join(', ')}`);
    return moved;
  });
}
