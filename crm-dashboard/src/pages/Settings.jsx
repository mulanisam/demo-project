import { useEffect, useState } from 'react';
import Avatar from '../components/Avatar.jsx';
import Segmented from '../components/Segmented.jsx';
import Subscription from './Subscription.jsx';
import Channels from './Channels.jsx';
import * as Ic from '../components/Icons.jsx';
import { useReveal } from '../components/motion.jsx';
import { FormModal, Field, Input, Select, Confirm, timeAgo } from '../components/ui.jsx';
import { useStore } from '../store.jsx';

const ROLES = [
  { value: 'admin', label: 'Admin — everything, people and teams' },
  { value: 'manager', label: 'Manager — plus delete' },
  { value: 'agent', label: 'Agent — work cases and clients' },
  { value: 'viewer', label: 'Viewer — read only' },
];

export default function Settings({ routeId }) {
  const s = useStore();
  const scope = useReveal([]);
  const tabs = [{ value: 'profile', label: 'Profile' }, ...(s.can('admin') ? [{ value: 'people', label: 'People' }, { value: 'teams', label: 'Teams' }, { value: 'channels', label: 'Channels' }] : []),
    ...(s.can('admin') && s.me.subscription ? [{ value: 'subscription', label: 'Subscription' }] : []),
    { value: 'data', label: 'Data' }, { value: 'activity', label: 'Activity' }];
  const [tab, setTab] = useState(() => (tabs.some((t) => t.value === routeId) ? routeId : 'profile'));
  useEffect(() => { if (tabs.some((t) => t.value === routeId)) setTab(routeId); }, [routeId]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={scope}>
      <h1>Settings</h1>
      <div className="reveal" style={{ marginBottom: 20, maxWidth: '100%', overflowX: 'auto' }}><Segmented label="Settings sections" options={tabs} value={tab} onChange={setTab} /></div>
      {tab === 'profile' && <Profile key="p" />}
      {tab === 'people' && <People key="u" />}
      {tab === 'teams' && <Teams key="t" />}
      {tab === 'channels' && <Channels key="ch" />}
      {tab === 'subscription' && <Subscription key="b" />}
      {tab === 'data' && <Data key="d" />}
      {tab === 'activity' && <Activity key="a" />}
    </div>
  );
}

function Profile() {
  const s = useStore();
  const [v, setV] = useState({ name: s.me.name, title: s.me.title, seed: s.me.seed });
  return (
    <section className="panel reveal settings-panel">
      <h2>Your profile</h2>
      <p className="sub">Signed in as {s.me.email} · role {s.me.role}</p>
      <form className="form" onSubmit={(e) => { e.preventDefault(); s.saveMe(v); }}>
        <div className="form-grid">
          <Field label="Name"><input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required /></Field>
          <Field label="Job title"><input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
          <Field label="Avatar" full>
            <div className="avatar-pick">
              {Array.from({ length: 18 }, (_, i) => (
                <button type="button" key={i} aria-pressed={v.seed === i} aria-label={`Avatar ${i + 1}`} onClick={() => setV({ ...v, seed: i })}><Avatar seed={i} size={44} /></button>
              ))}
            </div>
          </Field>
        </div>
        <div className="modal-actions">
          <a className="btn-ghost" href={'/auth/login?action=password&next=' + encodeURIComponent('/#/settings')}>Change password</a>
          <span style={{ flex: 1 }} />
          <button className="btn-dark">Save profile</button>
        </div>
      </form>
    </section>
  );
}

function People() {
  const s = useStore();
  const [form, setForm] = useState(null);
  const real = s.users.filter((u) => !u.sample);
  const sample = s.users.filter((u) => u.sample);
  const row = (u) => (
    <div key={u.id} className={`person ${u.active ? '' : 'off'}`}>
      <Avatar seed={u.seed} size={38} />
      <div><b>{u.name}{u.id === s.me.id && ' (you)'}</b><small>{u.email} · {u.title || '—'}</small></div>
      <span className="chip">{u.role}</span>
      <span className={`chip ${u.linked ? 'published' : ''}`}>{u.linked ? (u.active ? 'Can sign in' : 'Switched off') : 'No sign-in'}</span>
      <button className="btn-ghost sm" onClick={() => setForm(u)}><Ic.Pencil /> Edit</button>
    </div>
  );
  return (
    <section className="panel reveal settings-panel">
      <div className="panel-head"><div><h2>People</h2><p className="sub">Everyone added here gets a Keycloak sign-in with a temporary password. They choose their own at the first sign-in.</p></div>
        <button className="btn-dark" onClick={() => setForm({ role: 'agent' })}><Ic.Plus /> Person</button></div>
      <div className="people">{real.map(row)}</div>
      {sample.length > 0 && <><div className="sub-head"><h3>Sample crew</h3><span className="sub">Fictional people from the sample data. They have no sign-in.</span></div><div className="people">{sample.map(row)}</div></>}
      {form && (
        <FormModal title={form.id ? `Edit ${form.name}` : 'Add a person'} initial={{ ...form, password: '' }} onClose={() => setForm(null)}
          onSubmit={(v) => s.saveUser({ ...v, password: v.password || undefined, invite: !form.linked && !!v.password })}
          fields={(v, set) => (<>
            <Field label="Name"><Input v={v} k="name" set={set} required /></Field>
            <Field label="Email" hint={form.id ? 'The email is their sign-in and cannot change here' : ''}><Input v={v} k="email" set={set} type="email" required disabled={!!form.id} /></Field>
            <Field label="Job title"><Input v={v} k="title" set={set} /></Field>
            <Field label="Role"><Select v={v} k="role" set={set} options={ROLES} /></Field>
            <Field label={form.id ? (form.linked ? 'New temporary password (optional)' : 'Temporary password — gives them a sign-in') : 'Temporary password'} hint="At least 8 characters. Share it with them privately."
              full><Input v={v} k="password" set={set} type="text" minLength={8} required={!form.id} autoComplete="new-password" /></Field>
            {form.id && form.id !== s.me.id && (
              <Field label="Access" full>
                <label className="check"><input type="checkbox" checked={!!v.active} onChange={(e) => set('active', e.target.checked)} /> Can sign in and appears in the crew</label>
              </Field>
            )}
          </>)} />
      )}
    </section>
  );
}

