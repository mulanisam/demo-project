import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import Segmented from './components/Segmented.jsx';
import Avatar from './components/Avatar.jsx';
import * as Ic from './components/Icons.jsx';
import { reduced } from './components/motion.jsx';
import { initialCases, people, stages } from './data.js';
import Cases from './pages/Cases.jsx';
import Journeys from './pages/Journeys.jsx';
import Insights from './pages/Insights.jsx';

const routes = [
  { value: 'cases', label: 'Cases' },
  { value: 'journeys', label: 'Journeys' },
  { value: 'insights', label: 'Insights' },
];
const readRoute = () => {
  const [, r, id] = (window.location.hash || '#/cases').split('/');
  return { page: routes.some((x) => x.value === r) ? r : 'cases', id };
};

// Seed journey progress for every case from its status.
function seedJourneys(cases) {
  const total = stages.reduce((n, s) => n + s.steps.length, 0);
  const out = {};
  cases.forEach((c, ci) => {
    const assigned = {};
    const done = {};
    const depth = { new: 2, working: 6, waiting: 9, resolved: total }[c.status] ?? 2;
    for (let i = 0; i < Math.min(depth + 2, total); i++) {
      if (i < depth + (c.status === 'new' ? 2 : 1)) assigned[i] = people[(ci * 3 + i) % people.length].id;
      if (i < depth - (c.status === 'resolved' ? 0 : 1)) done[i] = true;
    }
    if (c.id === 'c1') { Object.keys(done).forEach((k) => delete done[k]); done[0] = true; }
    out[c.id] = { assigned, done };
  });
  return out;
}

export default function App() {
  const [route, setRoute] = useState(readRoute);
  const [cases, setCases] = useState(initialCases);
  const [journeys, setJourneys] = useState(() => seedJourneys(initialCases));
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const pageRef = useRef(null);

  useEffect(() => {
    const on = () => setRoute(readRoute());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('tendr-theme', theme); } catch (e) { /* ignore */ }
  }, [theme]);

  // Page transition: heading slides in, scroll to top.
  useLayoutEffect(() => {
    window.scrollTo({ top: 0 });
    if (reduced() || !pageRef.current) return;
    gsap.fromTo(pageRef.current.querySelector('h1'), { opacity: 0, x: -24 }, { opacity: 1, x: 0, duration: 0.8, ease: 'expo.out' });
  }, [route.page, route.id]);

  const go = (page, id) => { window.location.hash = `/${page}${id ? '/' + id : ''}`; };
  const notify = (msg) => { setToast({ msg, k: Date.now() }); };

  const toggleTheme = (t) => {
    if (t === theme) return;
    if (!reduced()) gsap.fromTo('.shell', { opacity: 0.6 }, { opacity: 1, duration: 0.6, ease: 'power2.out' });
    setTheme(t);
  };

  const addCase = () => {
    const n = cases.length + 1;
    const c = {
      id: 'c' + Date.now(), title: ['Sync gaps after migration', 'Login throttled on VPN', 'Tax lines rounding off', 'Slack alerts duplicated'][n % 4],
      client: ['Oakhaven Co', 'Saltmarsh', 'Quarry Bay', 'Lumenfold'][n % 4], status: 'new', minutes: 0, seed: n * 5, team: 't1', owner: 'p1',
      budget: 5000, fresh: true, summary: 'Newly opened case — awaiting triage.',
    };
    setCases((cs) => [c, ...cs]);
    setJourneys((j) => ({ ...j, [c.id]: { assigned: {}, done: {} } }));
    notify(`Opened “${c.title}”`);
  };

  const me = people[0];
  const props = { cases, setCases, journeys, setJourneys, go, notify, addCase, routeId: route.id };

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="topbar">
        <div className="brand"><span className="brand-mark"><Ic.Logo /></span>tendr</div>
        <Segmented className="nav" label="Sections" options={routes} value={route.page} onChange={(v) => go(v)} />
        <div className="top-actions">
          <button className="icon-btn" aria-label="Search cases" onClick={() => setSearchOpen(true)}><Ic.Search /></button>
          <button className="icon-btn" aria-label="Notifications, 3 unread" onClick={() => notify('3 cases are past their time allowance')}><Ic.Bell /><span className="dot" /></button>
          <span className="me"><Avatar seed={me.seed} size={46} title={me.name} /></span>
        </div>
      </header>

      <div className="shell">
        <Rail collapsed={collapsed} setCollapsed={setCollapsed} theme={theme} toggleTheme={toggleTheme}
          onNew={addCase} onSearch={() => setSearchOpen(true)} go={go} notify={notify} />
        <main id="main" ref={pageRef}>
          {route.page === 'cases' && <Cases key="cases" {...props} />}
          {route.page === 'journeys' && <Journeys key={'j' + (route.id || '')} {...props} />}
          {route.page === 'insights' && <Insights key="insights" {...props} />}
        </main>
      </div>

      {searchOpen && <SearchOverlay cases={cases} onClose={() => setSearchOpen(false)} onPick={(id) => { setSearchOpen(false); go('journeys', id); }} />}
      {toast && <Toast key={toast.k} msg={toast.msg} onDone={() => setToast(null)} />}
    </>
  );
}

function Rail({ collapsed, setCollapsed, theme, toggleTheme, onNew, onSearch, go, notify }) {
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
      <button className="rail-btn primary" aria-label="New case" onClick={onNew}><Ic.Plus /></button>
      <div className="collapsible" style={{ display: collapsed ? 'none' : 'contents' }}>
        <button className="rail-btn" aria-label="Search" onClick={onSearch}><Ic.Search /></button>
        <button className="rail-btn" aria-label="Journeys" onClick={() => go('journeys')}><Ic.Flow /></button>
        <button className="rail-btn" aria-label="Export" onClick={() => notify('Export queued — you’ll get a CSV shortly')}><Ic.Download /></button>
        <button className="rail-btn" aria-label="Keyboard shortcuts" onClick={() => notify('Press / to search, N for a new case')}><Ic.Keyboard /></button>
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

function SearchOverlay({ cases, onClose, onPick }) {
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
  const res = useMemo(() => cases.filter((c) => (c.title + c.client).toLowerCase().includes(q.toLowerCase())).slice(0, 8), [q, cases]);
  return (
    <div className="scrim" ref={scrim} onMouseDown={(e) => e.target === scrim.current && close()}>
      <div className="search-box" ref={box} role="dialog" aria-label="Search cases">
        <input autoFocus placeholder="Search cases or clients…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="res">
          {res.map((c) => (
            <button key={c.id} onClick={() => onPick(c.id)}>
              <Avatar seed={c.seed} size={34} />
              <span><b style={{ fontWeight: 600 }}>{c.title}</b><br /><small style={{ color: 'var(--ink-3)' }}>{c.client}</small></span>
            </button>
          ))}
          {!res.length && <p style={{ padding: 12, color: 'var(--ink-3)' }}>No cases match “{q}”.</p>}
        </div>
      </div>
    </div>
  );
}

function Toast({ msg, onDone }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const tl = gsap.timeline({ onComplete: onDone });
    tl.from(ref.current, { y: 30, opacity: 0, scale: 0.9, duration: 0.6, ease: 'back.out(2)' })
      .to(ref.current, { y: 20, opacity: 0, duration: 0.35, ease: 'power2.in' }, '+=2.2');
    return () => tl.kill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div className="toast" ref={ref} role="status">{msg}</div>;
}
