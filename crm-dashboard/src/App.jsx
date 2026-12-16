import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import Segmented from './components/Segmented.jsx';
import Avatar from './components/Avatar.jsx';
import * as Ic from './components/Icons.jsx';
import { reduced } from './components/motion.jsx';
import { Menu, timeAgo } from './components/ui.jsx';
import CaseForm from './components/CaseForm.jsx';
import { StoreProvider, useStore, ApiError, api } from './store.jsx';
import Cases from './pages/Cases.jsx';
import Leads from './pages/Leads.jsx';
import Inbox from './pages/Inbox.jsx';
import Journeys from './pages/Journeys.jsx';
import Insights from './pages/Insights.jsx';
import Clients from './pages/Clients.jsx';
import Knowledge from './pages/Knowledge.jsx';
import Settings from './pages/Settings.jsx';
import Console from './pages/Console.jsx';
import { Landing, Onboarding } from './pages/Public.jsx';
import { goTo, PREVIEW } from './nav.js';

const routes = [
  { value: 'inbox', label: 'Inbox' },
  { value: 'leads', label: 'Leads' },
  { value: 'cases', label: 'Cases' },
  { value: 'journeys', label: 'Journeys' },
  { value: 'clients', label: 'Clients' },
  { value: 'knowledge', label: 'Knowledge' },
  { value: 'insights', label: 'Insights' },
];
const readRoute = () => {
  const [, r, id] = (window.location.hash || '#/cases').split('/');
  return { page: [...routes.map((x) => x.value), 'settings', 'console'].includes(r) ? r : 'cases', id: id ? (isNaN(id) ? id : Number(id)) : undefined };
};

export default function App() {
  const [me, setMe] = useState(undefined); // undefined = checking, null = signed out
  const [toast, setToast] = useState(null);
  const notify = useCallback((msg, kind) => setToast({ msg, kind, k: Date.now() }), []);
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('tendr-theme', theme); } catch { /* private mode */ }
  }, [theme]);

  useEffect(() => {
    const on = (e) => notify(e.detail);
    window.addEventListener('tendr:notify', on);
    return () => window.removeEventListener('tendr:notify', on);
  }, [notify]);

  const [pending, setPending] = useState(null); // signed in, but no business yet
  const loadMe = useCallback(() => {
    fetch('/api/me', { credentials: 'same-origin' })
      .then(async (r) => {
        if (!r.ok) return setMe(null);
        const j = await r.json();
        if (j.pending) { setPending({ ...j.pending, platform: j.platform }); return setMe(null); }
        setPending(null); setMe({ ...j.user, platform: j.platform, subscription: j.subscription });
      })
      .catch(() => setMe(null));
  }, []);
  useEffect(() => { loadMe(); }, [loadMe]);
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => { const on = () => setHash(window.location.hash); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);

  if (me === undefined && !pending) return <div className="boot"><span className="spinner" aria-label="Loading" /></div>;
  const toastEl = toast && <Toast key={toast.k} msg={toast.msg} kind={toast.kind} onDone={() => setToast(null)} />;
  if (pending && pending.platform && hash.startsWith('#/console')) return <><ConsoleOnly theme={theme} notify={notify} />{toastEl}</>;
  if (pending) return <Onboarding pending={pending} platform={pending.platform} onDone={() => { setMe(undefined); setPending(null); loadMe(); }} />;
  if (me === null) return PREVIEW ? <SignIn /> : <Landing />;
  return (
    <StoreProvider me={me} setMe={setMe} notify={notify}>
      <Shell theme={theme} setTheme={setTheme} notify={notify} />
      {toastEl}
    </StoreProvider>
  );
}

