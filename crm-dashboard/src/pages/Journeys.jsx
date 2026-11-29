import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import Avatar from '../components/Avatar.jsx';
import * as Ic from '../components/Icons.jsx';
import { CountUp, Bar, useReveal, reduced, EASE } from '../components/motion.jsx';
import { people, stages, teams, articles } from '../data.js';

const byId = Object.fromEntries(people.map((p) => [p.id, p]));
let idx = 0;
const stageSteps = stages.map((s) => ({ ...s, steps: s.steps.map((label) => ({ label, i: idx++ })) }));
const TOTAL = idx;

export default function Journeys({ cases, journeys, setJourneys, routeId, go, notify }) {
  const current = cases.find((c) => c.id === routeId) || cases[0];
  const j = journeys[current.id] || { assigned: {}, done: {} };
  const scope = useReveal([]);
  const flowRef = useRef(null);
  const [menu, setMenu] = useState(false);
  const [over, setOver] = useState(null);
  const [pinned, setPinned] = useState({ a1: true });
  const [lines, setLines] = useState([]);

  const doneCount = Object.keys(j.done).filter((k) => j.done[k]).length;
  const inHand = Object.keys(j.assigned).filter((k) => j.assigned[k] && !j.done[k]).length;
  const unassigned = TOTAL - doneCount - inHand;
  const counts = {};
  Object.entries(j.assigned).forEach(([k, p]) => { if (p && !j.done[k]) counts[p] = (counts[p] || 0) + 1; });

  const update = (fn) => setJourneys((all) => ({ ...all, [current.id]: fn(all[current.id] || { assigned: {}, done: {} }) }));
  const assign = (step, pid) => {
    update((x) => ({ ...x, assigned: { ...x.assigned, [step]: pid } }));
    requestAnimationFrame(() => pop(`[data-step="${step}"] .av`));
  };
  const leastBusy = () => [...people].sort((a, b) => (counts[a.id] || 0) - (counts[b.id] || 0))[0].id;
  const cycle = (step) => {
    const cur = people.findIndex((p) => p.id === j.assigned[step]);
    assign(step, people[(cur + 1) % people.length].id);
  };
  const toggleDone = (step) => {
    const on = !j.done[step];
    update((x) => ({ ...x, done: { ...x.done, [step]: on } }));
    if (on) requestAnimationFrame(() => burst(step));
  };

  // Measure step positions and build the connector paths.
  useLayoutEffect(() => {
    const build = () => {
      const root = flowRef.current;
      if (!root) return;
      // offset-based so in-flight transforms don't skew the measurement
      const rel = (el) => {
        let x = 0, yy = 0, e = el;
        while (e && e !== root) { x += e.offsetLeft; yy += e.offsetTop; e = e.offsetParent; }
        return { l: x, r: x + el.offsetWidth, y: yy + el.offsetHeight / 2 };
      };
      const stageBoxes = [...root.querySelectorAll('.stage-box')].map(rel);
      const stepsOf = (si) => [...root.querySelectorAll(`.stage[data-stage="${si}"] .step`)];
      const out = [];
      const curve = (x1, y1, x2, y2) => `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}`;
      // intake -> diagnosis (fan out)
      stepsOf(1).forEach((el) => {
        const t = rel(el); const s = el.dataset.step;
        out.push({ d: curve(stageBoxes[0].r, stageBoxes[0].y, stageBoxes[1].l + 2, t.y), active: !!j.assigned[s] && !j.done[s], key: 'a' + s });
      });
      // diagnosis -> resolution (row to row)
      const d = stepsOf(1), r = stepsOf(2);
      d.forEach((el, k) => {
        if (!r[k]) return;
        const a = rel(el), b = rel(r[k]); const s = r[k].dataset.step;
        out.push({ d: `M${stageBoxes[1].r},${a.y} L${stageBoxes[2].l},${b.y}`, active: !!j.assigned[s] && !j.done[s], key: 'b' + s });
      });
      // resolution -> follow-up (fan in)
      const fRows = [...new Set(stepsOf(3).map((el) => Math.round(rel(el).y)))];
      fRows.forEach((y, k) => out.push({ d: curve(stageBoxes[2].r, stageBoxes[2].y, stageBoxes[3].l + 2, y), active: false, key: 'c' + k }));
      setLines(out);
    };
    build();
    const ro = new ResizeObserver(build);
    ro.observe(flowRef.current);
    return () => ro.disconnect();
  }, [j.assigned, j.done]);

  // Draw connectors in once, then march active ones.
  const drawn = useRef(false);
  useLayoutEffect(() => {
    if (!lines.length || reduced()) return;
    const root = flowRef.current;
    if (!drawn.current) {
      drawn.current = true;
      root.querySelectorAll('.flow-svg path').forEach((p, i) => {
        const L = p.getTotalLength();
        gsap.fromTo(p, { strokeDasharray: `${L} ${L}`, strokeDashoffset: L }, {
          strokeDashoffset: 0, duration: 1.1, ease: 'power2.inOut', delay: 0.5 + i * 0.04,
          onComplete: () => gsap.set(p, { strokeDasharray: '4 5', strokeDashoffset: 0 }),
        });
      });
    }
    const t = gsap.to(root.querySelectorAll('.flow-svg path.active'), { strokeDashoffset: -18, duration: 0.9, ease: 'none', repeat: -1, delay: drawn.current ? 0 : 1.8 });
    return () => t.kill();
  }, [lines]);

  // Steps cascade in by stage; crew bob in.
  useLayoutEffect(() => {
    if (reduced()) return;
    const ctx = gsap.context(() => {
      gsap.from('.stage', { opacity: 0, y: 30, duration: 1, ease: EASE, stagger: 0.12, delay: 0.25, clearProps: 'transform,opacity' });
      gsap.from('.step', { opacity: 0, x: -12, duration: 0.7, ease: EASE, stagger: 0.03, delay: 0.45, clearProps: 'transform,opacity' });
      gsap.from('.crew-p', { opacity: 0, y: 14, scale: 0.6, duration: 0.7, ease: 'back.out(2)', stagger: 0.04, delay: 0.2, clearProps: 'transform,opacity' });
      gsap.from('table.kb tbody tr', { opacity: 0, y: 10, duration: 0.7, ease: EASE, stagger: 0.06, delay: 0.5, clearProps: 'transform,opacity' });
    }, scope);
    return () => ctx.revert();
  }, [scope]);

  // Close menu on outside click.
  useEffect(() => {
    if (!menu) return;
    const off = (e) => !e.target.closest('.case-pick-wrap') && setMenu(false);
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [menu]);
  const menuRef = useRef(null);
  useLayoutEffect(() => {
    if (menu && menuRef.current && !reduced()) {
      gsap.from(menuRef.current, { opacity: 0, y: -8, scale: 0.97, transformOrigin: 'top left', duration: 0.45, ease: EASE });
      gsap.from(menuRef.current.children, { opacity: 0, x: -8, stagger: 0.025, duration: 0.4, ease: EASE });
    }
  }, [menu]);

  const owner = byId[current.owner];
  const team = teams.find((t) => t.id === current.team);
  const stepEl = (st, tall) => {
    const pid = j.assigned[st.i];
    const done = !!j.done[st.i];
    return (
      <div
        key={st.i} data-step={st.i}
        className={`step ${pid ? 'assigned' : ''} ${done ? 'done' : ''} ${over === st.i ? 'over' : ''} ${tall ? 'tall' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(st.i); }}
        onDragLeave={() => setOver((o) => (o === st.i ? null : o))}
        onDrop={(e) => { e.preventDefault(); setOver(null); const p = e.dataTransfer.getData('text/person'); if (p) { assign(st.i, p); notify(`${byId[p].name.split(' ')[0]} took “${st.label}”`); } }}
      >
        {pid ? (
          <button onClick={() => cycle(st.i)} aria-label={`Assigned to ${byId[pid].name}. Press to reassign`} title={byId[pid].name} style={{ lineHeight: 0 }}>
            <Avatar seed={byId[pid].seed} size={38} />
          </button>
        ) : (
          <button className="plus" aria-label={`Assign “${st.label}”`} onClick={() => assign(st.i, leastBusy())}><Ic.Plus size={16} /></button>
        )}
        <span className="label">{st.label}</span>
        {pid && (
          <button className={`done-btn ${done ? 'on' : ''}`} aria-pressed={done} aria-label={done ? `Mark “${st.label}” not done` : `Mark “${st.label}” done`} onClick={() => toggleDone(st.i)}>
            {done ? <Ic.Check /> : <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><g fill="currentColor"><circle cx="4" cy="5" r="1" /><circle cx="10" cy="5" r="1" /><circle cx="7" cy="10" r="1" /></g></svg>}
          </button>
        )}
      </div>
    );
  };

  return (
    <div ref={scope}>
      <h1>Customer journey</h1>
      <section className="panel reveal">
        <div className="panel-head" style={{ marginBottom: 0 }}>
          <div className="case-pick-wrap" style={{ position: 'relative' }}>
            <button className="case-pick" aria-haspopup="listbox" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              <span><b>{current.title}</b><span>{current.client}</span></span>
              <span style={{ display: 'grid', transition: 'transform .4s var(--ease)', transform: menu ? 'rotate(180deg)' : 'none' }}><Ic.ChevronDown /></span>
            </button>
            {menu && (
              <div className="menu" ref={menuRef} role="listbox">
                {cases.map((c) => (
                  <button key={c.id} role="option" aria-current={c.id === current.id} aria-selected={c.id === current.id} onClick={() => { setMenu(false); go('journeys', c.id); }}>
                    <Avatar seed={c.seed} size={30} /><span>{c.title}<br /><small style={{ color: 'var(--ink-3)' }}>{c.client}</small></span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="crew" aria-label="Crew — drag onto a step to assign">
            {people.map((p) => (
              <div key={p.id} className="crew-p" draggable title={`${p.name} · ${p.role}`}
                onDragStart={(e) => { e.dataTransfer.setData('text/person', p.id); e.dataTransfer.effectAllowed = 'copy'; }}>
                <Avatar seed={p.seed} size={44} title={p.name} />
                <span className={`badge ${counts[p.id] ? '' : 'add'}`}>{counts[p.id] || '+'}</span>
              </div>
            ))}
          </div>
          <div className="progress">
            <div className="lbl"><CountUp value={doneCount} duration={0.6} delay={0} /> of {TOTAL} done</div>
            <Bar pct={(doneCount / TOTAL) * 100} color="var(--emerald)" delay={0} />
          </div>
        </div>

        <div className="brief">
          <p>{current.summary}</p>
          <span className="chip">{{ new: 'New', working: 'Working', waiting: 'Waiting', resolved: 'Resolved' }[current.status]}</span>
          <span className="owner"><Avatar seed={owner.seed} size={22} />{owner.name}</span>
          <span>{team.name}</span>
          <span>${current.budget.toLocaleString()} budget</span>
          <button className="btn-ghost" onClick={() => notify('Case editor opens here')}><Ic.Pencil /> Edit case</button>
        </div>

        <div className="flow" ref={flowRef}>
          <svg className="flow-svg" aria-hidden="true">
            {lines.map((l) => (
              <path key={l.key} className={l.active ? 'active' : ''} d={l.d} fill="none" strokeDasharray="4 5"
                stroke={l.active ? 'var(--coral)' : 'var(--ink-4)'} strokeWidth="1.4" style={{ transition: 'stroke .4s' }} />
            ))}
          </svg>
          {stageSteps.map((s, si) => (
            <div className="stage" data-stage={si} key={s.id}>
              <div className={`stage-box ${si === 3 ? 'two' : ''}`}>{s.steps.map((st) => stepEl(st, si === 3))}</div>
              <div className="stage-lbl">{s.label}</div>
            </div>
          ))}
        </div>
        <p className="hint">Drag someone from the crew onto any step, or press a step’s avatar to reassign it. Press the round button to mark a step done.</p>
      </section>

      <div className="grid-2">
        <section className="panel reveal" aria-labelledby="kb-h">
          <h2 id="kb-h">Suggested knowledge</h2>
          <p className="sub" style={{ marginBottom: 18 }}>Ranked by how closely each article matches this case</p>
          <div className="kb-wrap">
            <table className="kb">
              <thead><tr><th><span className="skip">Pinned</span></th><th>Article</th><th style={{ width: 80 }}>Match</th><th>Status</th><th>Updated</th><th>Owner</th></tr></thead>
              <tbody>
                {articles.map((a, i) => (
                  <tr key={a.id}>
                    <td><button className={`star ${pinned[a.id] ? 'on' : ''}`} aria-pressed={!!pinned[a.id]} aria-label={`Pin ${a.title}`}
                      onClick={(e) => { setPinned((p) => ({ ...p, [a.id]: !p[a.id] })); if (!reduced()) gsap.fromTo(e.currentTarget, { scale: 0.6, rotate: -30 }, { scale: 1, rotate: 0, duration: 0.6, ease: 'back.out(3)' }); }}>
                      <Ic.Star filled={pinned[a.id]} /></button></td>
                    <td>{a.title}</td>
                    <td><Bar pct={a.match} color="var(--emerald)" delay={0.6 + i * 0.08} /></td>
                    <td><span className={`chip ${a.status.toLowerCase()}`}>{a.status}</span></td>
                    <td>{a.updated}</td>
                    <td><span className="owner"><Avatar seed={byId[a.owner].seed} size={22} />{byId[a.owner].name.split(' ')[0]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel reveal" aria-labelledby="bub-h">
          <h2 id="bub-h">Steps by state</h2>
          <p className="sub">Bubble area follows the count</p>
          <Bubbles items={[
            { k: 'Done', v: doneCount, cls: 'b-done' },
            { k: 'In hand', v: inHand, cls: 'b-hand' },
            { k: 'Unassigned', v: unassigned, cls: 'b-open' },
          ]} />
        </section>
      </div>
    </div>
  );
}

function Bubbles({ items }) {
  const refs = useRef([]);
  const first = useRef(true);
  const max = 160;
  useEffect(() => {
    items.forEach((it, i) => {
      const d = Math.max(56, Math.sqrt(it.v / TOTAL) * max * 1.25);
      const el = refs.current[i];
      if (reduced()) { gsap.set(el, { width: d, height: d }); return; }
      if (first.current) gsap.fromTo(el, { width: 0, height: 0, opacity: 0 }, { width: d, height: d, opacity: 1, duration: 1.3, ease: 'elastic.out(1, .55)', delay: 0.6 + i * 0.12 });
      else gsap.to(el, { width: d, height: d, duration: 0.9, ease: 'elastic.out(1, .5)' });
    });
    first.current = false;
  }, [items]);
  return (
    <div className="bubbles">
      {items.map((it, i) => (
        <div key={it.k} ref={(el) => (refs.current[i] = el)} className={`bubble ${it.cls}`}>
          <b><CountUp value={it.v} duration={0.8} delay={first.current ? 0.7 : 0} /></b><span>{it.k}</span>
        </div>
      ))}
    </div>
  );
}

function pop(sel) {
  if (reduced()) return;
  const el = document.querySelector(sel);
  if (el) gsap.fromTo(el, { scale: 0, rotate: -40 }, { scale: 1, rotate: 0, duration: 0.7, ease: 'back.out(2.4)' });
}

function burst(step) {
  if (reduced()) return;
  const btn = document.querySelector(`[data-step="${step}"] .done-btn`);
  if (!btn) return;
  gsap.fromTo(btn, { scale: 0.5 }, { scale: 1, duration: 0.6, ease: 'back.out(3)' });
  const r = btn.getBoundingClientRect();
  for (let k = 0; k < 8; k++) {
    const d = document.createElement('i');
    Object.assign(d.style, { position: 'fixed', left: r.left + r.width / 2 + 'px', top: r.top + r.height / 2 + 'px', width: '5px', height: '5px', borderRadius: '50%', background: k % 2 ? 'var(--emerald)' : 'var(--amber)', pointerEvents: 'none', zIndex: 70 });
    document.body.appendChild(d);
    const a = (k / 8) * Math.PI * 2;
    gsap.to(d, { x: Math.cos(a) * 26, y: Math.sin(a) * 26, opacity: 0, scale: 0.3, duration: 0.7, ease: 'power3.out', onComplete: () => d.remove() });
  }
}
