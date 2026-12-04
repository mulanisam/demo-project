import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import Avatar from '../components/Avatar.jsx';
import * as Ic from '../components/Icons.jsx';
import { CountUp, Bar, useReveal, reduced, EASE } from '../components/motion.jsx';
import { Confirm, timeAgo, money } from '../components/ui.jsx';
import CaseForm, { STATUSES } from '../components/CaseForm.jsx';
import { useStore } from '../store.jsx';

const stages = [
  { id: 'intake', label: 'Intake', steps: ['Assign the case to an agent', 'Acknowledge the client'] },
  { id: 'diagnosis', label: 'Diagnosis', steps: ['Classify the issue', 'Set the severity', 'Measure the impact', 'Route to a resolver', 'Share a first estimate'] },
  { id: 'resolution', label: 'Resolution', steps: ['Map dependencies', 'Find the root cause', 'Estimate time to fix', 'Ship the fix', 'Confirm the fix with the client'] },
  { id: 'followup', label: 'Follow-up', steps: ['Close the request', 'Write the fix up', 'Update the client', 'Verify in production', 'Notify stakeholders', 'Send a satisfaction survey'] },
];
let idx = 0;
const stageSteps = stages.map((s) => ({ ...s, steps: s.steps.map((label) => ({ label, i: idx++ })) }));
const TOTAL = idx;

export default function Journeys({ routeId, go }) {
  const s = useStore();
  const current = s.cases.find((c) => c.id === routeId) || s.cases.find((c) => c.status !== 'resolved') || s.cases[0];
  if (!current) {
    return (<div><h1>Customer journey</h1><section className="panel empty-state"><p>No cases yet.</p>{s.can('agent') && <p>Press <b>New case</b> to open the first one.</p>}</section></div>);
  }
  return <Journey key={current.id} current={current} go={go} />;
}