function SignIn() {
  const ref = useRef(null);
  const msg = new URLSearchParams(window.location.search).get('signin');
  useLayoutEffect(() => {
    if (reduced()) return;
    const tl = gsap.timeline();
    tl.from('.signin-card', { y: 40, opacity: 0, scale: 0.96, duration: 1, ease: 'expo.out' })
      .from('.signin-card > *', { y: 14, opacity: 0, stagger: 0.07, duration: 0.7, ease: 'expo.out' }, 0.15)
      .from('.signin-orb', { scale: 0, opacity: 0, stagger: 0.12, duration: 1.4, ease: 'elastic.out(1,.6)' }, 0);
    return () => tl.kill();
  }, []);
  const next = window.location.hash ? '/' + window.location.hash : '/';
  return (
    <div className="signin" ref={ref}>
      <span className="signin-orb a" /><span className="signin-orb b" /><span className="signin-orb c" />
      <div className="signin-card">
        <div className="brand"><span className="brand-mark"><Ic.Logo /></span>tendr</div>
        <h1>Welcome back</h1>
        <p>Sign in to see your cases, clients and team.</p>
        {msg === 'disabled' && <p className="form-err">This sign-in is switched off. Ask your Tendr admin.</p>}
        {msg && msg !== 'disabled' && <p className="form-err">Sign-in did not finish ({msg}). Please try again.</p>}
        <a className="btn-dark big" href={`/auth/login?next=${encodeURIComponent(next)}`}>Sign in</a>
        <small>Sign-in is handled securely by Keycloak.</small>
      </div>
    </div>
  );
}

function Shell({ theme, setTheme, notify }) {
  const s = useStore();
  const [route, setRoute] = useState(readRoute);
  const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [newCase, setNewCase] = useState(false);
  const pageRef = useRef(null);

  useEffect(() => {
    const on = () => setRoute(readRoute());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = useCallback((page, id) => { window.location.hash = `/${page}${id ? '/' + id : ''}`; }, []);

  // keyboard: "/" search, "n" new case
  useEffect(() => {
    const k = (e) => {
      if (e.target.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '/') { e.preventDefault(); setSearchOpen(true); }
      if (e.key === 'n' && s.can('agent')) { e.preventDefault(); setNewCase(true); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [s]);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0 });
    if (reduced() || !pageRef.current) return;
    const h = pageRef.current.querySelector('h1');
    if (h) gsap.fromTo(h, { opacity: 0, x: -24 }, { opacity: 1, x: 0, duration: 0.8, ease: 'expo.out' });
  }, [route.page, route.id]);

  const toggleTheme = (t) => {
    if (t === theme) return;
    if (!reduced()) gsap.fromTo('.shell', { opacity: 0.6 }, { opacity: 1, duration: 0.6, ease: 'power2.out' });
    setTheme(t);
  };
  const props = { go, notify, routeId: route.id, openNewCase: () => setNewCase(true) };

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      {PREVIEW && <PreviewBar />}
      <header className="topbar">
        <a className="brand" href="#/cases"><span className="brand-mark"><Ic.Logo /></span>tendr</a>
        <Segmented className="nav" label="Sections" options={routes} value={route.page} onChange={(v) => go(v)} />
        <div className="top-actions">
          <button className="icon-btn" aria-label="Search cases (/)" onClick={() => setSearchOpen(true)}><Ic.Search /></button>
          <Bell go={go} />
          <Menu label="Your account" align="right"
            trigger={(p) => <button className="me" {...p}><Avatar seed={s.me.seed} size={46} title={s.me.name} /></button>}
            items={[
              { label: `${s.me.name} · ${s.me.role}`, onClick: () => go('settings') },
              { label: 'Settings', onClick: () => go('settings') },
              s.can('admin') && s.me.subscription && { label: 'Subscription', onClick: () => go('settings', 'subscription') },
              s.me.platform && { label: 'Super admin console', onClick: () => go('console') },
              { label: 'Change password', onClick: () => { goTo('/auth/login?action=password&next=' + encodeURIComponent('/#/settings')); } },
              { label: 'Sign out', danger: true, onClick: () => { goTo('/auth/logout'); } },
            ]} />
        </div>
      </header>

      <div className="shell">
        <Rail collapsed={collapsed} setCollapsed={setCollapsed} theme={theme} toggleTheme={toggleTheme}
          onNew={() => setNewCase(true)} onSearch={() => setSearchOpen(true)} go={go} canAdd={s.can('agent')} />
        <main id="main" ref={pageRef}>
          <PlanBanner sub={s.me.subscription} admin={s.can('admin')} go={go} />
          {route.page === 'inbox' && <Inbox key="inbox" {...props} />}
          {route.page === 'leads' && <Leads key="leads" {...props} />}
          {route.page === 'cases' && <Cases key="cases" {...props} />}
          {route.page === 'journeys' && <Journeys key={'j' + (route.id || '')} {...props} />}
          {route.page === 'clients' && <Clients key={'c' + (route.id || '')} {...props} />}
          {route.page === 'knowledge' && <Knowledge key="k" {...props} />}
          {route.page === 'insights' && <Insights key="insights" {...props} />}
          {route.page === 'settings' && <Settings key="settings" {...props} />}
          {route.page === 'console' && (s.me.platform ? <Console key="console" notify={notify} /> : <Cases key="cases" {...props} />)}
        </main>
      </div>

      {searchOpen && <SearchOverlay onClose={() => setSearchOpen(false)} go={go} />}
      {newCase && <CaseForm onClose={() => setNewCase(false)} onSaved={() => route.page !== 'cases' && go('cases')} />}
    </>
  );
}

