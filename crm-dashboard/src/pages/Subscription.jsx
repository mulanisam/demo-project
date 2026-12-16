import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import Segmented from '../components/Segmented.jsx';
import * as Ic from '../components/Icons.jsx';
import { Modal } from '../components/ui.jsx';
import { useStore } from '../store.jsx';
import { rupees, PERIODS, planLines } from './Public.jsx';

const STATUS = {
  TRIAL: ['Free trial', 'review'], ACTIVE: ['Active', 'published'], PAST_DUE: ['Payment due', 'late-chip'],
  READ_ONLY: ['Read-only', 'late-chip'], CLOSED: ['Closed', ''],
};
const fmt = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

/** Settings › Subscription (business admin): status, usage, choose a plan, pay by UPI, invoices. */
export default function Subscription() {
  const s = useStore();
  const [b, setB] = useState(null);
  const [period, setPeriod] = useState('monthly');
  const [pay, setPay] = useState(null);
  const [inv, setInv] = useState(null);
  const load = () => s.billing().then((r) => { setB(r); const open = r.payments.find((p) => ['OPEN', 'SUBMITTED', 'REJECTED'].includes(p.status)); setPay(open || null); });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!b) return <section className="panel settings-panel"><p className="sub">Loading…</p></section>;
  const { summary: sm } = b;
  const [label, cls] = STATUS[sm.status] || [sm.status, ''];
  const lim = sm.plan?.limits || {};
  const meter = (k, name) => {
    const n = sm.usage[k]; const max = lim[k];
    return (
      <div className="meter" key={k}>
        <div><b>{n}</b> of {max ?? 'unlimited'} {name}</div>
        <div className="track thick"><i style={{ width: max ? `${Math.min(100, (n / max) * 100)}%` : '8%', background: max && n >= max ? 'var(--coral)' : 'var(--emerald)' }} /></div>
      </div>
    );
  };
  const choose = async (p) => { const r = await s.startPayment(p.code, period.toUpperCase()); setPay(r.payment); };

  return (
    <div className="sub-wrap">
      <section className="panel reveal settings-panel">
        <div className="panel-head">
          <div><h2>{sm.business}</h2><p className="sub">{sm.plan ? `${sm.plan.name} plan${sm.period && sm.status !== 'TRIAL' ? ` · ${sm.period.toLowerCase()}` : ''}` : 'No plan'}</p></div>
          <span className={`chip ${cls}`}>{label}</span>
        </div>
        <p className="status-line">
          {sm.status === 'TRIAL' && <>Your free trial ends on <b>{fmt(sm.trialEndsOn)}</b> ({sm.trialDaysLeft} days left). Choose a plan below to keep working after that.</>}
          {sm.status === 'ACTIVE' && <>Paid until <b>{fmt(sm.paidUntil)}</b>. Renew any time; the new period starts when this one ends.</>}
          {sm.status === 'PAST_DUE' && <>Your renewal is due. Tendr keeps working until <b>{fmt(sm.graceUntil)}</b> ({sm.graceDaysLeft} days), then becomes read-only.</>}
          {sm.status === 'READ_ONLY' && <>Your subscription has ended. You can see and export everything, but not add or change. Pay for a plan to continue.</>}
        </p>
        <div className="meters">{meter('users', 'team members')}{meter('clients', 'clients')}</div>
      </section>

      {pay && <PayBox pay={pay} upi={b.upi} onChange={(p) => { setPay(p); if (p?.status === 'SUBMITTED') { s.refreshMe(); load(); } }} />}

      <section className="panel reveal settings-panel">
        <div className="panel-head"><h2>Choose a plan</h2><Segmented label="Billing period" options={PERIODS} value={period} onChange={setPeriod} /></div>
        {!b.upi && <p className="form-err">Paying by UPI is not set up yet on this Tendr. Please contact us.</p>}
        <div className="price-grid in-app">
          {b.plans.map((p) => {
            const price = p[period]; const months = PERIODS.find((x) => x.value === period).months; const current = sm.plan?.code === p.code;
            const tooSmall = (p.limits.users && sm.usage.users > p.limits.users) || (p.limits.clients && sm.usage.clients > p.limits.clients);
            return (
              <article key={p.code} className={`price-card ${current ? 'featured' : ''}`}>
                {current && <span className="chip published">Your plan</span>}
                <h3>{p.name}</h3>
                <div className="price"><b>{rupees(price && price / months)}</b><span>/month</span></div>
                <small className="sub">{price ? `${rupees(price)} ${period} + 18% GST = ${rupees(Math.round(price * 1.18))}` : `Not sold ${period}`}</small>
                <ul>{planLines(p).map((l) => <li key={l}><Ic.Check size={14} /> {l}</li>)}</ul>
                <button className={current ? 'btn-dark' : 'btn-ghost'} disabled={!price || !b.upi || tooSmall || pay?.status === 'SUBMITTED'} onClick={() => choose(p)}
                  title={tooSmall ? 'You have more people or clients than this plan allows' : ''}>
                  {tooSmall ? 'Too small for you now' : current ? (sm.status === 'TRIAL' ? `Pay for ${p.name}` : 'Renew') : `Pay for ${p.name}`}
                </button>
              </article>
            );
          })}
        </div>
      </section>

      <section className="panel reveal settings-panel">
        <h2>Invoices</h2>
        {b.invoices.length ? (
          <div className="kb-wrap"><table className="kb"><thead><tr><th>Invoice</th><th>Date</th><th>Plan</th><th>Covers</th><th>Total</th><th /></tr></thead>
            <tbody>{b.invoices.map((i) => (
              <tr key={i.id}><td>{i.number}</td><td>{fmt(i.invoice_date)}</td><td>{i.plan_code} · {i.period.toLowerCase()}</td>
                <td>{fmt(i.paid_from)} – {fmt(i.paid_until)}</td><td>{rupees(i.total)}</td>
                <td><button className="btn-ghost sm" onClick={() => s.invoice(i.id).then(setInv)}>View</button></td></tr>
            ))}</tbody></table></div>
        ) : <p className="sub">No invoices yet. Each confirmed payment makes a GST invoice here.</p>}
      </section>
      {inv && <Invoice data={inv} onClose={() => setInv(null)} />}
    </div>
  );
}