function Teams() {
  const s = useStore();
  const [form, setForm] = useState(null);
  const [del, setDel] = useState(null);
  return (
    <section className="panel reveal settings-panel">
      <div className="panel-head"><h2>Teams</h2><button className="btn-dark" onClick={() => setForm({})}><Ic.Plus /> Team</button></div>
      <div className="people">
        {s.teams.map((t) => (
          <div key={t.id} className="person">
            <div className="team-dot">{t.name.slice(0, 1)}</div>
            <div><b>{t.name}</b><small>{t.description || '—'} · {s.cases.filter((c) => c.team === t.id).length} current cases</small></div>
            <button className="btn-ghost sm" onClick={() => setForm(t)}><Ic.Pencil /> Edit</button>
            <button className="btn-ghost sm danger" onClick={() => setDel(t)}>Delete</button>
          </div>
        ))}
        {!s.teams.length && <p className="sub">No teams yet.</p>}
      </div>
      {form && <FormModal title={form.id ? 'Edit team' : 'New team'} initial={form} onClose={() => setForm(null)} onSubmit={(v) => s.save('teams', v)}
        fields={(v, set) => (<><Field label="Name"><Input v={v} k="name" set={set} required /></Field><Field label="What they handle"><Input v={v} k="description" set={set} /></Field></>)} />}
      {del && <Confirm title="Delete team?" body={`“${del.name}” will be deleted. Its cases stay, without a team.`} onYes={async () => { await s.remove('teams', del.id); s.reload(); }} onClose={() => setDel(null)} />}
    </section>
  );
}

function Data() {
  const s = useStore();
  const [ask, setAsk] = useState(null);
  return (
    <section className="panel reveal settings-panel">
      <h2>Export</h2>
      <p className="sub">Spreadsheet files (CSV) that open in Excel or Google Sheets.</p>
      <div className="export-row">
        <a className="btn-ghost" href="/api/export/cases.csv"><Ic.Download /> All cases</a>
        <a className="btn-ghost" href="/api/export/companies.csv"><Ic.Download /> Clients</a>
        <a className="btn-ghost" href="/api/export/contacts.csv"><Ic.Download /> Contacts</a>
        <button className="btn-ghost" onClick={() => window.print()}>Print current page</button>
      </div>
      {s.can('admin') && (<>
        <h2 style={{ marginTop: 28 }}>Sample data</h2>
        <p className="sub">{s.hasSample ? 'Tendr is showing fictional sample cases, clients and people so you can try everything. Remove them before real use — your own records stay.' : 'No sample data. You can add it back to try features.'}</p>
        <div className="export-row">
          {s.hasSample ? <button className="btn-danger" onClick={() => setAsk('remove')}>Remove sample data</button>
            : <button className="btn-ghost" onClick={() => setAsk('add')}>Add sample data</button>}
        </div>
      </>)}
      {ask && <Confirm title={ask === 'remove' ? 'Remove sample data?' : 'Add sample data?'} danger={ask === 'remove' ? 'Remove' : 'Add'}
        body={ask === 'remove' ? 'All sample cases, clients, contacts, articles and sample people will be deleted. Records you created stay.' : 'Fictional cases, clients and people will be added, marked as sample.'}
        onYes={() => s.sample(ask)} onClose={() => setAsk(null)} />}
    </section>
  );
}

function Activity() {
  const s = useStore();
  const [list, setList] = useState(null);
  useEffect(() => { s.activity(150).then((r) => setList(r.activity)).catch(() => setList([])); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="panel reveal settings-panel">
      <h2>Activity</h2>
      <p className="sub">The latest 150 changes by everyone.</p>
      {!list ? <p className="sub">Loading…</p> : (
        <ul className="history">
          {list.map((a) => <li key={a.id}><b>{a.user_name || 'System'}</b> {a.action.replace('_', ' ')} {a.entity !== 'user' && a.entity} {a.detail && <i>{a.detail}</i>} <small>{timeAgo(a.created_at)}</small></li>)}
        </ul>
      )}
    </section>
  );
}