function Bell({ go }) {
  const s = useStore();
  const [items, setItems] = useState(null);
  const late = s.cases.filter((c) => c.late).length;
  const [inbox, setInbox] = useState(null);
  useEffect(() => {
    const get = () => api('GET', '/api/inbox?filter=unread').then((r) => setInbox(r.counts)).catch(() => {});
    get(); const t = setInterval(get, 30000); return () => clearInterval(t);
  }, []);
  const unread = inbox?.unread || 0; const due = inbox?.due || 0;
  return (
    <Menu label={`Notifications${unread ? `, ${unread} unread conversations` : ''}${late ? `, ${late} late cases` : ''}`} align="right"
      trigger={(p) => (
        <button className="icon-btn" {...p} onClick={async () => { p.onClick(); try { setItems((await s.activity(8)).activity); } catch { /* shown by store */ } }}>
          <Ic.Bell />{(late > 0 || unread > 0 || due > 0) && <span className="dot" />}
        </button>
      )}
      items={[
        unread > 0 && { label: `💬 ${unread} conversation${unread > 1 ? 's' : ''} waiting for a reply`, onClick: () => go('inbox') },
        due > 0 && { label: `⏰ ${due} of your lead follow-ups ${due > 1 ? 'are' : 'is'} due`, onClick: () => go('leads') },
        late > 0 && { label: `⚠ ${late} case${late > 1 ? 's are' : ' is'} past the reply time`, onClick: () => go('cases') },
        ...(items || []).map((a) => ({ label: `${a.user_name || 'Someone'} ${a.action.replace('_', ' ')} ${a.detail ? '“' + a.detail.slice(0, 40) + '”' : ''} · ${timeAgo(a.created_at)}`, onClick: () => (a.entity === 'case' && a.entity_id ? go('journeys', a.entity_id) : a.entity === 'lead' && a.entity_id ? go('inbox', a.entity_id) : go('settings')) })),
        { label: 'See all activity', onClick: () => go('settings') },
      ]} />
  );
}

