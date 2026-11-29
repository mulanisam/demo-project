import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import Segmented from '../components/Segmented.jsx';
import Avatar from '../components/Avatar.jsx';
import * as Ic from '../components/Icons.jsx';
import { CountUp, Bar, useReveal, reduced, EASE } from '../components/motion.jsx';
import { columns, drivers, driverTotals } from '../data.js';

gsap.registerPlugin(Flip);

const nextStatus = { new: 'working', working: 'waiting', waiting: 'resolved', resolved: 'resolved' };
const filters = [
  { value: 'pipeline', label: 'Pipeline' },
  { value: 'progress', label: 'In progress' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'expired', label: 'Expired' },
];
const matches = (f, c) =>
  f === 'pipeline' || (f === 'progress' && (c.status === 'working' || c.status === 'waiting')) ||
  (f === 'resolved' && c.status === 'resolved') || (f === 'expired' && c.late);

function meta(c) {
  if (c.status === 'new') return `${c.client} · ${c.minutes ? `Waiting ${c.minutes} min` : 'Just opened'}`;
  if (c.status === 'working') return `${c.client} · ${c.progress ?? 10}% through`;
  if (c.status === 'waiting') return `${c.client} · With client ${c.minutes ?? 1} min`;
  return `${c.client} · Solved`;
}

