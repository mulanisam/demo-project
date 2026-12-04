import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import Segmented from '../components/Segmented.jsx';
import Avatar from '../components/Avatar.jsx';
import * as Ic from '../components/Icons.jsx';
import { CountUp, Bar, useReveal, reduced, EASE } from '../components/motion.jsx';
import { Menu, Confirm } from '../components/ui.jsx';
import CaseForm from '../components/CaseForm.jsx';
import { useStore } from '../store.jsx';
import { goTo } from '../nav.js';

gsap.registerPlugin(Flip);

const columns = [
  { id: 'new', label: 'New' }, { id: 'working', label: 'Working' },
  { id: 'waiting', label: 'Waiting on client' }, { id: 'resolved', label: 'Resolved' },
];
const nextStatus = { new: 'working', working: 'waiting', waiting: 'resolved' };
const filters = [
  { value: 'pipeline', label: 'Pipeline' }, { value: 'progress', label: 'In progress' },
  { value: 'resolved', label: 'Resolved' }, { value: 'expired', label: 'Late' },
];
const matches = (f, c) => f === 'pipeline' || (f === 'progress' && (c.status === 'working' || c.status === 'waiting')) ||
  (f === 'resolved' && c.status === 'resolved') || (f === 'expired' && c.late);
const fmtWait = (m) => (m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`);
export function caseMeta(c) {
  if (c.status === 'new') return `${c.client} · Waiting ${fmtWait(c.minutes)}`;
  if (c.status === 'working') return `${c.client} · ${c.progress}% through`;
  if (c.status === 'waiting') return `${c.client} · With client ${fmtWait(c.minutes)}`;
  return `${c.client} · Solved`;
}
const COLORS = { billing: 'var(--emerald)', integration: 'var(--coral)', access: 'var(--amber)', other: 'var(--ink-4)' };
const LABELS = { billing: 'Billing questions', integration: 'Integration errors', access: 'Access & login', other: 'Everything else' };
const MAX_RESOLVED = 6;

export default function Cases({ go, openNewCase }) {
  const s = useStore();
  const scope = useReveal([]);
  const board = useRef(null);
  const flipState = useRef(null);
  const [filter, setFilter] = useState('pipeline');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const [reports, setReports] = useState(null);
  const canEdit = s.can('agent');

  useEffect(() => { s.reports(30).then(setReports).catch(() => {}); }, [s.cases.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    if (reduced()) return;
    const ctx = gsap.context(() => {
      gsap.from('.col-head', { opacity: 0, y: 14, duration: 0.8, ease: EASE, stagger: 0.06, delay: 0.2 });
      gsap.from('.kcard', {
        opacity: 0, y: 22, scale: 0.96, duration: 0.9, ease: EASE, delay: 0.3, clearProps: 'transform,opacity',
        stagger: (i, el) => Number(el.dataset.row) * 0.08 + Number(el.dataset.col) * 0.05,
      });
      gsap.from('.connector', { scaleY: 0, transformOrigin: 'top', duration: 0.5, ease: 'power2.out', delay: 0.55, stagger: 0.03 });
    }, board);
    return () => ctx.revert();
  }, []);

  useLayoutEffect(() => {
    if (!flipState.current) return;
    const state = flipState.current;
    flipState.current = null;
    if (reduced()) return;
    Flip.from(state, { duration: 0.8, ease: 'expo.inOut', absolute: true, nested: true,
      onEnter: (els) => gsap.fromTo(els, { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.6 }) });
  }, [s.cases]);

  useEffect(() => {
    const fresh = board.current?.querySelector('.kcard.fresh');
    if (!fresh) return;
    if (!reduced()) gsap.from(fresh, { y: -30, opacity: 0, scale: 0.9, duration: 0.9, ease: 'back.out(1.8)' });
    const t = setTimeout(s.clearFresh, 2600);
    return () => clearTimeout(t);
  }, [s.cases, s.clearFresh]);

  const move = async (c, status) => {
    if (!status || status === c.status) return;
    flipState.current = Flip.getState(board.current.querySelectorAll('.kcard, .count'));
    try { await s.setStatus(c.id, status); } catch { flipState.current = null; }
  };

  const open = s.cases.filter((c) => c.status !== 'resolved');
  const sla = open.length ? Math.round(((open.length - open.filter((c) => c.late).length) / open.length) * 100) : 100;

  return (
    <div ref={scope}>
      <h1>Cases overview</h1>
      <section className="panel reveal" aria-labelledby="pipe-h">
        <div className="panel-head">
          <h2 id="pipe-h">Case pipeline</h2>
          <Segmented label="Filter cases" options={filters} value={filter} onChange={setFilter} />
          <div style={{ display: 'flex', gap: 10 }}>
            {canEdit && <button className="btn-dark" onClick={openNewCase}><Ic.Plus /> New case</button>}
            <Menu label="Export" trigger={(p) => <button className="icon-btn" {...p}><Ic.Share /></button>} items={[
              { label: 'Download cases (CSV)', onClick: () => { goTo('/api/export/cases.csv'); } },
              { label: 'Print this page', onClick: () => window.print() },
            ]} />
          </div>
        </div>
        <div className="kanban" ref={board}>
          {columns.map((col, ci) => {
            const all = s.cases.filter((c) => c.status === col.id);
            const list = col.id === 'resolved' ? all.slice(0, MAX_RESOLVED) : all;
            return (
              <div key={col.id} className={`kcol ${dragOver === col.id ? 'drop' : ''}`}
                onDragOver={(e) => { if (canEdit) { e.preventDefault(); setDragOver(col.id); } }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(null); }}
                onDrop={(e) => { e.preventDefault(); setDragOver(null); const c = s.cases.find((x) => x.id === Number(e.dataTransfer.getData('text/case'))); if (c) move(c, col.id); }}>
                <div className="col-head">{col.label}<span className="count" data-flip-id={'count-' + col.id}>{all.length}</span></div>
                {list.map((c, ri) => (
                  <div key={c.id}>
                    <div className="connector" />
                    <div role="button" tabIndex={0} draggable={canEdit}
                      onDragStart={(e) => { e.dataTransfer.setData('text/case', String(c.id)); e.dataTransfer.effectAllowed = 'move'; }}
                      className={`kcard ${c.fresh ? 'fresh' : ''} ${matches(filter, c) ? '' : 'dim'} pr-${c.priority}`}
                      data-flip-id={'case-' + c.id} data-row={ri} data-col={ci}
                      onClick={() => go('journeys', c.id)} onKeyDown={(e) => e.key === 'Enter' && go('journeys', c.id)}
                      aria-label={`${c.title}, ${caseMeta(c)}${c.late ? ', late' : ''}. Open journey`}>
                      <Avatar seed={c.seed} size={40} ring={c.late} />
                      <div className="body">
                        <div className="t">{c.title}</div>
                        <div className="m">{caseMeta(c)}{c.late && <span className="late">LATE</span>}</div>
                      </div>
                      <Menu label={`Actions for ${c.title}`} trigger={(p) => (
                        <button className="act" {...p} title="Actions">
                          {c.status === 'resolved' ? <Ic.Checks /> : c.status === 'waiting' ? <Ic.Clock /> : <Ic.Dots />}
                        </button>
                      )} items={[
                        { label: 'Open journey', onClick: () => go('journeys', c.id) },
                        canEdit && nextStatus[c.status] && { label: `Move to ${columns.find((k) => k.id === nextStatus[c.status]).label}`, onClick: () => move(c, nextStatus[c.status]) },
                        canEdit && c.status === 'resolved' && { label: 'Reopen', onClick: () => move(c, 'working') },
                        canEdit && { label: 'Edit', onClick: () => setEditing(c) },
                        s.can('manager') && { label: 'Delete', danger: true, onClick: () => setDeleting(c) },
                      ]} />
                    </div>
                  </div>
                ))}
                {all.length > list.length && <button className="more" onClick={() => setFilter('resolved')}>+{all.length - list.length} more resolved in the last 14 days</button>}
                {!all.length && <div className="empty-col">{canEdit ? 'Drop a case here' : 'Nothing here'}</div>}
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid-2">
        <Drivers reports={reports} />
        <section className="panel reveal" aria-labelledby="health-h">
          <h2 id="health-h">Case health</h2>
          <p className="sub">Rolling, across every open case</p>
          <div className="gauges">
            <Gauge frac={reports?.firstReplyHours != null ? Math.min(1, reports.firstReplyHours / 4) : 0} color="var(--emerald)" value={reports?.firstReplyHours ?? 0} decimals={1} suffix=" h" label="First reply" sub="average, 30 days" />
            <Gauge frac={(reports?.csat ?? 0) / 5} color="var(--amber)" value={reports?.csat ?? 0} decimals={1} label="Satisfaction" sub="out of 5" delay={0.15} />
            <Gauge frac={sla / 100} color="var(--coral)" value={sla} suffix="%" label="Inside SLA" sub="open cases" delay={0.3} />
          </div>
        </section>
      </div>
      {editing && <CaseForm initial={editing} onClose={() => setEditing(null)} />}
      {deleting && <Confirm title="Delete case?" body={`“${deleting.title}” and its comments and steps will be deleted. This cannot be undone.`}
        onYes={() => s.deleteCase(deleting.id)} onClose={() => setDeleting(null)} />}
    </div>
  );
}

function Drivers({ reports }) {
  const [period, setPeriod] = useState(30);
  const segs = useRef([]);
  const prev = useRef(null);
  const R = 80, C = 2 * Math.PI * R, GAP = 7;
  const d = reports?.drivers[period];
  const data = (d?.rows || ['billing', 'integration', 'access', 'other'].map((k) => ({ category: k, pct: 0 })))
    .map((r) => ({ label: LABELS[r.category], value: r.pct, color: COLORS[r.category] }));
  const key = data.map((x) => x.value).join(',');
  useEffect(() => {
    const from = prev.current || data.map(() => 0);
    const proxy = { t: 0 };
    const draw = (t) => {
      let acc = 0;
      data.forEach((x, i) => {
        const v = from[i] + (x.value - from[i]) * t;
        const len = Math.max(0, (v / 100) * C - GAP);
        const el = segs.current[i];
        if (el) { el.setAttribute('stroke-dasharray', `${len} ${C}`); el.setAttribute('stroke-dashoffset', String(-acc)); }
        acc += (v / 100) * C;
      });
    };
    prev.current = data.map((x) => x.value);
    if (reduced()) { draw(1); return; }
    const tw = gsap.to(proxy, { t: 1, duration: 1.4, ease: 'expo.inOut', delay: from.every((x) => !x) ? 0.35 : 0, onUpdate: () => draw(proxy.t) });
    return () => tw.kill();
  }, [key, C]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="panel reveal" aria-labelledby="drv-h">
      <div className="panel-head" style={{ alignItems: 'flex-start' }}>
        <div><h2 id="drv-h">Top case drivers</h2><p className="sub">Cases opened in the last {period} days</p></div>
        <Segmented className="small" label="Period" options={[{ value: 30, label: '30 days' }, { value: 90, label: '90 days' }]} value={period} onChange={setPeriod} />
      </div>
      <div className="drivers">
        <div className="donut-wrap">
          <svg viewBox="0 0 200 200" width="190" height="190" style={{ transform: 'rotate(-90deg)' }} aria-hidden="true">
            <circle cx="100" cy="100" r={R} fill="none" stroke="var(--line)" strokeWidth="22" />
            {data.map((x, i) => <circle key={x.label} ref={(el) => (segs.current[i] = el)} cx="100" cy="100" r={R} fill="none" stroke={x.color} strokeWidth="22" strokeDasharray={`0 ${C}`} />)}
          </svg>
          <div className="donut-center"><b><CountUp value={d?.total ?? 0} /></b><span>cases</span></div>
        </div>
        <div className="legend">
          {data.map((x, i) => (
            <div className="legend-row" key={x.label}>
              <span className="sw" style={{ background: x.color }} />
              <span>{x.label}</span>
              <Bar pct={x.value} color={x.color} delay={0.3 + i * 0.08} />
              <span className="pct"><CountUp value={x.value} suffix="%" /></span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Gauge({ frac, color, value, decimals = 0, suffix = '', label, sub, delay = 0 }) {
  const arc = useRef(null);
  const R = 54, C = 2 * Math.PI * R, SPAN = 0.78;
  useEffect(() => {
    const target = C * SPAN * (1 - Math.min(1, Math.max(0, frac)));
    if (reduced()) { arc.current.style.strokeDashoffset = target; return; }
    const t = gsap.to(arc.current, { strokeDashoffset: target, duration: 1.8, ease: 'expo.out', delay: 0.4 + delay });
    return () => t.kill();
  }, [frac, C, delay]);
  return (
    <div>
      <div className="gauge">
        <svg viewBox="0 0 130 130" width="130" height="130" style={{ transform: `rotate(${90 + (1 - SPAN) * 180}deg)` }} aria-hidden="true">
          <circle cx="65" cy="65" r={R} fill="none" stroke="var(--line)" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${C * SPAN} ${C}`} />
          <circle ref={arc} cx="65" cy="65" r={R} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${C * SPAN} ${C}`} strokeDashoffset={C * SPAN} />
        </svg>
        <b><CountUp value={value} decimals={decimals} suffix={suffix} delay={0.4 + delay} duration={1.8} /></b>
      </div>
      <div className="gauge-l">{label}</div>
      <div className="gauge-s">{sub}</div>
    </div>
  );
}
