import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import Segmented from '../components/Segmented.jsx';
import * as Ic from '../components/Icons.jsx';
import { reduced } from '../components/motion.jsx';

export const rupees = (paise) => (paise == null ? '—' : '₹' + Math.round(paise / 100).toLocaleString('en-IN'));
export const PERIODS = [{ value: 'monthly', label: 'Monthly', months: 1 }, { value: 'quarterly', label: 'Quarterly', months: 3 }, { value: 'yearly', label: 'Yearly', months: 12 }];
export const planLines = (p) => [
  p.limits?.users ? `Up to ${p.limits.users} team members` : 'Unlimited team members',
  p.limits?.clients ? `Up to ${p.limits.clients.toLocaleString('en-IN')} clients` : 'Unlimited clients',
  'Cases, journeys, knowledge base, insights',
  p.features?.includes('EXPORT') ? 'CSV exports and reports' : 'No CSV exports',
];

function usePlans() {
  const [plans, setPlans] = useState(null);
  useEffect(() => { fetch('/api/plans').then((r) => r.json()).then(setPlans).catch(() => setPlans({ plans: [], trialDays: 14 })); }, []);
  return plans;
}

/** Signed out: what Tendr is, the plans, sign in or start a free trial. */
export function Landing() {
  const ref = useRef(null);
  const data = usePlans();
  const [period, setPeriod] = useState('monthly');
  const msg = new URLSearchParams(window.location.search).get('signin');
  const next = window.location.hash ? '/' + window.location.hash : '/';
  useLayoutEffect(() => {
    if (reduced()) return;
    const tl = gsap.timeline();
    tl.from('.signin-orb', { scale: 0, opacity: 0, stagger: 0.12, duration: 1.4, ease: 'elastic.out(1,.6)' }, 0)
      .from('.hero > *', { y: 24, opacity: 0, stagger: 0.08, duration: 0.9, ease: 'expo.out' }, 0.1);
    return () => tl.kill();
  }, []);
  useLayoutEffect(() => {
    if (!data || reduced()) return;
    gsap.from('.price-card', { y: 30, opacity: 0, stagger: 0.08, duration: 0.8, ease: 'expo.out', clearProps: 'transform,opacity' });
  }, [data]);
  return (
    <div className="landing" ref={ref}>
      <span className="signin-orb a" /><span className="signin-orb b" /><span className="signin-orb c" />
      <header className="land-top">
        <div className="brand"><span className="brand-mark"><Ic.Logo /></span>tendr</div>
        <a className="btn-ghost" href={`/auth/login?next=${encodeURIComponent(next)}`}>Sign in</a>
      </header>
      <section className="hero">
        <h1>The support desk your whole team can run</h1>
        <p>Cases, client journeys, a knowledge base and live insights in one place. Made in India, priced in rupees.</p>
        {msg === 'disabled' && <p className="form-err">This sign-in is switched off. Ask your Tendr admin.</p>}
        {msg && msg !== 'disabled' && <p className="form-err">Sign-in did not finish ({msg}). Please try again.</p>}
        <div className="hero-cta">
          <a className="btn-dark big" href="/auth/login?action=signup">Start {data?.trialDays || 14}-day free trial</a>
          <a className="btn-ghost big" href={`/auth/login?next=${encodeURIComponent(next)}`}>I have an account</a>
        </div>
        <small>No card needed. Pay by UPI when you are ready.</small>
      </section>
      <section className="pricing" aria-labelledby="pr-h">
        <div className="pricing-head">
          <h2 id="pr-h">Plans</h2>
          <Segmented label="Billing period" options={PERIODS} value={period} onChange={setPeriod} />
        </div>
        <div className="price-grid">
          {(data?.plans || []).map((p, i) => {
            const price = p[period]; const months = PERIODS.find((x) => x.value === period).months;
            return (
              <article key={p.code} className={`price-card ${i === 1 ? 'featured' : ''}`}>
                {i === 1 && <span className="chip published">Most chosen</span>}
                <h3>{p.name}</h3>
                <p className="sub">{p.blurb}</p>
                <div className="price"><b>{rupees(price && price / months)}</b><span>/month{months > 1 ? `, billed ${rupees(price)} ${period}` : ''}</span></div>
                <small className="sub">+ 18% GST</small>
                <ul>{planLines(p).map((l) => <li key={l}><Ic.Check size={14} /> {l}</li>)}</ul>
                <a className={i === 1 ? 'btn-dark' : 'btn-ghost'} href="/auth/login?action=signup" onClick={() => { try { sessionStorage.setItem('tendr-plan', p.code); } catch { /* private mode */ } }}>Try {p.name} free</a>
              </article>
            );
          })}
          {!data && <p className="sub">Loading plans…</p>}
        </div>
      </section>
      <footer className="land-foot"><span>© {new Date().getFullYear()} Tendr</span><span>Sign-in is handled securely by Keycloak.</span></footer>
    </div>
  );
}