export default function Cases({ cases, setCases, go, notify, addCase }) {
  const scope = useReveal([]);
  const board = useRef(null);
  const flipState = useRef(null);
  const [filter, setFilter] = useState('pipeline');

  // Wave-in of the board: cards per row, connectors grow.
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

  // Flip cards between columns after a move.
  useLayoutEffect(() => {
    if (!flipState.current) return;
    const state = flipState.current;
    flipState.current = null;
    if (reduced()) return;
    Flip.from(state, {
      duration: 0.8, ease: 'expo.inOut', absolute: true, nested: true,
      onEnter: (els) => gsap.fromTo(els, { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.6 }),
    });
  }, [cases]);

  // Newly created card: drop in + glow.
  useEffect(() => {
    const fresh = board.current?.querySelector('.kcard.fresh');
    if (!fresh) return;
    if (!reduced()) gsap.from(fresh, { y: -30, opacity: 0, scale: 0.9, duration: 0.9, ease: 'back.out(1.8)' });
    const t = setTimeout(() => setCases((cs) => cs.map((c) => (c.fresh ? { ...c, fresh: false } : c))), 2600);
    return () => clearTimeout(t);
  }, [cases, setCases]);

  const advance = (e, c) => {
    e.stopPropagation();
    if (c.status === 'resolved') { notify(`“${c.title}” is already resolved`); return; }
    flipState.current = Flip.getState(board.current.querySelectorAll('.kcard, .count'));
    const ns = nextStatus[c.status];
    setCases((cs) => cs.map((x) => (x.id === c.id ? { ...x, status: ns, progress: ns === 'working' ? 12 : x.progress, minutes: ns === 'waiting' ? 1 : x.minutes, late: ns === 'resolved' ? false : x.late } : x)));
    notify(`Moved “${c.title}” to ${columns.find((k) => k.id === ns).label}`);
  };

  const open = cases.filter((c) => c.status !== 'resolved');
  const sla = open.length ? Math.round(((open.length - open.filter((c) => c.late).length) / open.length) * 100) : 100;

  return (
    <div ref={scope}>
      <h1>Cases overview</h1>
      <section className="panel reveal" aria-labelledby="pipe-h">
        <div className="panel-head">
          <h2 id="pipe-h">Case pipeline</h2>
          <Segmented label="Filter cases" options={filters} value={filter} onChange={setFilter} />
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn-dark" onClick={addCase}><Ic.Plus /> New case</button>
            <button className="icon-btn" aria-label="Share pipeline" onClick={() => notify('Pipeline link copied')}><Ic.Share /></button>
          </div>
        </div>
        <div className="kanban" ref={board}>
          {columns.map((col, ci) => {
            const list = cases.filter((c) => c.status === col.id);
            return (
              <div key={col.id}>
                <div className="col-head">{col.label}<span className="count" data-flip-id={'count-' + col.id}>{list.length}</span></div>
                {list.map((c, ri) => (
                  <div key={c.id}>
                    <div className="connector" />
                    <div
                      role="button" tabIndex={0}
                      className={`kcard ${c.fresh ? 'fresh' : ''} ${matches(filter, c) ? '' : 'dim'}`}
                      data-flip-id={c.id} data-row={ri} data-col={ci} data-match={String(matches(filter, c))}
                      onClick={() => go('journeys', c.id)}
                      onKeyDown={(e) => e.key === 'Enter' && go('journeys', c.id)}
                      aria-label={`${c.title}, ${meta(c)}. Open journey`}
                    >
                      <Avatar seed={c.seed} size={40} ring={c.late} />
                      <div className="body">
                        <div className="t">{c.title}</div>
                        <div className="m">{meta(c)}{c.late && <span className="late">LATE</span>}</div>
                      </div>
                      <button className="act" onClick={(e) => advance(e, c)} aria-label={c.status === 'resolved' ? 'Resolved' : `Move to ${nextStatus[c.status]}`} title="Move to next stage">
                        {c.status === 'resolved' ? <Ic.Checks /> : c.status === 'waiting' ? <Ic.Clock /> : <Ic.Dots />}
                      </button>
                    </div>
                  </div>
                ))}
                {!list.length && <div className="empty-col">Nothing here yet</div>}
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid-2">
        <Drivers />
        <section className="panel reveal" aria-labelledby="health-h">
          <h2 id="health-h">Case health</h2>
          <p className="sub">Rolling, across every open case</p>
          <div className="gauges">
            <Gauge frac={1.3 / 2} color="var(--emerald)" value={1.3} decimals={1} suffix=" h" label="First reply" sub="goal under 2 h" />
            <Gauge frac={4.6 / 5} color="var(--amber)" value={4.6} decimals={1} label="Satisfaction" sub="out of 5" delay={0.15} />
            <Gauge frac={sla / 100} color="var(--coral)" value={sla} suffix="%" label="Inside SLA" sub="open cases" delay={0.3} />
          </div>
        </section>
      </div>
    </div>
  );
}

function Drivers() {
  const [period, setPeriod] = useState(30);
  const segs = useRef([]);
  const prev = useRef(null);
  const R = 80, C = 2 * Math.PI * R, GAP = 7;
  useEffect(() => {
    const data = drivers[period];
    const from = prev.current || data.map(() => 0);
    const proxy = { t: 0 };
    const draw = (t) => {
      let acc = 0;
      data.forEach((d, i) => {
        const v = from[i] + (d.value - from[i]) * t;
        const len = Math.max(0, (v / 100) * C - GAP);
        const el = segs.current[i];
        if (el) { el.setAttribute('stroke-dasharray', `${len} ${C}`); el.setAttribute('stroke-dashoffset', String(-acc)); }
        acc += (v / 100) * C;
      });
    };
    prev.current = data.map((d) => d.value);
    if (reduced()) { draw(1); return; }
    const tw = gsap.to(proxy, { t: 1, duration: 1.4, ease: 'expo.inOut', delay: from.every((x) => !x) ? 0.35 : 0, onUpdate: () => draw(proxy.t) });
    return () => tw.kill();
  }, [period, C]);

  return (
    <section className="panel reveal" aria-labelledby="drv-h">
      <div className="panel-head" style={{ alignItems: 'flex-start' }}>
        <div><h2 id="drv-h">Top case drivers</h2><p className="sub">Last {period} days</p></div>
        <Segmented className="small" label="Period" options={[{ value: 30, label: '30 days' }, { value: 90, label: '90 days' }]} value={period} onChange={setPeriod} />
      </div>
      <div className="drivers">
        <div className="donut-wrap">
          <svg viewBox="0 0 200 200" width="190" height="190" style={{ transform: 'rotate(-90deg)' }} aria-hidden="true">
            {drivers[period].map((d, i) => (
              <circle key={d.label} ref={(el) => (segs.current[i] = el)} cx="100" cy="100" r={R} fill="none" stroke={d.color} strokeWidth="22" strokeDasharray={`0 ${C}`} />
            ))}
          </svg>
          <div className="donut-center"><b><CountUp value={driverTotals[period]} /></b><span>cases</span></div>
        </div>
        <div className="legend">
          {drivers[period].map((d, i) => (
            <div className="legend-row" key={d.label}>
              <span className="sw" style={{ background: d.color }} />
              <span>{d.label}</span>
              <Bar pct={d.value * 2} color={d.color} delay={0.3 + i * 0.08} />
              <span className="pct"><CountUp value={d.value} suffix="%" /></span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Gauge({ frac, color, value, decimals = 0, suffix = '', label, sub, delay = 0 }) {
  const arc = useRef(null);
  const R = 54, C = 2 * Math.PI * R, SPAN = 0.78; // open ring
  useEffect(() => {
    const target = C * SPAN * (1 - Math.min(1, frac));
    if (reduced()) { arc.current.style.strokeDashoffset = target; return; }
    const t = gsap.fromTo(arc.current, { strokeDashoffset: C * SPAN }, { strokeDashoffset: target, duration: 1.8, ease: 'expo.out', delay: 0.4 + delay });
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