function Rail({ collapsed, setCollapsed, theme, toggleTheme, onNew, onSearch, go, canAdd }) {
  const ref = useRef(null);
  const ind = useRef(null);
  const firstTheme = useRef(true);
  useLayoutEffect(() => {
    const y = theme === 'dark' ? 0 : 40;
    if (firstTheme.current || reduced()) gsap.set(ind.current, { y });
    else gsap.to(ind.current, { y, duration: 0.6, ease: 'back.out(1.6)' });
    firstTheme.current = false;
  }, [theme]);
  useLayoutEffect(() => {
    if (reduced()) return;
    gsap.fromTo(ref.current.querySelectorAll('.rail-btn'), { opacity: 0, x: -10 }, { opacity: 1, x: 0, stagger: 0.05, duration: 0.6, ease: 'expo.out', delay: 0.1 });
  }, [collapsed]);
  return (
    <nav ref={ref} className={`rail ${collapsed ? 'collapsed' : ''}`} aria-label="Quick actions" style={{ height: collapsed ? 210 : undefined, minHeight: collapsed ? 0 : undefined }}>
      <button className="rail-btn" aria-label={collapsed ? 'Expand rail' : 'Collapse rail'} onClick={() => setCollapsed(!collapsed)}>
        <span style={{ display: 'grid', transform: collapsed ? 'rotate(180deg)' : 'none', transition: 'transform .5s var(--ease)' }}><Ic.ChevronLeft /></span>
      </button>
      <span className="sep" />
      {canAdd && <button className="rail-btn primary" aria-label="New case (N)" title="New case (N)" onClick={onNew}><Ic.Plus /></button>}
      <div className="collapsible" style={{ display: collapsed ? 'none' : 'contents' }}>
        <button className="rail-btn" aria-label="Search (/)" title="Search (/)" onClick={onSearch}><Ic.Search /></button>
        <button className="rail-btn" aria-label="Journeys" title="Journeys" onClick={() => go('journeys')}><Ic.Flow /></button>
        <a className="rail-btn" aria-label="Download cases as CSV" title="Download cases (CSV)" href="/api/export/cases.csv"><Ic.Download /></a>
        <button className="rail-btn" aria-label="Settings" title="Settings" onClick={() => go('settings')}><Ic.Keyboard /></button>
        <span className="spacer" />
        <div className="theme-sw" role="group" aria-label="Theme">
          <span ref={ind} className="ind" style={{ top: 4 }} />
          <button aria-pressed={theme === 'dark'} aria-label="Dark theme" onClick={() => toggleTheme('dark')}><Ic.Moon /></button>
          <button aria-pressed={theme === 'light'} aria-label="Light theme" onClick={() => toggleTheme('light')}><Ic.Sun /></button>
        </div>
      </div>
    </nav>
  );
}

function SearchOverlay({ onClose, go }) {
  const s = useStore();
  const [q, setQ] = useState('');
  const box = useRef(null);
  const scrim = useRef(null);
  const close = () => {
    if (reduced()) return onClose();
    gsap.to(box.current, { y: -12, scale: 0.97, opacity: 0, duration: 0.25, ease: 'power2.in' });
    gsap.to(scrim.current, { opacity: 0, duration: 0.3, onComplete: onClose });
  };
  useLayoutEffect(() => {
    if (reduced()) return;
    gsap.from(scrim.current, { opacity: 0, duration: 0.3 });
    gsap.from(box.current, { y: -20, scale: 0.96, opacity: 0, duration: 0.6, ease: 'expo.out' });
  }, []);
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  const t = q.toLowerCase();
  const res = useMemo(() => [
    ...s.cases.filter((c) => (c.title + c.client).toLowerCase().includes(t)).slice(0, 6).map((c) => ({ k: 'c' + c.id, seed: c.seed, title: c.title, sub: `Case · ${c.client}`, go: () => go('journeys', c.id) })),
    ...s.companies.filter((c) => c.name.toLowerCase().includes(t)).slice(0, 4).map((c) => ({ k: 'o' + c.id, seed: c.id * 3 + 1, title: c.name, sub: 'Client', go: () => go('clients', c.id) })),
    ...s.contacts.filter((c) => (c.name + c.email + c.phone).toLowerCase().includes(t)).slice(0, 4).map((c) => ({ k: 'p' + c.id, seed: c.id, title: c.name, sub: `Contact · ${c.email || c.phone}`, go: () => go('clients', c.company_id || undefined) })),
    ...s.articles.filter((a) => a.title.toLowerCase().includes(t)).slice(0, 3).map((a) => ({ k: 'a' + a.id, seed: a.id + 5, title: a.title, sub: 'Knowledge', go: () => go('knowledge') })),
  ], [t, s, go]);
  return (
    <div className="scrim" ref={scrim} onMouseDown={(e) => e.target === scrim.current && close()}>
      <div className="search-box" ref={box} role="dialog" aria-label="Search">
        <input autoFocus placeholder="Search cases, clients, contacts, articles…" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && res[0]) { onClose(); res[0].go(); } }} />
        <div className="res">
          {res.map((r) => (
            <button key={r.k} onClick={() => { onClose(); r.go(); }}>
              <Avatar seed={r.seed} size={34} />
              <span><b style={{ fontWeight: 600 }}>{r.title}</b><br /><small style={{ color: 'var(--ink-3)' }}>{r.sub}</small></span>
            </button>
          ))}
          {!res.length && <p style={{ padding: 12, color: 'var(--ink-3)' }}>Nothing matches “{q}”.</p>}
        </div>
      </div>
    </div>
  );
}

