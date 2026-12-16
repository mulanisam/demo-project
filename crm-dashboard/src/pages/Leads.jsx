import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import Avatar from '../components/Avatar.jsx';
import Segmented from '../components/Segmented.jsx';
import * as Ic from '../components/Icons.jsx';
import { useReveal, reduced, EASE, CountUp } from '../components/motion.jsx';
import { FormModal, Field, Input, Text, Select, Confirm, Menu, money, timeAgo } from '../components/ui.jsx';
import { useStore, api } from '../store.jsx';
import { STAGES, stageLabel, CHANNELS, ChannelTag, SOURCE_OPTIONS, phoneText, leadSeed, shortMoney } from './leadsCommon.jsx';

const NEXT = { NEW: 'CONTACTED', CONTACTED: 'QUALIFIED', QUALIFIED: 'QUOTE', QUOTE: 'WON' };

export default function Leads({ go, notify }) {
  const s = useStore();
  const scope = useReveal([]);
  const board = useRef(null);
  const [data, setData] = useState(null);
  const [who, setWho] = useState('all');
  const [source, setSource] = useState('');
  const [q, setQ] = useState('');
  const [form, setForm] = useState(null);
  const [lost, setLost] = useState(null);
  const [del, setDel] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const canEdit = s.can('agent');

  const load = useCallback(async () => {
    try { setData(await api('GET', `/api/leads?${new URLSearchParams({ ...(who === 'mine' ? { owner: 'me' } : {}), ...(source ? { source } : {}) })}`)); }
    catch (e) { notify(e.message, 'error'); }
  }, [who, source, notify]);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  const first = useRef(true);
  useLayoutEffect(() => {
    if (!data || !first.current || reduced() || !board.current) return;
    first.current = false;
    gsap.from(board.current.querySelectorAll('.lcard'), { opacity: 0, y: 18, duration: 0.7, ease: EASE, stagger: 0.025, delay: 0.15, clearProps: 'transform,opacity' });
  }, [data]);

  const t = q.trim().toLowerCase();
  const leads = useMemo(() => (data?.leads || []).filter((l) => !t || [l.name, l.company, l.email, l.phone].join(' ').toLowerCase().includes(t)), [data, t]);

  const put = (lead) => setData((d) => ({ ...d, leads: d.leads.some((x) => x.id === lead.id) ? d.leads.map((x) => (x.id === lead.id ? lead : x)) : [lead, ...d.leads] }));
  const move = async (l, stage, lost_reason) => {
    if (!stage || stage === l.stage) return;
    if (stage === 'LOST' && lost_reason === undefined) return setLost(l);
    const old = l;
    put({ ...l, stage }); // the card moves at once; the server confirms
    try {
      const r = await api('PATCH', `/api/leads/${l.id}/stage`, { stage, lost_reason });
      put(r.lead); load();
      if (stage === 'WON') notify(`${l.name} won 🎉`);
    } catch (e) { put(old); notify(e.message, 'error'); }
  };
  const convert = async (l) => {
    try { const r = await api('POST', `/api/leads/${l.id}/convert`); put(r.lead); notify(`${r.company.name} is now a client`); s.reload(); }
    catch (e) { notify(e.message, 'error'); }
  };
  const save = async (v) => {
    const body = { ...v, value: v.value === '' ? null : v.value };
    const r = v.id ? await api('PUT', `/api/leads/${v.id}`, body) : await api('POST', '/api/leads', body);
    put(r.lead); notify(v.id ? 'Lead saved' : 'Lead added'); load();
  };

  const tot = data?.totals;
  const people = s.people.filter((u) => u.role !== 'viewer');
  const srcMax = Math.max(1, ...(data?.bySource || []).map((x) => x.n));

  return (
    <div ref={scope}>
      <h1>Leads</h1>
      <div className="grid-4">
        <Kpi label="Open leads" value={tot?.open ?? 0} note={`${tot?.due ?? 0} follow-up${tot?.due === 1 ? '' : 's'} due now`} warn={tot?.due > 0} />
        <Kpi label="Open pipeline" value={(tot?.open_value ?? 0) / ((tot?.open_value ?? 0) >= 1e5 ? 1e5 : 1e3)} decimals={1} prefix="₹" suffix={(tot?.open_value ?? 0) >= 1e5 ? 'L' : 'k'} note={`${money(tot?.open_value)} not yet won or lost`} />
        <Kpi label="Won this month" value={tot?.won_month ?? 0} note={`${money(tot?.won_value)} closed`} />
        <section className="panel kpi reveal src-kpi">
          <div className="lbl">Where leads came from</div>
          <div className="src-bars">
            {(data?.bySource || []).slice(0, 4).map((x) => (
              <div key={x.source} className="src-bar" title={`${CHANNELS[x.source]?.label || x.source}: ${x.n} leads, ${x.won} won`}>
                <span>{CHANNELS[x.source]?.short || x.source}</span>
                <i style={{ width: `${(x.n / srcMax) * 100}%`, background: CHANNELS[x.source]?.color }} />
                <b>{x.n}</b>
              </div>
            ))}
            {data && !data.bySource.length && <div className="note">No new leads in 30 days</div>}
          </div>
          <div className="note">last 30 days</div>
        </section>
      </div>

      <section className="panel reveal" aria-labelledby="lp-h" style={{ marginTop: 20 }}>
        <div className="panel-head">
          <h2 id="lp-h">Lead pipeline</h2>
          <Segmented label="Whose leads" options={[{ value: 'all', label: 'Everyone' }, { value: 'mine', label: 'Mine' }]} value={who} onChange={setWho} />
          <div className="lead-tools">
            <input className="search-sm" placeholder="Search leads…" aria-label="Search leads" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="chip-select" aria-label="Source" value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">All sources</option>
              {SOURCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            {canEdit && <button className="btn-dark" onClick={() => setForm({ stage: 'NEW', source: 'MANUAL', owner: s.me.id })}><Ic.Plus /> New lead</button>}
          </div>
        </div>
        {!data ? <div className="boot small"><span className="spinner" aria-label="Loading leads" /></div> : (
          <div className="kanban leads-board" ref={board}>
            {STAGES.map((col) => {
              const list = leads.filter((l) => l.stage === col.id);
              const sum = list.reduce((a, l) => a + (l.value || 0), 0);
              return (
                <div key={col.id} className={`kcol ${dragOver === col.id ? 'drop' : ''} lst-${col.id.toLowerCase()}`}
                  onDragOver={(e) => { if (canEdit) { e.preventDefault(); setDragOver(col.id); } }}
                  onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(null); }}
                  onDrop={(e) => { e.preventDefault(); setDragOver(null); const l = leads.find((x) => x.id === Number(e.dataTransfer.getData('text/lead'))); if (l) move(l, col.id); }}>
                  <div className="col-head">{col.label}<span className="count">{list.length}</span></div>
                  <div className="col-sum">{sum ? shortMoney(sum) : ' '}</div>
                  {list.map((l) => (
                    <div key={l.id} role="button" tabIndex={0} draggable={canEdit}
                      onDragStart={(e) => { e.dataTransfer.setData('text/lead', String(l.id)); e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => setDragOver(null)}
                      className={`kcard lcard ${l.due ? 'due' : ''}`}
                      onClick={() => go('inbox', l.id)} onKeyDown={(e) => e.key === 'Enter' && go('inbox', l.id)}
                      aria-label={`${l.name}, ${stageLabel(l.stage)}${l.value ? ', ' + money(l.value) : ''}. Open conversation`}>
                      <Avatar seed={leadSeed(l)} size={38} ring={l.due} />
                      <div className="body">
                        <div className="t"><span className="nm">{l.name}</span>{l.unread > 0 && <span className="unread-dot" aria-label={`${l.unread} unread`}>{l.unread}</span>}</div>
                        <div className="m"><ChannelTag ch={l.source} small />{l.value ? <b className="val">{shortMoney(l.value)}</b> : null}<span className="co">{l.company}</span></div>
                        <div className="m sm">{l.due ? <span className="late">FOLLOW UP</span> : l.next_at && !['WON', 'LOST'].includes(l.stage) ? `Next: ${new Date(l.next_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : l.last_message_at ? timeAgo(l.last_message_at) : timeAgo(l.created_at)}
                          {l.owner && s.byId[l.owner] ? ` · ${s.byId[l.owner].name.split(' ')[0]}` : ''}</div>
                      </div>
                      <Menu label={`Actions for ${l.name}`} trigger={(p) => <button className="act" {...p} title="Actions"><Ic.Dots /></button>} items={[
                        { label: 'Open conversation', onClick: () => go('inbox', l.id) },
                        canEdit && NEXT[l.stage] && { label: `Move to ${stageLabel(NEXT[l.stage])}`, onClick: () => move(l, NEXT[l.stage]) },
                        canEdit && !['WON', 'LOST'].includes(l.stage) && { label: 'Mark lost…', onClick: () => move(l, 'LOST') },
                        canEdit && ['WON', 'LOST'].includes(l.stage) && { label: 'Reopen', onClick: () => move(l, 'QUALIFIED') },
                        canEdit && !l.company_id && { label: 'Make a client', onClick: () => convert(l) },
                        l.company_id && { label: 'Open client', onClick: () => go('clients', l.company_id) },
                        canEdit && { label: 'Edit', onClick: () => setForm({ ...l }) },
                        s.can('manager') && { label: 'Delete', danger: true, onClick: () => setDel(l) },
                      ]} />
                    </div>
                  ))}
                  {!list.length && <div className="empty-col">{canEdit ? 'Drop a lead here' : 'Nothing here'}</div>}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {form && <LeadForm initial={form} people={people} onSubmit={save} onClose={() => setForm(null)} />}
      {lost && (
        <FormModal title={`Why was ${lost.name} lost?`} initial={{ reason: '' }} submitLabel="Mark lost" onClose={() => setLost(null)}
          onSubmit={async (v) => { await move(lost, 'LOST', v.reason); }}
          fields={(v, set) => (
            <Field label="Reason" full hint="Helps you see why deals slip away">
              <Select v={v} k="reason" set={set} empty="Pick a reason" options={['Price', 'Chose a competitor', 'No reply', 'Not a fit', 'Timing', 'Other'].map((x) => ({ value: x, label: x }))} />
            </Field>
          )} />
      )}
      {del && <Confirm title={`Delete ${del.name}?`} body="Their conversation is deleted too. This cannot be undone." onClose={() => setDel(null)}
        onYes={async () => { try { await api('DELETE', `/api/leads/${del.id}`); setData((d) => ({ ...d, leads: d.leads.filter((x) => x.id !== del.id) })); notify('Lead deleted'); } catch (e) { notify(e.message, 'error'); } }} />}
    </div>
  );
}

export function LeadForm({ initial, people, onSubmit, onClose }) {
  const init = { ...initial, phone: initial.phone ? phoneText(initial.phone) : '', next_at: initial.next_at ? toLocal(initial.next_at) : '', value: initial.value ?? '' };
  return (
    <FormModal wide title={initial.id ? `Edit ${initial.name}` : 'New lead'} initial={init} submitLabel={initial.id ? 'Save' : 'Add lead'} onClose={onClose}
      onSubmit={(v) => onSubmit({ ...v, next_at: v.next_at ? new Date(v.next_at).toISOString() : null })}
      fields={(v, set) => (
        <>
          <Field label="Name"><Input v={v} k="name" set={set} required maxLength={120} placeholder="Who is it?" /></Field>
          <Field label="Mobile" hint="10 digits for India, or with country code"><Input v={v} k="phone" set={set} inputMode="tel" placeholder="98765 43210" /></Field>
          <Field label="Email"><Input v={v} k="email" set={set} type="email" /></Field>
          <Field label="Company"><Input v={v} k="company" set={set} maxLength={120} /></Field>
          <Field label="Source"><Select v={v} k="source" set={set} options={SOURCE_OPTIONS} /></Field>
          <Field label="Source detail" hint="Campaign, ad or who referred them"><Input v={v} k="source_detail" set={set} maxLength={160} /></Field>
          <Field label="Stage"><Select v={v} k="stage" set={set} options={STAGES.map((x) => ({ value: x.id, label: x.label }))} /></Field>
          <Field label="Deal value (₹)"><Input v={v} k="value" set={set} inputMode="numeric" placeholder="50,000" /></Field>
          <Field label="Owner"><Select v={v} k="owner" set={set} empty="Nobody yet" options={people.map((u) => ({ value: u.id, label: u.name }))} /></Field>
          <Field label="Next follow-up"><Input v={v} k="next_at" set={set} type="datetime-local" /></Field>
          <Field label="Follow-up note" full><Input v={v} k="next_note" set={set} maxLength={200} placeholder="e.g. Send revised quote" /></Field>
          <Field label="Notes" full><Text v={v} k="notes" set={set} rows={3} /></Field>
        </>
      )} />
  );
}

const toLocal = (d) => { const x = new Date(d); return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

function Kpi({ label, value, note, suffix = '', prefix = '', decimals = 0, warn }) {
  return (
    <section className="panel kpi reveal">
      <div className="lbl">{label}</div>
      <div className={`val ${warn ? 'warn' : ''}`}>{prefix}<CountUp value={value} suffix={suffix} decimals={decimals} /></div>
      <div className="note">{note}</div>
    </section>
  );
}
