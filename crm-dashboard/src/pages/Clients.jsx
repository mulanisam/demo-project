import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import Avatar from '../components/Avatar.jsx';
import * as Ic from '../components/Icons.jsx';
import { useReveal, reduced, EASE } from '../components/motion.jsx';
import { FormModal, Field, Input, Text, Select, Confirm, Menu, money } from '../components/ui.jsx';
import CaseForm from '../components/CaseForm.jsx';
import { useStore } from '../store.jsx';
import { caseMeta } from './Cases.jsx';
import { goTo } from '../nav.js';

export default function Clients({ routeId, go }) {
  const s = useStore();
  const scope = useReveal([]);
  const [q, setQ] = useState('');
  const [form, setForm] = useState(null); // {kind:'companies'|'contacts', item}
  const [del, setDel] = useState(null);
  const [newCase, setNewCase] = useState(null);
  const detail = useRef(null);
  const sel = s.companies.find((c) => c.id === routeId) || null;
  const t = q.toLowerCase();
  const list = useMemo(() => s.companies.filter((c) => (c.name + c.industry + c.email + c.phone).toLowerCase().includes(t)), [s.companies, t]);
  const loose = s.contacts.filter((c) => !c.company_id && (c.name + c.email + c.phone).toLowerCase().includes(t));
  const canEdit = s.can('agent');

  useLayoutEffect(() => {
    if (!detail.current || reduced()) return;
    gsap.from(detail.current.children, { opacity: 0, y: 16, duration: 0.7, ease: EASE, stagger: 0.06 });
  }, [routeId]);
  useLayoutEffect(() => {
    if (reduced()) return;
    gsap.from('.client-row', { opacity: 0, x: -14, duration: 0.6, ease: EASE, stagger: 0.025, delay: 0.2, clearProps: 'transform,opacity' });
  }, []);

  const contacts = sel ? s.contacts.filter((c) => c.company_id === sel.id) : [];
  const cases = sel ? s.cases.filter((c) => c.company_id === sel.id) : [];

  return (
    <div ref={scope}>
      <h1>Clients</h1>
      <div className="clients">
        <section className="panel reveal client-list" aria-labelledby="cl-h">
          <div className="panel-head">
            <h2 id="cl-h">{s.companies.length} clients</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              <Menu label="Export clients" trigger={(p) => <button className="icon-btn" {...p}><Ic.Download /></button>} items={[
                { label: 'Clients (CSV)', onClick: () => { goTo('/api/export/companies.csv'); } },
                { label: 'Contacts (CSV)', onClick: () => { goTo('/api/export/contacts.csv'); } },
              ]} />
              {canEdit && <button className="btn-dark" onClick={() => setForm({ kind: 'companies', item: {} })}><Ic.Plus /> Client</button>}
            </div>
          </div>
          <input className="search" placeholder="Search clients…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search clients" />
          <div className="rows">
            {list.map((c) => (
              <button key={c.id} className={`client-row ${sel?.id === c.id ? 'on' : ''}`} onClick={() => go('clients', c.id)}>
                <Avatar seed={c.id * 3 + 1} size={36} />
                <span><b>{c.name}</b><small>{[c.industry, plural(s.contacts.filter((x) => x.company_id === c.id).length, 'contact'), plural(c.case_count ?? 0, 'case')].filter(Boolean).join(' · ')}</small></span>
              </button>
            ))}
            {!list.length && <p className="sub" style={{ padding: 12 }}>{q ? `No client matches “${q}”.` : 'No clients yet.'}</p>}
          </div>
        </section>

        <section className="panel reveal client-detail" aria-live="polite">
          {sel ? (
            <div ref={detail}>
              <div className="panel-head">
                <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                  <Avatar seed={sel.id * 3 + 1} size={56} />
                  <div><h2 style={{ fontSize: 24 }}>{sel.name}</h2><p className="sub">{sel.industry || 'No industry set'}</p></div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {canEdit && <button className="btn-ghost" onClick={() => setNewCase({ company_id: sel.id })}><Ic.Plus /> Case</button>}
                  {canEdit && <button className="btn-ghost" onClick={() => setForm({ kind: 'companies', item: sel })}><Ic.Pencil /> Edit</button>}
                  {s.can('manager') && <button className="btn-ghost danger" onClick={() => setDel({ kind: 'companies', item: sel })}>Delete</button>}
                </div>
              </div>
              <dl className="facts">
                <div><dt>Phone</dt><dd>{sel.phone ? <a href={`tel:${sel.phone}`}>{sel.phone}</a> : '—'}</dd></div>
                <div><dt>Email</dt><dd>{sel.email ? <a href={`mailto:${sel.email}`}>{sel.email}</a> : '—'}</dd></div>
                <div><dt>Website</dt><dd>{sel.website ? <a href={/^https?:/.test(sel.website) ? sel.website : `https://${sel.website}`} target="_blank" rel="noopener noreferrer">{sel.website}</a> : '—'}</dd></div>
                <div><dt>Address</dt><dd>{sel.address || '—'}</dd></div>
                {sel.notes && <div className="full"><dt>Notes</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{sel.notes}</dd></div>}
              </dl>
              <div className="sub-head"><h3>Contacts</h3>{canEdit && <button className="btn-ghost sm" onClick={() => setForm({ kind: 'contacts', item: { company_id: sel.id } })}><Ic.Plus size={14} /> Contact</button>}</div>
              <ContactList list={contacts} onEdit={(c) => setForm({ kind: 'contacts', item: c })} onDelete={(c) => setDel({ kind: 'contacts', item: c })} />
              <div className="sub-head"><h3>Cases</h3><span className="sub">{cases.length} open or recently resolved</span></div>
              <div className="mini-cases">
                {cases.map((c) => (
                  <button key={c.id} className="kcard" onClick={() => go('journeys', c.id)}>
                    <Avatar seed={c.seed} size={34} ring={c.late} />
                    <div className="body"><div className="t">{c.title}</div><div className="m">{caseMeta(c)} · {money(c.budget)}</div></div>
                    <span className={`chip ${c.status === 'resolved' ? 'published' : ''}`}>{c.status}</span>
                  </button>
                ))}
                {!cases.length && <p className="sub">No open cases for this client.</p>}
              </div>
            </div>
          ) : (
            <div className="empty-state">
              <h2>Pick a client</h2>
              <p className="sub">Choose a client on the left to see their details, contacts and cases.</p>
              {loose.length > 0 && <>
                <div className="sub-head"><h3>Contacts without a client</h3></div>
                <ContactList list={loose} onEdit={(c) => setForm({ kind: 'contacts', item: c })} onDelete={(c) => setDel({ kind: 'contacts', item: c })} />
              </>}
              {canEdit && <button className="btn-ghost" style={{ marginTop: 16 }} onClick={() => setForm({ kind: 'contacts', item: {} })}><Ic.Plus /> Contact without a client</button>}
            </div>
          )}
        </section>
      </div>

      {form?.kind === 'companies' && (
        <FormModal title={form.item.id ? 'Edit client' : 'New client'} initial={form.item} onClose={() => setForm(null)} wide
          onSubmit={async (v) => { const saved = await s.save('companies', v); if (!form.item.id) go('clients', saved.id); }}
          fields={(v, set) => (<>
            <Field label="Name" full><Input v={v} k="name" set={set} required maxLength={200} /></Field>
            <Field label="Industry"><Input v={v} k="industry" set={set} /></Field>
            <Field label="Phone"><Input v={v} k="phone" set={set} type="tel" /></Field>
            <Field label="Email"><Input v={v} k="email" set={set} type="email" /></Field>
            <Field label="Website"><Input v={v} k="website" set={set} /></Field>
            <Field label="Address" full><Input v={v} k="address" set={set} /></Field>
            <Field label="Notes" full><Text v={v} k="notes" set={set} /></Field>
          </>)} />
      )}
      {form?.kind === 'contacts' && (
        <FormModal title={form.item.id ? 'Edit contact' : 'New contact'} initial={form.item} onClose={() => setForm(null)}
          onSubmit={(v) => s.save('contacts', v)}
          fields={(v, set) => (<>
            <Field label="Name" full><Input v={v} k="name" set={set} required /></Field>
            <Field label="Client"><Select v={v} k="company_id" set={set} empty="— none —" options={s.companies.map((c) => ({ value: c.id, label: c.name }))} /></Field>
            <Field label="Job title"><Input v={v} k="title" set={set} /></Field>
            <Field label="Email"><Input v={v} k="email" set={set} type="email" /></Field>
            <Field label="Phone"><Input v={v} k="phone" set={set} type="tel" /></Field>
            <Field label="Notes" full><Text v={v} k="notes" set={set} /></Field>
          </>)} />
      )}
      {del && <Confirm title={`Delete ${del.kind === 'companies' ? 'client' : 'contact'}?`}
        body={del.kind === 'companies' ? `“${del.item.name}” will be deleted. Its cases and contacts stay, without a client.` : `“${del.item.name}” will be deleted.`}
        onYes={async () => { await s.remove(del.kind, del.item.id); if (del.kind === 'companies') go('clients'); s.reload(); }} onClose={() => setDel(null)} />}
      {newCase && <CaseForm defaults={newCase} onClose={() => setNewCase(null)} onSaved={(c) => go('journeys', c.id)} />}
    </div>
  );
}

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function ContactList({ list, onEdit, onDelete }) {
  const s = useStore();
  if (!list.length) return <p className="sub">No contacts yet.</p>;
  return (
    <div className="contacts">
      {list.map((c) => (
        <div key={c.id} className="contact">
          <Avatar seed={c.id + 20} size={34} />
          <div><b>{c.name}</b><small>{[c.title, c.email, c.phone].filter(Boolean).join(' · ') || 'No details'}</small></div>
          <span style={{ display: 'flex', gap: 4 }}>
            {c.phone && <a className="act" href={`tel:${c.phone}`} aria-label={`Call ${c.name}`}>☎</a>}
            {c.email && <a className="act" href={`mailto:${c.email}`} aria-label={`Email ${c.name}`}>✉</a>}
            {s.can('agent') && <Menu label={`Actions for ${c.name}`} trigger={(p) => <button className="act" {...p}><Ic.Dots /></button>} items={[
              { label: 'Edit', onClick: () => onEdit(c) },
              s.can('manager') && { label: 'Delete', danger: true, onClick: () => onDelete(c) },
            ]} />}
          </span>
        </div>
      ))}
    </div>
  );
}
