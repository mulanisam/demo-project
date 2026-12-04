import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import Segmented from '../components/Segmented.jsx';
import Avatar from '../components/Avatar.jsx';
import { CountUp, Bar, useReveal, reduced, EASE } from '../components/motion.jsx';
import { useStore } from '../store.jsx';

export default function Insights({ go }) {
  const s = useStore();
  const scope = useReveal([]);
  const [today, setToday] = useState(null);
  useEffect(() => { s.reports(14).then((r) => setToday(r.today)).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const open = s.cases.filter((c) => c.status !== 'resolved');
  const late = open.filter((c) => c.late).length;
  const sla = open.length ? Math.round(((open.length - late) / open.length) * 100) : 100;
  const pipeline = open.reduce((h, c) => h + Number(c.budget || 0), 0);

  const load = useMemo(() => {
    const m = Object.fromEntries(s.people.map((p) => [p.id, { n: 0, busiest: null, best: -1 }]));
    Object.entries(s.journeys).forEach(([cid, j]) => {
      const per = {};
      Object.entries(j.assigned).forEach(([k, p]) => { if (p && !j.done[k] && m[p]) { m[p].n++; per[p] = (per[p] || 0) + 1; } });
      Object.entries(per).forEach(([p, n]) => { if (n > m[p].best) { m[p].best = n; m[p].busiest = Number(cid); } });
    });
    return s.people.map((p) => ({ ...p, ...m[p.id] })).sort((a, b) => b.n - a.n);
  }, [s.journeys, s.people]);
  const maxLoad = Math.max(1, ...load.map((l) => l.n));

  return (
    <div ref={scope}>
      <h1>Support insights</h1>
      <div className="grid-4">
        <Kpi label="Open cases" value={open.length} note={`${late} past their reply time`} />
        <Kpi label="Opened today" value={today?.opened ?? 0} note={`${today?.resolved ?? 0} resolved today`} />
        <Kpi label="Inside SLA" value={sla} suffix="%" warn={sla < 90} note="of open cases inside SLA" />
        <Kpi label="Open case budget" value={pipeline / 1000} decimals={1} suffix="k" prefix="₹" note={`across ${open.length} open cases`} />
      </div>
      <FlowChart />
      <div className="grid-2">
        <section className="panel reveal" aria-labelledby="wl-h">
          <h2 id="wl-h">Workload</h2>
          <p className="sub" style={{ marginBottom: 12 }}>Open steps per person, across every case. Press a person to open their busiest case.</p>
          {load.map((p, i) => (
            <button key={p.id} className={`wl-row ${p.n ? '' : 'zero'}`} onClick={() => p.busiest && go('journeys', p.busiest)} aria-label={`${p.name}, ${p.n} open steps`}>
              <Avatar seed={p.seed} size={34} />
              <span><div className="n">{p.name}</div><div className="r">{p.title || p.role}</div></span>
              <Bar className="track thick" pct={(p.n / maxLoad) * 100} delay={0.4 + i * 0.05}
                color={p.n === maxLoad ? 'var(--coral)' : p.n / maxLoad > 0.4 ? 'var(--amber)' : 'var(--emerald)'} />
              <span className="v"><CountUp value={p.n} delay={0.4 + i * 0.05} /></span>
            </button>
          ))}
        </section>
        <Teams />
      </div>
    </div>
  );
}

function Kpi({ label, value, note, suffix = '', prefix = '', decimals = 0, warn }) {
  return (
    <section className="panel kpi reveal">
      <div className="lbl">{label}</div>
      <div className={`val ${warn ? 'warn' : ''}`}>{prefix}<CountUp value={value} suffix={suffix} decimals={decimals} /></div>
      <div className="note">{note}</div>
    </section>
  );
}

function FlowChart() {
  const s = useStore();
  const [range, setRange] = useState(14);
  const [data, setData] = useState(null);
  const [hover, setHover] = useState(null);
  const svg = useRef(null);
  const wrap = useRef(null);
  const [w, setW] = useState(900);
  const H = 250, P = { l: 32, r: 16, t: 12, b: 28 };
  const shown = useRef(null);
  const paths = useRef({});

  useEffect(() => { s.reports(range).then((r) => setData(r.series)).catch(() => {}); }, [range]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(300, e.contentRect.width)));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  const series = data || [];
  const opened = series.map((d) => d.opened), resolved = series.map((d) => d.resolved);
  const n = series.length;
  const max = Math.max(5, ...opened, ...resolved) * 1.15;
  const x = (i, len = n) => P.l + (i / Math.max(1, len - 1)) * (w - P.l - P.r);
  const y = (v) => P.t + (1 - v / max) * (H - P.t - P.b);
  const smooth = (pts) => pts.reduce((d, [px, py], i, a) => {
    if (!i) return `M${px},${py}`;
    const [qx, qy] = a[i - 1]; const mx = (qx + px) / 2;
    return d + ` C${mx},${qy} ${mx},${py} ${px},${py}`;
  }, '');
  const pathFor = (vals) => smooth(vals.map((v, i) => [x(i, vals.length), y(v)]));

  useEffect(() => {
    if (!n) return;
    const resample = (arr, len) => Array.from({ length: len }, (_, i) => {
      const f = (i / (len - 1)) * (arr.length - 1); const a = Math.floor(f); const b = Math.min(arr.length - 1, a + 1);
      return arr[a] + (arr[b] - arr[a]) * (f - a);
    });
    const render = (o, r) => {
      paths.current.o?.setAttribute('d', pathFor(o));
      paths.current.r?.setAttribute('d', pathFor(r));
      paths.current.a?.setAttribute('d', pathFor(r) + ` L${x(r.length - 1, r.length)},${y(0)} L${x(0, r.length)},${y(0)} Z`);
    };
    if (!shown.current || reduced()) {
      render(opened, resolved);
      if (!shown.current && !reduced()) {
        ['o', 'r'].forEach((k, i) => {
          const p = paths.current[k]; const L = p.getTotalLength();
          gsap.fromTo(p, { strokeDasharray: L, strokeDashoffset: L }, { strokeDashoffset: 0, duration: 1.8, ease: 'power2.inOut', delay: 0.3 + i * 0.15, clearProps: 'strokeDasharray,strokeDashoffset' });
        });
        gsap.fromTo(paths.current.a, { opacity: 0, scaleY: 0, transformOrigin: 'bottom' }, { opacity: 1, scaleY: 1, duration: 1.4, ease: EASE, delay: 0.7 });
      }
      shown.current = { opened, resolved };
      return;
    }
    const fromO = resample(shown.current.opened, n), fromR = resample(shown.current.resolved, n);
    const prox = { t: 0 };
    const tw = gsap.to(prox, { t: 1, duration: 1, ease: 'expo.inOut',
      onUpdate: () => render(fromO.map((v, i) => v + (opened[i] - v) * prox.t), fromR.map((v, i) => v + (resolved[i] - v) * prox.t)) });
    shown.current = { opened, resolved };
    return () => tw.kill();
  }, [data, w]); // eslint-disable-line react-hooks/exhaustive-deps

  const sum = (a) => a.reduce((t, v) => t + v, 0);
  const labelEvery = range === 14 ? 2 : 5;
  const dateOf = (i) => (i === n - 1 ? 'Today' : new Date(series[i].day + 'T00:00').toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }));
  const onMove = (e) => {
    const r = svg.current.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left - P.l) / (w - P.l - P.r)) * (n - 1));
    setHover(i >= 0 && i < n ? i : null);
  };
  const ticks = [0, Math.round(max / 2), Math.round(max)];

  return (
    <section className="panel reveal" style={{ marginTop: 20 }} aria-labelledby="flow-h">
      <div className="panel-head">
        <div><h2 id="flow-h">Opened vs resolved</h2><p className="sub">Last {range} days, today live</p></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
          <div className="legend-inline">
            <span><i style={{ background: 'var(--coral)' }} />Opened<b><CountUp value={sum(opened)} /></b></span>
            <span><i style={{ background: 'var(--emerald)' }} />Resolved<b><CountUp value={sum(resolved)} /></b></span>
          </div>
          <Segmented className="small" label="Range" options={[{ value: 14, label: '14 days' }, { value: 30, label: '30 days' }]} value={range} onChange={setRange} />
        </div>
      </div>
      <div ref={wrap} style={{ position: 'relative' }}>
        <svg ref={svg} className="chart" viewBox={`0 0 ${w} ${H}`} height={H} onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img"
          aria-label={`Opened ${sum(opened)} and resolved ${sum(resolved)} cases over ${range} days`}>
          <defs><linearGradient id="area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--emerald)" stopOpacity=".22" /><stop offset="1" stopColor="var(--emerald)" stopOpacity="0" /></linearGradient></defs>
          {ticks.map((v) => (<g key={v} className="tick"><line x1={P.l} x2={w - P.r} y1={y(v)} y2={y(v)} stroke="var(--line)" /><text x={P.l - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>))}
          {series.map((_, i) => (i % labelEvery === labelEvery - 1 || i === n - 1) && i !== n - 2 && (<text key={i} className="tick" x={x(i)} y={H - 6} textAnchor="middle">{dateOf(i)}</text>))}
          <path ref={(el) => (paths.current.a = el)} fill="url(#area)" />
          <path ref={(el) => (paths.current.r = el)} fill="none" stroke="var(--emerald)" strokeWidth="2.2" strokeLinecap="round" />
          <path ref={(el) => (paths.current.o = el)} fill="none" stroke="var(--coral)" strokeWidth="2.2" strokeLinecap="round" />
          {hover != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} stroke="var(--line-2)" strokeDasharray="3 4" />
              <circle cx={x(hover)} cy={y(opened[hover])} r="5" fill="var(--coral)" stroke="var(--card)" strokeWidth="2" />
              <circle cx={x(hover)} cy={y(resolved[hover])} r="5" fill="var(--emerald)" stroke="var(--card)" strokeWidth="2" />
            </g>
          )}
        </svg>
        <div className="tip" style={{ opacity: hover != null ? 1 : 0, left: hover != null ? x(hover) : 0, top: hover != null ? y(Math.max(opened[hover], resolved[hover])) : 0 }}>
          {hover != null && <>{dateOf(hover)} · {opened[hover]} opened · {resolved[hover]} resolved</>}
        </div>
      </div>
    </section>
  );
}