function Journey({ current, go }) {
  const s = useStore();
  const { byId } = s;
  const j = s.journeys[current.id] || { assigned: {}, done: {} };
  const scope = useReveal([]);
  const flowRef = useRef(null);
  const [menu, setMenu] = useState(false);
  const [over, setOver] = useState(null);
  const [lines, setLines] = useState([]);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const canEdit = s.can('agent');

  const doneCount = Object.keys(j.done).filter((k) => j.done[k]).length;
  const inHand = Object.keys(j.assigned).filter((k) => j.assigned[k] && !j.done[k]).length;
  const unassigned = TOTAL - doneCount - inHand;
  const counts = {};
  Object.entries(j.assigned).forEach(([k, p]) => { if (p && !j.done[k]) counts[p] = (counts[p] || 0) + 1; });

  const assign = (step, pid) => {
    if (!canEdit) return;
    s.setStep(current.id, step, { assignee: pid });
    requestAnimationFrame(() => pop(`[data-step="${step}"] .av`));
  };
  const leastBusy = () => [...s.people].sort((a, b) => (counts[a.id] || 0) - (counts[b.id] || 0))[0]?.id;
  const cycle = (step) => {
    const cur = s.people.findIndex((p) => p.id === j.assigned[step]);
    assign(step, s.people[(cur + 1) % s.people.length].id);
  };
  const toggleDone = (step) => {
    if (!canEdit) return;
    const on = !j.done[step];
    s.setStep(current.id, step, { done: on });
    if (on) requestAnimationFrame(() => burst(step));
  };

  useLayoutEffect(() => {
    const build = () => {
      const root = flowRef.current;
      if (!root) return;
      const rel = (el) => {
        let x = 0, yy = 0, e = el;
        while (e && e !== root) { x += e.offsetLeft; yy += e.offsetTop; e = e.offsetParent; }
        return { l: x, r: x + el.offsetWidth, y: yy + el.offsetHeight / 2 };
      };
      const stageBoxes = [...root.querySelectorAll('.stage-box')].map(rel);
      const stepsOf = (si) => [...root.querySelectorAll(`.stage[data-stage="${si}"] .step`)];
      const out = [];
      const curve = (x1, y1, x2, y2) => `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}`;
      stepsOf(1).forEach((el) => {
        const t = rel(el); const st = el.dataset.step;
        out.push({ d: curve(stageBoxes[0].r, stageBoxes[0].y, stageBoxes[1].l + 2, t.y), active: !!j.assigned[st] && !j.done[st], key: 'a' + st });
      });
      const d = stepsOf(1), r = stepsOf(2);
      d.forEach((el, k) => {
        if (!r[k]) return;
        const a = rel(el), b = rel(r[k]); const st = r[k].dataset.step;
        out.push({ d: `M${stageBoxes[1].r},${a.y} L${stageBoxes[2].l},${b.y}`, active: !!j.assigned[st] && !j.done[st], key: 'b' + st });
      });
      const fRows = [...new Set(stepsOf(3).map((el) => Math.round(rel(el).y)))];
      fRows.forEach((y, k) => out.push({ d: curve(stageBoxes[2].r, stageBoxes[2].y, stageBoxes[3].l + 2, y), active: false, key: 'c' + k }));
      setLines(out);
    };
    build();
    const ro = new ResizeObserver(build);
    ro.observe(flowRef.current);
    return () => ro.disconnect();
  }, [j.assigned, j.done]);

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
    const t = gsap.to(root.querySelectorAll('.flow-svg path.active'), { strokeDashoffset: -18, duration: 0.9, ease: 'none', repeat: -1, delay: 1.8 });
    return () => t.kill();
  }, [lines]);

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
      gsap.from(menuRef.current.children, { opacity: 0, x: -8, stagger: 0.02, duration: 0.4, ease: EASE });
    }
  }, [menu]);

  const owner = byId[current.owner];
  const team = s.teams.find((t) => t.id === current.team);
  const crew = s.people;
  const articles = [...s.articles].filter((a) => a.status !== 'draft' || a.category === current.category)
    .sort((a, b) => (b.pinned - a.pinned) || ((b.category === current.category) - (a.category === current.category))).slice(0, 5);

  const stepEl = (st, tall) => {
    const pid = j.assigned[st.i];
    const done = !!j.done[st.i];
    const who = pid && byId[pid];
    return (
      <div key={st.i} data-step={st.i}
        className={`step ${pid ? 'assigned' : ''} ${done ? 'done' : ''} ${over === st.i ? 'over' : ''} ${tall ? 'tall' : ''}`}
        onDragOver={(e) => { if (canEdit) { e.preventDefault(); setOver(st.i); } }}
        onDragLeave={() => setOver((o) => (o === st.i ? null : o))}
        onDrop={(e) => { e.preventDefault(); setOver(null); const p = Number(e.dataTransfer.getData('text/person')); if (p) assign(st.i, p); }}>
        {who ? (
          <button onClick={() => cycle(st.i)} disabled={!canEdit} aria-label={`Assigned to ${who.name}. Press to reassign`} title={who.name} style={{ lineHeight: 0 }}>
            <Avatar seed={who.seed} size={38} />
          </button>
        ) : canEdit ? (
          <button className="plus" aria-label={`Assign “${st.label}”`} onClick={() => assign(st.i, leastBusy())}><Ic.Plus size={16} /></button>
        ) : <span className="plus" aria-hidden="true" />}
        <span className="label">{st.label}</span>
        {pid && (
          <button className={`done-btn ${done ? 'on' : ''}`} disabled={!canEdit} aria-pressed={done} aria-label={done ? `Mark “${st.label}” not done` : `Mark “${st.label}” done`} onClick={() => toggleDone(st.i)}>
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
                {s.cases.map((c) => (
                  <button key={c.id} role="option" aria-current={c.id === current.id} aria-selected={c.id === current.id} onClick={() => { setMenu(false); go('journeys', c.id); }}>
                    <Avatar seed={c.seed} size={30} /><span>{c.title}<br /><small style={{ color: 'var(--ink-3)' }}>{c.client} · {c.status}</small></span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="crew" aria-label="Crew — drag onto a step to assign">
            {crew.slice(0, 12).map((p) => (
              <div key={p.id} className="crew-p" draggable={canEdit} title={`${p.name} · ${p.title || p.role}`}
                onDragStart={(e) => { e.dataTransfer.setData('text/person', String(p.id)); e.dataTransfer.effectAllowed = 'copy'; }}>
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
          <p>{current.summary || <i style={{ color: 'var(--ink-4)' }}>No description yet.</i>}</p>
          {canEdit ? (
            <select className="chip-select" aria-label="Status" value={current.status} onChange={(e) => s.setStatus(current.id, e.target.value)}>
              {STATUSES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : <span className="chip">{current.status}</span>}
          <span className={`chip pr-${current.priority}`}>{current.priority}</span>
          {current.late && <span className="chip late-chip">Late</span>}
          {owner && <span className="owner"><Avatar seed={owner.seed} size={22} />{owner.name}</span>}
          {team && <span>{team.name}</span>}
          {current.contact && <span>Contact: {current.contact}</span>}
          <span>{money(current.budget)} budget</span>
          {current.status === 'resolved' && <Csat c={current} />}
          {canEdit && <button className="btn-ghost" onClick={() => setEditing(true)}><Ic.Pencil /> Edit case</button>}
          {s.can('manager') && <button className="btn-ghost danger" onClick={() => setDeleting(true)}>Delete</button>}
        </div>

        <div className="flow" ref={flowRef}>
          <svg className="flow-svg" aria-hidden="true">
            {lines.map((l) => (
              <path key={l.key} className={l.active ? 'active' : ''} d={l.d} fill="none" strokeDasharray="4 5"
                stroke={l.active ? 'var(--coral)' : 'var(--ink-4)'} strokeWidth="1.4" style={{ transition: 'stroke .4s' }} />
            ))}
          </svg>
          {stageSteps.map((st, si) => (
            <div className="stage" data-stage={si} key={st.id}>
              <div className={`stage-box ${si === 3 ? 'two' : ''}`}>{st.steps.map((x) => stepEl(x, si === 3))}</div>
              <div className="stage-lbl">{st.label}</div>
            </div>
          ))}
        </div>
        <p className="hint">{canEdit ? 'Drag someone from the crew onto any step, or press a step’s avatar to reassign it. Press the round button to mark a step done.' : 'You can view this journey. Ask an admin for an agent role to make changes.'}</p>
      </section>

      <div className="grid-2">
        <Conversation caseId={current.id} canEdit={canEdit} />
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

      <section className="panel reveal" style={{ marginTop: 20 }} aria-labelledby="kb-h">
        <div className="panel-head"><div><h2 id="kb-h">Suggested knowledge</h2><p className="sub">Pinned first, then articles in this case’s category</p></div>
          <button className="btn-ghost" onClick={() => go('knowledge')}>All articles</button></div>
        <div className="kb-wrap">
          <table className="kb">
            <thead><tr><th><span className="skip">Pinned</span></th><th>Article</th><th style={{ width: 90 }}>Match</th><th>Status</th><th>Updated</th><th>Owner</th></tr></thead>
            <tbody>
              {articles.map((a, i) => {
                const o = byId[a.owner_id];
                const match = a.category === current.category ? 90 - i * 6 : 35 - i * 4;
                return (
                  <tr key={a.id}>
                    <td><button className={`star ${a.pinned ? 'on' : ''}`} aria-pressed={a.pinned} aria-label={`Pin ${a.title}`} disabled={!canEdit}
                      onClick={(e) => { s.save('articles', { ...a, pinned: !a.pinned }); if (!reduced()) gsap.fromTo(e.currentTarget, { scale: 0.6, rotate: -30 }, { scale: 1, rotate: 0, duration: 0.6, ease: 'back.out(3)' }); }}>
                      <Ic.Star filled={a.pinned} /></button></td>
                    <td>{a.title}</td>
                    <td><Bar pct={Math.max(8, match)} color="var(--emerald)" delay={0.6 + i * 0.08} /></td>
                    <td><span className={`chip ${a.status}`}>{a.status}</span></td>
                    <td>{new Date(a.updated_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</td>
                    <td>{o && <span className="owner"><Avatar seed={o.seed} size={22} />{o.name.split(' ')[0]}</span>}</td>
                  </tr>
                );
              })}
              {!articles.length && <tr><td colSpan="6" className="empty-cell">No articles yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {editing && <CaseForm initial={current} onClose={() => setEditing(false)} />}
      {deleting && <Confirm title="Delete case?" body={`“${current.title}” and its comments and steps will be deleted. This cannot be undone.`}
        onYes={async () => { await s.deleteCase(current.id); go('cases'); }} onClose={() => setDeleting(false)} />}
    </div>
  );
}

function Csat({ c }) {
  const s = useStore();
  return (
    <span className="csat" aria-label="Client satisfaction">
      CSAT
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} className={`star ${c.csat >= n ? 'on' : ''}`} disabled={!s.can('agent')} aria-label={`${n} of 5`} onClick={() => s.updateCase(c.id, { csat: n })}><Ic.Star filled={c.csat >= n} /></button>
      ))}
    </span>
  );
}

function Conversation({ caseId, canEdit }) {
  const s = useStore();
  const [data, setData] = useState(null);
  const [body, setBody] = useState('');
  const [tab, setTab] = useState('notes');
  const list = useRef(null);
  const load = () => s.comments(caseId).then(setData).catch(() => {});
  useEffect(() => { load(); }, [caseId]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async (e) => {
    e.preventDefault();
    if (!body.trim()) return;
    const { comment } = await s.addComment(caseId, body);
    setBody('');
    setData((d) => ({ ...d, comments: [...d.comments, comment] }));
    requestAnimationFrame(() => {
      const last = list.current?.lastElementChild;
      if (last && !reduced()) gsap.from(last, { y: 16, opacity: 0, duration: 0.6, ease: 'back.out(1.6)' });
      list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
    });
    load();
  };
  return (
    <section className="panel reveal convo" aria-labelledby="cv-h">
      <div className="panel-head">
        <h2 id="cv-h">{tab === 'notes' ? 'Notes & replies' : 'History'}</h2>
        <div className="seg small plain">
          <button aria-pressed={tab === 'notes'} onClick={() => setTab('notes')}>Notes</button>
          <button aria-pressed={tab === 'history'} onClick={() => setTab('history')}>History</button>
        </div>
      </div>
      {!data ? <p className="sub">Loading…</p> : tab === 'notes' ? (
        <>
          <div className="comments" ref={list}>
            {data.comments.map((c) => (
              <div className="comment" key={c.id}>
                <Avatar seed={c.user_seed ?? 0} size={30} />
                <div><b>{c.user_name || 'Someone'}</b> <small>{timeAgo(c.created_at)}</small><p>{c.body}</p></div>
                {(c.user_id === s.me.id || s.can('manager')) && <button className="x" aria-label="Delete note" onClick={async () => { await s.deleteComment(c.id); load(); }}>×</button>}
              </div>
            ))}
            {!data.comments.length && <p className="sub">No notes yet. The first one counts as the first reply.</p>}
          </div>
          {canEdit && (
            <form className="comment-form" onSubmit={send}>
              <textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Add a note or log a reply…"
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(e); }} />
              <button className="btn-dark" disabled={!body.trim()}>Add</button>
            </form>
          )}
        </>
      ) : (
        <ul className="history">
          {data.activity.map((a) => <li key={a.id}><b>{a.user_name || 'System'}</b> {a.action.replace('_', ' ')} {a.detail && <i>{a.detail}</i>} <small>{timeAgo(a.created_at)}</small></li>)}
          {!data.activity.length && <li className="sub">Nothing yet.</li>}
        </ul>
      )}
    </section>
  );
}

function Bubbles({ items }) {
  const refs = useRef([]);
  const first = useRef(true);
  const max = 160;
  const key = items.map((i) => i.v).join(',');
  useEffect(() => {
    items.forEach((it, i) => {
      const d = Math.max(56, Math.sqrt(it.v / TOTAL) * max * 1.25);
      const el = refs.current[i];
      if (reduced()) { gsap.set(el, { width: d, height: d }); return; }
      if (first.current) gsap.fromTo(el, { width: 0, height: 0, opacity: 0 }, { width: d, height: d, opacity: 1, duration: 1.3, ease: 'elastic.out(1, .55)', delay: 0.6 + i * 0.12 });
      else gsap.to(el, { width: d, height: d, duration: 0.9, ease: 'elastic.out(1, .5)' });
    });
    first.current = false;
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="bubbles">
      {items.map((it, i) => (
        <div key={it.k} ref={(el) => (refs.current[i] = el)} className={`bubble ${it.cls}`}>
          <b><CountUp value={it.v} duration={0.8} delay={0} /></b><span>{it.k}</span>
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