function PayBox({ pay, upi, onChange }) {
  const s = useStore();
  const [qr, setQr] = useState('');
  const [utr, setUtr] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { if (pay.upi_url) QRCode.toDataURL(pay.upi_url, { margin: 1, width: 220 }).then(setQr).catch(() => setQr('')); else setQr(''); }, [pay.upi_url]);
  const send = async (e) => { e.preventDefault(); setErr(''); try { const r = await s.sendUtr(pay.id, utr); onChange(r.payment); } catch (x) { setErr(x.message); } };
  if (pay.status === 'SUBMITTED') return (
    <section className="panel settings-panel pay-box">
      <h2>Payment sent — we are checking it</h2>
      <p>{rupees(pay.amount_paise)} for {pay.plan_code} ({pay.period.toLowerCase()}), reference <b>{pay.reference}</b>, UPI reference <b>{pay.utr}</b>.</p>
      <p className="sub">We confirm against our bank, usually within a working day. Tendr keeps working meanwhile. Your invoice appears below once confirmed.</p>
    </section>
  );
  return (
    <section className="panel settings-panel pay-box">
      <div className="panel-head"><h2>Pay {rupees(pay.amount_paise)} by UPI</h2>
        <button className="btn-ghost sm" onClick={() => s.cancelPayment(pay.id).then(() => onChange(null))}>Cancel</button></div>
      {pay.status === 'REJECTED' && <p className="form-err">We could not match your last payment: {pay.reason}. Check the UPI reference and send it again.</p>}
      <div className="pay-grid">
        <div className="qr">{qr ? <img src={qr} alt={`UPI QR code to pay ${rupees(pay.amount_paise)}`} width="220" height="220" /> : <div className="qr-empty">QR</div>}</div>
        <ol>
          <li>Scan the code with any UPI app (GPay, PhonePe, Paytm, BHIM), or pay <b>{upi?.id}</b> ({upi?.name}).</li>
          <li>Amount <b>{rupees(pay.amount_paise)}</b> (GST included). Note: <b>Tendr {pay.reference}</b>.</li>
          <li>After paying, type the 12-digit UPI reference (UTR) from your app's payment details:</li>
        </ol>
      </div>
      <form className="comment-form" onSubmit={send}>
        <input className="search" style={{ margin: 0 }} value={utr} onChange={(e) => setUtr(e.target.value.replace(/[^0-9]/g, '').slice(0, 12))} inputMode="numeric"
          placeholder="12-digit UPI reference" aria-label="UPI reference (UTR)" required pattern="[0-9]{12}" />
        <button className="btn-dark" disabled={utr.length !== 12}>I have paid</button>
      </form>
      {err && <p className="form-err" role="alert">{err}</p>}
      {pay.upi_url && <p className="sub"><a href={pay.upi_url}>Open in a UPI app on this phone</a></p>}
    </section>
  );
}

export function Invoice({ data, onClose }) {
  const { invoice: i, seller, buyer } = data;
  return (
    <Modal title={`Invoice ${i.number}`} onClose={onClose} wide>
      <div className="invoice" id="invoice">
        <div className="inv-head">
          <div><b>{seller.name}</b><br />{seller.address}{seller.gstin && <><br />GSTIN {seller.gstin}</>}{seller.email && <><br />{seller.email}</>}</div>
          <div className="inv-meta"><b>TAX INVOICE</b><br />{i.number}<br />Date {fmt(i.invoice_date)}</div>
        </div>
        <p><span className="sub">Billed to</span><br /><b>{i.business_name}</b>{buyer?.phone && <><br />{buyer.phone}</>}</p>
        <table className="kb"><thead><tr><th>Description</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
          <tbody>
            <tr><td>Tendr {i.plan_name} plan, {i.period.toLowerCase()} ({fmt(i.paid_from)} – {fmt(i.paid_until)})<br /><small className="sub">SAC 998314</small></td><td style={{ textAlign: 'right' }}>{rupees(i.amount)}</td></tr>
            <tr><td>GST 18%</td><td style={{ textAlign: 'right' }}>{rupees(i.gst)}</td></tr>
            <tr><td><b>Total paid</b></td><td style={{ textAlign: 'right' }}><b>{rupees(i.total)}</b></td></tr>
          </tbody></table>
        <p className="sub">Paid by {i.payment_ref}. Thank you.</p>
      </div>
      <div className="modal-actions"><span style={{ flex: 1 }} /><button className="btn-dark" onClick={() => window.print()}>Print / save as PDF</button></div>
    </Modal>
  );
}
