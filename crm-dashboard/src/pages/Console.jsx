import { useCallback, useEffect, useState } from 'react';
import Segmented from '../components/Segmented.jsx';
import * as Ic from '../components/Icons.jsx';
import { Modal, timeAgo } from '../components/ui.jsx';
import { useReveal } from '../components/motion.jsx';
import { api } from '../store.jsx';
import { rupees } from './Public.jsx';

const STATUS_CHIP = { TRIAL: 'review', ACTIVE: 'published', PAST_DUE: 'late-chip', READ_ONLY: 'late-chip', CLOSED: '' };
const fmt = (d) => (d ? new Date(String(d).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

/** Platform owner's console: every business, payments waiting to be confirmed, plan prices. */
export default function Console({ notify }) {
  const [d, setD] = useState(null);
  const [tab, setTab] = useState('payments');
  const [edit, setEdit] = useState(null);
  const [plan, setPlan] = useState(null);
  const [reject, setReject] = useState(null);
  const [q, setQ] = useState('');
  const scope = useReveal([!!d]);
  const load = useCallback(() => api('GET', '/api/console').then(setD).catch((e) => notify(e.message, 'error')), [notify]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn, ok) => { try { await fn(); notify(ok); await load(); } catch (e) { notify(e.message, 'error'); } };
  if (!d) return <div className="boot"><span className="spinner" aria-label="Loading" /></div>;
  const waiting = d.payments.filter((p) => p.status === 'SUBMITTED');
  const t = q.toLowerCase();
  const list = d.businesses.filter((b) => (b.name + (b.owner_email || '') + (b.phone || '')).toLowerCase().includes(t));

  return (
    <div ref={scope}>
      <h1>Super admin</h1>
      <div className="grid-4 reveal" style={{ marginBottom: 20 }}>
        {[['Businesses', d.totals.businesses], ['On free trial', d.totals.trial], ['Paying', d.totals.active], ['Lapsing', d.totals.lapsing, d.totals.lapsing > 0]].map(([l, v, warn]) => (
          <section className="panel kpi" key={l}><div className="lbl">{l}</div><div className={`val ${warn ? 'warn' : ''}`}>{v}</div></section>
        ))}
      </div>
      <p className="sub reveal" style={{ margin: '0 0 16px' }}>
        Collected this month: <b>{rupees(Number(d.totals.month_revenue))}</b> (with GST) · UPI {d.upi ? <b>{d.upi.id}</b> : <span className="late">not set — add TENDR_UPI_ID</span>}
      </p>
      <div className="reveal" style={{ marginBottom: 20, maxWidth: '100%', overflowX: 'auto' }}>
        <Segmented label="Console sections" value={tab} onChange={setTab}
          options={[{ value: 'payments', label: `Payments${waiting.length ? ` (${waiting.length})` : ''}` }, { value: 'businesses', label: 'Businesses' }, { value: 'plans', label: 'Plans' }]} />
      </div>

      {tab === 'payments' && (
        <section className="panel reveal settings-panel">
          <h2>UPI payments</h2>
          <p className="sub">Check each UPI reference (UTR) and amount in your bank app before confirming. Confirming extends the plan and makes the GST invoice.</p>
          {d.payments.length ? (
            <div className="kb-wrap"><table className="kb"><thead><tr><th>Business</th><th>Plan</th><th>Amount</th><th>Reference</th><th>UTR</th><th>Status</th><th /></tr></thead>
              <tbody>{d.payments.map((p) => (
                <tr key={p.id}>
                  <td>{p.business}</td><td>{p.plan_code} · {p.period.toLowerCase()}</td><td><b>{rupees(p.amount_paise)}</b></td>
                  <td>{p.reference}</td><td>{p.utr || '—'}</td>
                  <td><span className={`chip ${p.status === 'CONFIRMED' ? 'published' : p.status === 'SUBMITTED' ? 'review' : ''}`}>{p.status.toLowerCase()}</span>
                    {p.submitted_at && <small className="sub"> {timeAgo(p.submitted_at)}</small>}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{p.status === 'SUBMITTED' && <>
                    <button className="btn-dark sm" onClick={() => act(() => api('POST', `/api/console/payments/${p.id}/confirm`), `${p.business} confirmed`)}><Ic.Check /> Confirm</button>{' '}
                    <button className="btn-ghost sm" onClick={() => setReject(p)}>Reject</button></>}</td>
                </tr>
              ))}</tbody></table></div>
          ) : <p className="sub">No payments yet.</p>}
        </section>
      )}

      {tab === 'businesses' && (
        <section className="panel reveal settings-panel">
          <div className="panel-head"><h2>Businesses</h2>
            <input className="search" style={{ margin: 0, maxWidth: 260 }} placeholder="Search name, email, mobile" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search businesses" /></div>
          <div className="kb-wrap"><table className="kb"><thead><tr><th>Business</th><th>Status</th><th>Plan</th><th>Until</th><th>Users</th><th>Clients</th><th>Cases</th><th>Last active</th><th /></tr></thead>
            <tbody>{list.map((b) => (
              <tr key={b.id}>
                <td><b>{b.name}</b><br /><small className="sub">{b.owner_email || '—'}{b.phone ? ` · ${b.phone}` : ''}</small></td>
                <td><span className={`chip ${STATUS_CHIP[b.status] || ''}`}>{b.status.replace('_', ' ').toLowerCase()}</span></td>
                <td>{b.plan_code || '—'}</td>
                <td>{fmt(b.status === 'TRIAL' ? b.trial_ends_on : b.paid_until)}</td>
                <td>{b.users}</td><td>{b.clients}</td><td>{b.cases}</td>
                <td>{b.last_active ? timeAgo(b.last_active) : '—'}</td>
                <td><button className="btn-ghost sm" onClick={() => setEdit({ ...b, trial_ends_on: b.trial_ends_on?.slice?.(0, 10) || '', paid_until: b.paid_until?.slice?.(0, 10) || '' })}><Ic.Pencil /> Edit</button></td>
              </tr>
            ))}</tbody></table></div>
          {!list.length && <p className="sub">No businesses{q ? ` match “${q}”` : ' yet'}.</p>}
        </section>
      )}

      {tab === 'plans' && (
        <section className="panel reveal settings-panel">
          <h2>Plans and prices</h2>
          <p className="sub">Prices are before GST. Changes apply to new payments; what people already paid is not changed.</p>
          <div className="price-grid in-app">
            {d.plans.map((p) => (
              <article key={p.code} className={`price-card ${p.active ? '' : 'off'}`}>
                {!p.active && <span className="chip">hidden</span>}
                <h3>{p.name}</h3>
                <div className="price"><b>{rupees(p.monthly)}</b><span>/month</span></div>
                <small className="sub">{rupees(p.quarterly)} quarterly · {rupees(p.yearly)} yearly</small>
                <ul>
                  <li><Ic.Check /> {p.limits.users ? `${p.limits.users} team members` : 'Unlimited team members'}</li>
                  <li><Ic.Check /> {p.limits.clients ? `${p.limits.clients} clients` : 'Unlimited clients'}</li>
                  <li><Ic.Check /> {p.features.includes('EXPORT') ? 'CSV export' : 'No CSV export'}</li>
                </ul>
                <button className="btn-ghost" onClick={() => setPlan({ ...p, monthly: p.monthly / 100, quarterly: p.quarterly ? p.quarterly / 100 : '', yearly: p.yearly ? p.yearly / 100 : '', users: p.limits.users || '', clients: p.limits.clients || '', exp: p.features.includes('EXPORT') })}><Ic.Pencil /> Edit</button>
              </article>
            ))}
          </div>
        </section>
      )}

      {edit && (
        <Modal title={edit.name} onClose={() => setEdit(null)}>
          <form onSubmit={(e) => { e.preventDefault(); act(() => api('PUT', `/api/console/businesses/${edit.id}`, edit), 'Business saved').then(() => setEdit(null)); }}>
            <div className="form-grid">
              <label className="field"><span>Status</span><select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>
                {['TRIAL', 'ACTIVE', 'PAST_DUE', 'READ_ONLY', 'CLOSED'].map((x) => <option key={x} value={x}>{x.replace('_', ' ').toLowerCase()}</option>)}</select></label>
              <label className="field"><span>Plan</span><select value={edit.plan_code || ''} onChange={(e) => setEdit({ ...edit, plan_code: e.target.value })}>
                {d.plans.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select></label>
              <label className="field"><span>Trial ends</span><input type="date" value={edit.trial_ends_on} onChange={(e) => setEdit({ ...edit, trial_ends_on: e.target.value })} /></label>
              <label className="field"><span>Paid until</span><input type="date" value={edit.paid_until} onChange={(e) => setEdit({ ...edit, paid_until: e.target.value })} /></label>
            </div>
            <p className="sub" style={{ marginTop: 14 }}>Read-only lets them see and export but not change anything. Closed blocks sign-in to the business.</p>
            <div className="modal-actions"><span style={{ flex: 1 }} /><button type="button" className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button className="btn-dark">Save</button></div>
          </form>
        </Modal>
      )}

      {plan && (
        <Modal title={`${plan.name} plan`} onClose={() => setPlan(null)}>
          <form onSubmit={(e) => {
            e.preventDefault();
            act(() => api('PUT', `/api/console/plans/${plan.code}`, { name: plan.name, blurb: plan.blurb, monthly: plan.monthly, quarterly: plan.quarterly, yearly: plan.yearly, active: plan.active,
              limits: { users: plan.users, clients: plan.clients }, features: plan.exp ? ['EXPORT'] : [] }), 'Plan saved').then(() => setPlan(null));
          }}>
            <div className="form-grid">
              <label className="field"><span>Name</span><input value={plan.name} onChange={(e) => setPlan({ ...plan, name: e.target.value })} required maxLength={40} /></label>
              <label className="field"><span>Short line</span><input value={plan.blurb || ''} onChange={(e) => setPlan({ ...plan, blurb: e.target.value })} maxLength={120} /></label>
              <label className="field"><span>Monthly ₹ <small>before GST</small></span><input type="number" min="1" value={plan.monthly} onChange={(e) => setPlan({ ...plan, monthly: e.target.value })} required /></label>
              <label className="field"><span>Quarterly ₹ <small>blank = not sold</small></span><input type="number" min="1" value={plan.quarterly} onChange={(e) => setPlan({ ...plan, quarterly: e.target.value })} /></label>
              <label className="field"><span>Yearly ₹ <small>blank = not sold</small></span><input type="number" min="1" value={plan.yearly} onChange={(e) => setPlan({ ...plan, yearly: e.target.value })} /></label>
              <label className="field"><span>Team members <small>blank = unlimited</small></span><input type="number" min="1" value={plan.users} onChange={(e) => setPlan({ ...plan, users: e.target.value })} /></label>
              <label className="field"><span>Clients <small>blank = unlimited</small></span><input type="number" min="1" value={plan.clients} onChange={(e) => setPlan({ ...plan, clients: e.target.value })} /></label>
              <label className="check"><input type="checkbox" checked={plan.exp} onChange={(e) => setPlan({ ...plan, exp: e.target.checked })} /> CSV export</label>
              <label className="check full"><input type="checkbox" checked={plan.active} onChange={(e) => setPlan({ ...plan, active: e.target.checked })} /> Show on the website and to businesses</label>
            </div>
            <div className="modal-actions"><span style={{ flex: 1 }} /><button type="button" className="btn-ghost" onClick={() => setPlan(null)}>Cancel</button><button className="btn-dark">Save</button></div>
          </form>
        </Modal>
      )}

      {reject && (
        <Modal title={`Reject ${reject.reference}?`} onClose={() => setReject(null)}>
          <form onSubmit={(e) => { e.preventDefault(); act(() => api('POST', `/api/console/payments/${reject.id}/reject`, { reason: reject.reason }), 'Payment rejected').then(() => setReject(null)); }}>
            <label className="field"><span>Reason the business will see</span>
              <input value={reject.reason || ''} onChange={(e) => setReject({ ...reject, reason: e.target.value })} required maxLength={160} placeholder="e.g. No payment with this UTR reached our bank" autoFocus /></label>
            <div className="modal-actions"><span style={{ flex: 1 }} /><button type="button" className="btn-ghost" onClick={() => setReject(null)}>Cancel</button><button className="btn-danger">Reject</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