/** Signed in for the first time, no business yet: create it (starts the free trial). */
export function Onboarding({ pending, platform, onDone }) {
  const data = usePlans();
  const want = (() => { try { return sessionStorage.getItem('tendr-plan'); } catch { return null; } })();
  const [v, setV] = useState({ business: '', name: pending.name || '', phone: '', teamSize: '2-5', industry: '', city: '', plan: want || 'GROWTH', sample: true });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setV({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  useLayoutEffect(() => { if (!reduced()) gsap.from('.onboard > *', { y: 20, opacity: 0, stagger: 0.06, duration: 0.8, ease: 'expo.out' }); }, []);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const r = await fetch('/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Tendr': '1' }, body: JSON.stringify(v) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Something went wrong');
      window.location.hash = '#/cases'; onDone();
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <div className="signin">
      <span className="signin-orb a" /><span className="signin-orb b" />
      <form className="signin-card onboard wide" onSubmit={submit}>
        <div className="brand"><span className="brand-mark"><Ic.Logo /></span>tendr</div>
        <h1>Set up your business</h1>
        <p>Signed in as {pending.email}. Your {data?.trialDays || 14}-day free trial starts now.</p>
        <div className="form-grid">
          <label className="field full"><span>Business name</span><input value={v.business} onChange={set('business')} required minLength={2} maxLength={120} placeholder="e.g. Sohel Traders" autoFocus /></label>
          <label className="field"><span>Your name</span><input value={v.name} onChange={set('name')} required maxLength={80} /></label>
          <label className="field"><span>Mobile</span><input value={v.phone} onChange={set('phone')} type="tel" placeholder="98xxxxxxxx" pattern="(\+91)?[6-9][0-9]{9}" /></label>
          <label className="field"><span>Team size</span><select value={v.teamSize} onChange={set('teamSize')}>{['Just me', '2-5', '6-15', '16-50', '50+'].map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="field"><span>City</span><input value={v.city} onChange={set('city')} maxLength={60} /></label>
          <label className="field full"><span>Plan to try</span>
            <div className="plan-pick">
              {(data?.plans || []).map((p) => (
                <button type="button" key={p.code} aria-pressed={v.plan === p.code} onClick={() => setV({ ...v, plan: p.code })}>
                  <b>{p.name}</b><small>{rupees(p.monthly)}/mo · {p.limits?.users ? `${p.limits.users} users` : 'unlimited users'}</small>
                </button>
              ))}
            </div>
          </label>
          <label className="check full"><input type="checkbox" checked={v.sample} onChange={set('sample')} /> Start with sample cases and clients to explore (remove them any time)</label>
        </div>
        {err && <p className="form-err" role="alert">{err}</p>}
        <div className="modal-actions">
          <a className="btn-ghost" href="/auth/logout">Sign out</a>
          {platform && <a className="btn-ghost" href="#/console" onClick={() => setTimeout(() => window.location.reload(), 0)}>Super admin console</a>}
          <span style={{ flex: 1 }} />
          <button className="btn-dark" disabled={busy}>{busy ? 'Creating…' : 'Create my business'}</button>
        </div>
      </form>
    </div>
  );
}