function Toast({ msg, kind, onDone }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const tl = gsap.timeline({ onComplete: onDone });
    tl.from(ref.current, { y: 30, opacity: 0, scale: 0.9, duration: 0.6, ease: 'back.out(2)' })
      .to(ref.current, { y: 20, opacity: 0, duration: 0.35, ease: 'power2.in' }, kind === 'error' ? '+=4' : '+=2.2');
    return () => tl.kill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div className={`toast ${kind === 'error' ? 'error' : ''}`} ref={ref} role={kind === 'error' ? 'alert' : 'status'}>{msg}</div>;
}

export { ApiError };

function PreviewBar() {
  return (
    <div className="preview-bar" role="note">
      <span><b>Preview</b> with sample data. Everything works; your changes stay in this browser only.</span>
      <button onClick={() => import('./preview/mock.js').then((m) => m.resetPreview())}>Reset preview</button>
    </div>
  );
}

/** Trial days left, payment due or read-only: one calm line above every page. */
function PlanBanner({ sub, admin, go }) {
  if (!sub) return null;
  const { status: st } = sub;
  let msg = null; let warn = false;
  if (st === 'TRIAL' && sub.trialDaysLeft <= 7) msg = `Free trial: ${sub.trialDaysLeft} day${sub.trialDaysLeft === 1 ? '' : 's'} left.`;
  if (st === 'PAST_DUE') { warn = true; msg = `Your renewal is due. Tendr becomes read-only in ${sub.graceDaysLeft} day${sub.graceDaysLeft === 1 ? '' : 's'}.`; }
  if (st === 'READ_ONLY') { warn = true; msg = 'Your subscription has ended. Tendr is read-only: you can see and export, but not add or change.'; }
  if (!msg) return null;
  return (
    <div className={`plan-banner ${warn ? 'warn' : ''}`} role="status">
      <span>{msg}</span>
      {admin ? <button className="btn-ghost sm" onClick={() => go('settings', 'subscription')}>Choose a plan</button> : <small>Ask your Tendr admin to renew.</small>}
    </div>
  );
}

/** Super admin console for an owner sign-in that has no business of its own. */
function ConsoleOnly({ theme, notify }) {
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return (
    <>
      <header className="topbar">
        <a className="brand" href="#/console"><span className="brand-mark"><Ic.Logo /></span>tendr</a>
        <span />
        <div className="top-actions"><a className="btn-ghost" href="/auth/logout">Sign out</a></div>
      </header>
      <div className="shell"><main id="main"><Console notify={notify} /></main></div>
    </>
  );
}
