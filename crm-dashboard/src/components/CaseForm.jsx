import { useStore } from '../store.jsx';
import { FormModal, Field, Input, Text, Select } from './ui.jsx';

export const CATEGORIES = [
  { value: 'billing', label: 'Billing' }, { value: 'integration', label: 'Integration' },
  { value: 'access', label: 'Access & login' }, { value: 'other', label: 'Other' },
];
export const PRIORITIES = [{ value: 'low', label: 'Low' }, { value: 'normal', label: 'Normal' }, { value: 'high', label: 'High' }, { value: 'urgent', label: 'Urgent' }];
export const STATUSES = [{ value: 'new', label: 'New' }, { value: 'working', label: 'Working' }, { value: 'waiting', label: 'Waiting on client' }, { value: 'resolved', label: 'Resolved' }];

export default function CaseForm({ initial, defaults, onClose, onSaved }) {
  const s = useStore();
  const editing = !!initial?.id;
  const start = initial || { title: '', summary: '', category: 'other', priority: 'normal', sla_hours: 24, budget: 0, owner: s.me.id, team: s.teams[0]?.id ?? null, company_id: null, contact_id: null, ...defaults };
  return (
    <FormModal
      title={editing ? 'Edit case' : 'New case'} initial={start} onClose={onClose} submitLabel={editing ? 'Save case' : 'Open case'} wide
      onSubmit={async (v) => { const c = editing ? await s.updateCase(initial.id, v) : await s.createCase(v); onSaved?.(c); }}
      fields={(v, set) => (
        <>
          <Field label="Title" full><Input v={v} k="title" set={set} required maxLength={160} placeholder="What is the problem?" /></Field>
          <Field label="Client">
            <Select v={v} k="company_id" set={(k, val) => { set(k, val); set('contact_id', null); }} empty="— none —" options={s.companies.map((c) => ({ value: c.id, label: c.name }))} />
          </Field>
          <Field label="Contact person">
            <Select v={v} k="contact_id" set={set} empty="— none —"
              options={s.contacts.filter((c) => !v.company_id || c.company_id === v.company_id).map((c) => ({ value: c.id, label: c.name }))} />
          </Field>
          <Field label="Category"><Select v={v} k="category" set={set} options={CATEGORIES} /></Field>
          <Field label="Priority"><Select v={v} k="priority" set={set} options={PRIORITIES} /></Field>
          <Field label="Owner"><Select v={v} k="owner" set={set} empty="— unassigned —" options={s.people.map((p) => ({ value: p.id, label: p.name }))} /></Field>
          <Field label="Team"><Select v={v} k="team" set={set} empty="— none —" options={s.teams.map((t) => ({ value: t.id, label: t.name }))} /></Field>
          <Field label="Reply within (hours)" hint="After this the case shows as late"><Input v={v} k="sla_hours" set={set} type="number" min="1" max="720" /></Field>
          <Field label="Budget (₹)"><Input v={v} k="budget" set={set} type="number" min="0" step="100" /></Field>
          <Field label="Description" full><Text v={v} k="summary" set={set} maxLength={4000} placeholder="Details, steps to reproduce, what the client said…" /></Field>
        </>
      )}
    />
  );
}
