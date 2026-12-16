import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import Avatar from '../components/Avatar.jsx';
import Segmented from '../components/Segmented.jsx';
import * as Ic from '../components/Icons.jsx';
import { useReveal, reduced, EASE } from '../components/motion.jsx';
import { money, timeAgo } from '../components/ui.jsx';
import { useStore, api } from '../store.jsx';
import { STAGES, CHANNELS, ChannelTag, channelLabel, phoneText, leadSeed } from './leadsCommon.jsx';
import { LeadForm } from './Leads.jsx';

const FILTERS = [{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread' }, { value: 'mine', label: 'Mine' }];
const CH_FILTERS = ['', 'WHATSAPP', 'CALL', 'SMS', 'EMAIL', 'INSTAGRAM', 'FACEBOOK'];

export default function Inbox({ routeId, go, notify }) {
  const s = useStore();
  const scope = useReveal([]);
  const [filter, setFilter] = useState('all');
  const [channel, setChannel] = useState('');
  const [q, setQ] = useState('');
  const [box, setBox] = useState(null);
  const id = typeof routeId === 'number' ? routeId : null;

  const load = useCallback(async () => {
    const p = new URLSearchParams({ filter, ...(channel ? { channel } : {}), ...(q.trim() ? { q: q.trim() } : {}) });
    try { setBox(await api('GET', `/api/inbox?${p}`)); } catch (e) { notify(e.message, 'error'); }
  }, [filter, channel, q, notify]);
  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  useEffect(() => { const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);

  const listRef = useRef(null);
  const animated = useRef(false);
  useLayoutEffect(() => {
    if (!box || animated.current || reduced() || !listRef.current) return;
    animated.current = true;
    gsap.from(listRef.current.querySelectorAll('.thread-row'), { opacity: 0, x: -14, duration: 0.6, ease: EASE, stagger: 0.03, delay: 0.15, clearProps: 'transform,opacity' });
  }, [box]);

  const counts = box?.counts;
  const wa = box?.whatsapp;

  return (
    <div ref={scope}>
      <h1>Inbox</h1>
      {wa && wa !== 'CONNECTED' && (
        <div className="plan-banner reveal inbox-note">
          <span>{wa === 'ERROR' ? 'WhatsApp is connected but not working: check the details in Settings › Channels.' : 'Connect your WhatsApp Business number so customer messages land here and become leads.'}</span>
          {s.can('admin') ? <button className="btn-dark sm" onClick={() => go('settings', 'channels')}>Set up WhatsApp</button> : <small>Ask your admin to connect it.</small>}
        </div>
      )}
      <div className={`inbox ${id ? 'has-thread' : ''}`}>
        <section className="panel reveal thread-list" aria-labelledby="ib-h">
          <div className="panel-head">
            <h2 id="ib-h">{counts ? `${counts.unread} unread` : 'Conversations'}</h2>
            <Segmented className="small" label="Show" options={FILTERS} value={filter} onChange={setFilter} />
          </div>
          <input className="search" placeholder="Search name, number or message…" aria-label="Search conversations" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="ch-filter" role="group" aria-label="Channel">
            {CH_FILTERS.map((c) => {
              const n = c ? box?.byChannel?.find((x) => x.channel === c)?.n : null;
              return (
                <button key={c || 'all'} aria-pressed={channel === c} onClick={() => setChannel(c)}>
                  {c ? <><i style={{ background: CHANNELS[c].color }} />{CHANNELS[c].short}</> : 'All'}{n ? <small>{n}</small> : null}
                </button>
              );
            })}
          </div>
          <div className="rows threads" ref={listRef}>
            {!box && <div className="boot small"><span className="spinner" aria-label="Loading" /></div>}
            {box?.threads.map((t) => (
              <button key={t.id} className={`thread-row ${id === t.id ? 'on' : ''} ${t.unread ? 'unread' : ''}`} onClick={() => go('inbox', t.id)}>
                <Avatar seed={leadSeed(t)} size={40} ring={t.due} />
                <span className="tr-body">
                  <span className="tr-top"><b>{t.name}</b><time>{timeAgo(t.last_message_at)}</time></span>
                  <span className="tr-msg"><ChannelTag ch={t.last_channel} small />{t.last_preview}</span>
                </span>
                {t.unread > 0 && <span className="unread-dot">{t.unread}</span>}
              </button>
            ))}
            {box && !box.threads.length && <p className="sub" style={{ padding: 12 }}>{q || channel || filter !== 'all' ? 'Nothing matches.' : 'No conversations yet. New WhatsApp messages and logged calls show up here.'}</p>}
          </div>
        </section>
        {id ? <Thread key={id} id={id} go={go} notify={notify} wa={wa} onChange={load} /> : (
          <section className="panel reveal thread-empty">
            <div><Ic.Chat /><h2>Pick a conversation</h2><p className="sub">Every WhatsApp message, call, SMS and email with a lead, in one place.</p></div>
          </section>
        )}
      </div>
    </div>
  );
}

function Thread({ id, go, notify, wa, onChange }) {
  const s = useStore();
  const [lead, setLead] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [missing, setMissing] = useState(false);
  const [edit, setEdit] = useState(false);
  const scroller = useRef(null);
  const wrap = useRef(null);
  const lastId = useRef(0);
  const canEdit = s.can('agent');

  const stick = () => requestAnimationFrame(() => { if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight; });
  useEffect(() => {
    let live = true;
    api('GET', `/api/leads/${id}`).then((r) => {
      if (!live) return;
      setLead(r.lead); setMsgs(r.messages); lastId.current = r.messages.at(-1)?.id || 0; stick();
      if (r.lead.unread) api('POST', `/api/leads/${id}/read`).then(onChange).catch(() => {});
    }).catch((e) => { if (e.status === 404) setMissing(true); else notify(e.message, 'error'); });
    // new messages every few seconds
    const t = setInterval(async () => {
      try {
        const r = await api('GET', `/api/leads/${id}/messages?after=${lastId.current}`);
        setLead(r.lead);
        if (r.statuses?.length) {
          const st = Object.fromEntries(r.statuses.map((x) => [x.id, x]));
          setMsgs((m) => (m.some((x) => st[x.id] && (st[x.id].status !== x.status || st[x.id].error !== x.error))
            ? m.map((x) => (st[x.id] ? { ...x, status: st[x.id].status, error: st[x.id].error } : x)) : m));
        }
        if (r.messages.length) {
          lastId.current = r.messages.at(-1).id;
          setMsgs((m) => [...m, ...r.messages.filter((x) => !m.some((y) => y.id === x.id))]); stick();
          if (r.messages.some((x) => x.direction === 'IN')) api('POST', `/api/leads/${id}/read`).then(onChange).catch(() => {});
        }
      } catch { /* next tick */ }
    }, 5000);
    return () => { live = false; clearInterval(t); };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    if (!lead || reduced() || !wrap.current) return;
    gsap.from(wrap.current.querySelectorAll('.bubble'), { opacity: 0, y: 10, duration: 0.5, ease: EASE, stagger: 0.02, clearProps: 'transform,opacity' });
  }, [!!lead]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = async (patch) => {
    try { const r = await api('PUT', `/api/leads/${id}`, patch); setLead(r.lead); onChange(); return r.lead; } catch (e) { notify(e.message, 'error'); throw e; }
  };
  const setStage = async (stage) => {
    try { const r = await api('PATCH', `/api/leads/${id}/stage`, { stage }); setLead(r.lead); onChange(); } catch (e) { notify(e.message, 'error'); }
  };
  const sent = (r) => { setLead(r.lead); setMsgs((m) => [...m, r.message]); lastId.current = Math.max(lastId.current, r.message.id); stick(); onChange();
    if (!reduced()) requestAnimationFrame(() => { const el = wrap.current?.querySelector('.bubble:last-child'); if (el) gsap.from(el, { y: 16, scale: 0.96, opacity: 0, duration: 0.5, ease: 'back.out(1.6)' }); }); };

  if (missing) return <section className="panel thread-empty"><div><h2>That lead is gone</h2><p className="sub">It may have been deleted.</p><button className="btn-ghost" onClick={() => go('inbox')}>Back to inbox</button></div></section>;
  if (!lead) return <section className="panel thread-empty"><span className="spinner" aria-label="Loading conversation" /></section>;

  let lastDay = '';
  return (
    <>
      <section className="panel thread" aria-label={`Conversation with ${lead.name}`}>
        <div className="thread-head">
          <button className="icon-btn back" aria-label="Back to conversations" onClick={() => go('inbox')}><Ic.ChevronLeft /></button>
          <Avatar seed={leadSeed(lead)} size={44} />
          <div className="th-who"><b>{lead.name}</b><small>{[phoneText(lead.phone), lead.company].filter(Boolean).join(' · ') || 'No number yet'}</small></div>
          {lead.phone && <a className="icon-btn" href={`tel:+${lead.phone}`} aria-label={`Call ${lead.name}`} title="Call"><Ic.Phone /></a>}
        </div>
        <div className="msgs" ref={scroller} aria-live="polite">
          <div ref={wrap}>
            {msgs.map((m) => {
              const day = new Date(m.created_at).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
              const sep = day !== lastDay; lastDay = day;
              return (
                <div key={m.id} className="bubble-wrap">
                  {sep && <div className="day-sep"><span>{day}</span></div>}
                  <div className={`bubble ${m.direction.toLowerCase()} ${m.status === 'failed' ? 'failed' : ''}`}>
                    <div className="b-meta"><ChannelTag ch={m.channel} small />{m.direction === 'OUT' && m.user_id && s.byId[m.user_id] ? s.byId[m.user_id].name.split(' ')[0] : null}</div>
                    <div className="b-text">{m.body}</div>
                    <div className="b-foot">
                      {new Date(m.created_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                      {m.channel === 'WHATSAPP' && m.direction === 'OUT' && <Ticks status={m.status} />}
                    </div>
                    {m.error && <div className="b-err">Not delivered: {m.error}</div>}
                  </div>
                </div>
              );
            })}
            {!msgs.length && <p className="sub" style={{ textAlign: 'center', padding: 30 }}>No messages yet. Send one, or log a call below.</p>}
          </div>
        </div>
        {canEdit ? <Composer lead={lead} wa={wa} onSent={sent} notify={notify} go={go} /> : <p className="sub" style={{ padding: 12 }}>You can read this conversation; viewers can't reply.</p>}
      </section>

      <aside className="panel lead-side" aria-label="Lead details">
        <div className="panel-head" style={{ marginBottom: 10 }}>
          <h2>Lead</h2>
          {canEdit && <button className="btn-ghost sm" onClick={() => setEdit(true)}><Ic.Pencil /> Edit</button>}
        </div>
        <label className="side-field"><span>Stage</span>
          <select className="chip-select" value={lead.stage} disabled={!canEdit} onChange={(e) => setStage(e.target.value)}>
            {STAGES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>
        <label className="side-field"><span>Owner</span>
          <select className="chip-select" value={lead.owner || ''} disabled={!canEdit} onChange={(e) => update({ owner: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Nobody</option>
            {s.people.filter((u) => u.role !== 'viewer').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
        <dl className="facts side">
          <div><dt>Value</dt><dd>{lead.value ? money(lead.value) : '—'}</dd></div>
          <div><dt>Source</dt><dd>{channelLabel(lead.source)}{lead.source_detail ? ` · ${lead.source_detail}` : ''}</dd></div>
          <div><dt>Next follow-up</dt><dd className={lead.due ? 'due-txt' : ''}>{lead.next_at ? new Date(lead.next_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—'}{lead.next_note ? ` · ${lead.next_note}` : ''}</dd></div>
          {lead.email && <div><dt>Email</dt><dd><a href={`mailto:${lead.email}`}>{lead.email}</a></dd></div>}
          {lead.notes && <div><dt>Notes</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{lead.notes}</dd></div>}
          {lead.stage === 'LOST' && lead.lost_reason && <div><dt>Lost because</dt><dd>{lead.lost_reason}</dd></div>}
        </dl>
        {canEdit && !['WON', 'LOST'].includes(lead.stage) && (
          <div className="quick-next" role="group" aria-label="Set follow-up">
            <span>Follow up</span>
            {[['In 1 h', 1], ['Tomorrow', 24], ['In 3 days', 72]].map(([l, h]) => (
              <button key={l} className="btn-ghost sm" onClick={() => { const d = new Date(Date.now() + h * 3600e3); if (h >= 24) d.setHours(10, 0, 0, 0); update({ next_at: d.toISOString() }).then(() => notify(`Follow-up set for ${d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`)).catch(() => {}); }}>{l}</button>
            ))}
          </div>
        )}
        <div className="side-actions">
          {lead.company_id ? <button className="btn-ghost" onClick={() => go('clients', lead.company_id)}>Open client</button>
            : canEdit && <button className="btn-dark" onClick={async () => { try { const r = await api('POST', `/api/leads/${id}/convert`); setLead(r.lead); onChange(); s.reload(); notify(`${r.company.name} is now a client`); } catch (e) { notify(e.message, 'error'); } }}>Make a client</button>}
          <button className="btn-ghost" onClick={() => go('leads')}>Lead board</button>
        </div>
      </aside>
      {edit && <LeadForm initial={lead} people={s.people.filter((u) => u.role !== 'viewer')} onClose={() => setEdit(false)}
        onSubmit={async (v) => { await update(v); notify('Lead saved'); }} />}
    </>
  );
}

function Ticks({ status }) {
  const label = { queued: 'Waiting', sent: 'Sent', delivered: 'Delivered', read: 'Read', failed: 'Failed' }[status] || status;
  return <span className={`ticks ${status}`} title={label} aria-label={label}>{status === 'failed' ? '!' : status === 'sent' || status === 'queued' ? '✓' : '✓✓'}</span>;
}

const MODES = [
  { value: 'WHATSAPP', label: 'WhatsApp' },
  { value: 'NOTE', label: 'Note' },
  { value: 'CALL', label: 'Log call' },
  { value: 'EMAIL', label: 'Log email' },
  { value: 'SMS', label: 'Log SMS' },
];

function Composer({ lead, wa, onSent, notify, go }) {
  const s = useStore();
  const [picked, setMode] = useState(null);
  // until someone picks, reply on WhatsApp when it can be used (the inbox status may arrive after the thread)
  const mode = picked || (wa === 'CONNECTED' && lead.phone ? 'WHATSAPP' : 'NOTE');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [tpls, setTpls] = useState(null);
  const [tpl, setTpl] = useState('');
  const [params, setParams] = useState([]);
  const needTemplate = mode === 'WHATSAPP' && !lead.window_open;
  const waBlocked = mode === 'WHATSAPP' && (wa !== 'CONNECTED' || !lead.phone);

  useEffect(() => {
    if (!needTemplate || waBlocked || tpls) return;
    api('GET', '/api/channels/whatsapp/templates').then((r) => setTpls(r.templates)).catch((e) => { setTpls([]); notify(e.message, 'error'); });
  }, [needTemplate, waBlocked, tpls, notify]);
  const chosen = tpls?.find((t) => `${t.name}|${t.language}` === tpl);

  const send = async (e) => {
    e.preventDefault();
    if (busy || waBlocked) return;
    const body = needTemplate ? { channel: 'WHATSAPP', template: { name: chosen?.name, language: chosen?.language, params } } : { channel: mode, body: text };
    if (needTemplate ? !chosen : !text.trim()) return;
    setBusy(true);
    try { onSent(await api('POST', `/api/leads/${lead.id}/messages`, body)); setText(''); setTpl(''); setParams([]); }
    catch (x) { notify(x.message, 'error'); } finally { setBusy(false); }
  };
  const placeholder = { WHATSAPP: `Message ${lead.name.split(' ')[0]} on WhatsApp…`, NOTE: 'Private note for your team…', CALL: 'What was said on the call?', EMAIL: 'Summary of the email', SMS: 'The SMS you sent or got' }[mode];

  return (
    <form className="composer" onSubmit={send}>
      <Segmented className="small" label="Reply with" options={MODES} value={mode} onChange={setMode} />
      {waBlocked ? (
        <div className="compose-note">
          {!lead.phone ? 'This lead has no mobile number. Add one with Edit to message them on WhatsApp.'
            : wa === 'ERROR' ? 'WhatsApp is not working right now. Check Settings › Channels.'
            : 'WhatsApp is not connected yet.'}
          {lead.phone && s.can('admin') && <button type="button" className="btn-ghost sm" onClick={() => go('settings', 'channels')}>Open Channels</button>}
        </div>
      ) : needTemplate ? (
        <div className="tpl">
          <p className="compose-note">It's more than 24 hours since {lead.name.split(' ')[0]} last wrote, so WhatsApp only allows an approved template.</p>
          <div className="tpl-row">
            <select className="chip-select" aria-label="Template" value={tpl} onChange={(e) => { setTpl(e.target.value); const t = tpls.find((x) => `${x.name}|${x.language}` === e.target.value); setParams(Array(t?.params || 0).fill('')); }}>
              <option value="">{tpls ? (tpls.length ? 'Pick a template' : 'No approved templates') : 'Loading templates…'}</option>
              {(tpls || []).map((t) => <option key={t.name + t.language} value={`${t.name}|${t.language}`}>{t.name} ({t.language})</option>)}
            </select>
            <button className="btn-dark" disabled={busy || !chosen || params.some((p) => !p.trim())}>{busy ? 'Sending…' : 'Send template'}</button>
          </div>
          {chosen && <p className="tpl-body">{chosen.body}</p>}
          {params.map((p, i) => (
            <input key={i} className="tpl-param" aria-label={`Value for {{${i + 1}}}`} placeholder={`Value for {{${i + 1}}}`} value={p} onChange={(e) => setParams((x) => x.map((y, j) => (j === i ? e.target.value : y)))} />
          ))}
        </div>
      ) : (
        <div className={`compose-row ${mode === 'NOTE' ? 'note' : ''}`}>
          <textarea rows={2} value={text} placeholder={placeholder} aria-label={placeholder} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e); }} />
          <button className="btn-dark send" disabled={busy || !text.trim()} aria-label={mode === 'WHATSAPP' ? 'Send' : 'Save'}>{busy ? '…' : mode === 'WHATSAPP' ? <Ic.Send /> : <Ic.Check />}</button>
        </div>
      )}
    </form>
  );
}
