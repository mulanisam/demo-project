import { useLayoutEffect, useState } from 'react';
import gsap from 'gsap';
import Avatar from '../components/Avatar.jsx';
import Segmented from '../components/Segmented.jsx';
import * as Ic from '../components/Icons.jsx';
import { useReveal, reduced, EASE } from '../components/motion.jsx';
import { FormModal, Field, Input, Text, Select, Confirm, Modal, timeAgo } from '../components/ui.jsx';
import { CATEGORIES } from '../components/CaseForm.jsx';
import { useStore } from '../store.jsx';

const STATUS = [{ value: 'draft', label: 'Draft' }, { value: 'review', label: 'Review' }, { value: 'published', label: 'Published' }];

export default function Knowledge() {
  const s = useStore();
  const scope = useReveal([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [form, setForm] = useState(null);
  const [del, setDel] = useState(null);
  const [read, setRead] = useState(null);
  const t = q.toLowerCase();
  const list = s.articles.filter((a) => (status === 'all' || a.status === status) && (a.title + a.body).toLowerCase().includes(t));

  useLayoutEffect(() => {
    if (reduced()) return;
    gsap.from('.article', { opacity: 0, y: 20, scale: 0.97, duration: 0.7, ease: EASE, stagger: 0.04, clearProps: 'transform,opacity' });
  }, [status]);

  return (
    <div ref={scope}>
      <h1>Knowledge base</h1>
      <section className="panel reveal">
        <div className="panel-head">
          <input className="search" style={{ maxWidth: 340, margin: 0 }} placeholder="Search articles…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search articles" />
          <Segmented label="Status" options={[{ value: 'all', label: 'All' }, ...STATUS]} value={status} onChange={setStatus} />
          {s.can('agent') && <button className="btn-dark" onClick={() => setForm({ status: 'draft', category: 'other' })}><Ic.Plus /> Article</button>}
        </div>
        <div className="articles">
          {list.map((a) => {
            const o = s.byId[a.owner_id];
            return (
              <article key={a.id} className="article" tabIndex={0} onClick={() => setRead(a)} onKeyDown={(e) => e.key === 'Enter' && setRead(a)}>
                <div className="a-top">
                  <span className={`chip ${a.status}`}>{a.status}</span>
                  <span className="chip">{CATEGORIES.find((c) => c.value === a.category)?.label || a.category}</span>
                  <button className={`star ${a.pinned ? 'on' : ''}`} aria-pressed={a.pinned} aria-label={`Pin ${a.title}`} disabled={!s.can('agent')}
                    onClick={(e) => { e.stopPropagation(); s.save('articles', { ...a, pinned: !a.pinned }); if (!reduced()) gsap.fromTo(e.currentTarget, { scale: 0.6, rotate: -30 }, { scale: 1, rotate: 0, duration: 0.6, ease: 'back.out(3)' }); }}>
                    <Ic.Star filled={a.pinned} /></button>
                </div>
                <h3>{a.title}</h3>
                <p>{a.body.slice(0, 140)}{a.body.length > 140 ? '…' : ''}</p>
                <div className="a-foot">{o && <span className="owner"><Avatar seed={o.seed} size={22} />{o.name}</span>}<small>{timeAgo(a.updated_at)}</small></div>
              </article>
            );
          })}
          {!list.length && <p className="sub">{q || status !== 'all' ? 'No articles match.' : 'No articles yet. Write the first answer your team keeps giving.'}</p>}
        </div>
      </section>

      {read && (
        <Modal title={read.title} onClose={() => setRead(null)} wide>
          {(close) => (<>
            <div className="a-top" style={{ marginBottom: 12 }}><span className={`chip ${read.status}`}>{read.status}</span><span className="chip">{read.category}</span></div>
            <div className="article-body">{read.body || <i>No text yet.</i>}</div>
            <div className="modal-actions">
              <span style={{ flex: 1 }} />
              {s.can('manager') && <button className="btn-ghost danger" onClick={() => { close(); setDel(read); }}>Delete</button>}
              {s.can('agent') && <button className="btn-dark" onClick={() => { close(); setForm(read); }}><Ic.Pencil /> Edit</button>}
            </div>
          </>)}
        </Modal>
      )}
      {form && (
        <FormModal title={form.id ? 'Edit article' : 'New article'} initial={form} onClose={() => setForm(null)} wide onSubmit={(v) => s.save('articles', v)}
          fields={(v, set) => (<>
            <Field label="Title" full><Input v={v} k="title" set={set} required /></Field>
            <Field label="Category"><Select v={v} k="category" set={set} options={CATEGORIES} /></Field>
            <Field label="Status"><Select v={v} k="status" set={set} options={STATUS} /></Field>
            <Field label="Article" full><Text v={v} k="body" set={set} rows={10} placeholder="Write the answer step by step…" /></Field>
          </>)} />
      )}
      {del && <Confirm title="Delete article?" body={`“${del.title}” will be deleted.`} onYes={() => s.remove('articles', del.id)} onClose={() => setDel(null)} />}
    </div>
  );
}