function Teams() {
  const s = useStore();
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (reduced()) return;
    const ctx = gsap.context(() => { gsap.from('.stack > div', { scaleX: 0, opacity: 0, duration: 1, ease: EASE, stagger: 0.08, delay: 0.5, clearProps: 'transform,opacity' }); }, ref);
    return () => ctx.revert();
  }, []);
  const order = ['new', 'working', 'waiting', 'resolved'];
  return (
    <section className="panel reveal" ref={ref} aria-labelledby="team-h">
      <h2 id="team-h">Cases by team</h2>
      <p className="sub" style={{ marginBottom: 16 }}>Open cases plus those resolved in the last 14 days</p>
      {s.teams.map((t) => {
        const tc = s.cases.filter((c) => c.team === t.id);
        return (
          <div className="team" key={t.id}>
            <div className="th"><b>{t.name}</b>{t.description} · {tc.length} cases</div>
            <div className="stack">
              {order.map((st) => { const n = tc.filter((c) => c.status === st).length; return n ? <div key={st} className={`st-${st}`} style={{ flex: n, transition: 'flex .8s var(--ease)' }} title={`${n} ${st}`}>{n}</div> : null; })}
              {!tc.length && <div className="st-new" style={{ flex: 1, color: 'var(--ink-3)', fontWeight: 400 }}>No cases</div>}
            </div>
          </div>
        );
      })}
      {!s.teams.length && <p className="sub">No teams yet — an admin can add them in Settings.</p>}
      <div className="key">
        <span><i className="st-new" />New</span><span><i className="st-working" />Working</span>
        <span><i className="st-waiting" />Waiting</span><span><i className="st-resolved" />Resolved</span>
      </div>
    </section>
  );
}
