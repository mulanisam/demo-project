import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { reduced } from './motion.jsx';

/** Animated dialog. Closes on Escape and on the backdrop. */
export function Modal({ title, onClose, children, wide }) {
  const scrim = useRef(null);
  const box = useRef(null);
  const close = () => {
    if (reduced()) return onClose();
    gsap.to(box.current, { y: 16, scale: 0.97, opacity: 0, duration: 0.22, ease: 'power2.in' });
    gsap.to(scrim.current, { opacity: 0, duration: 0.25, onComplete: onClose });
  };
  useLayoutEffect(() => {
    if (reduced()) return;
    gsap.from(scrim.current, { opacity: 0, duration: 0.3 });
    gsap.from(box.current, { y: 28, scale: 0.96, opacity: 0, duration: 0.6, ease: 'expo.out' });
    gsap.from(box.current.querySelectorAll('.field, .modal-actions'), { y: 10, opacity: 0, duration: 0.5, stagger: 0.03, ease: 'expo.out', delay: 0.08 });
  }, []);
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  useEffect(() => { box.current?.querySelector('input, select, textarea')?.focus(); }, []);
  return (
    <div className="scrim center" ref={scrim} onMouseDown={(e) => e.target === scrim.current && close()}>
      <div className={`modal ${wide ? 'wide' : ''}`} ref={box} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head"><h2>{title}</h2><button className="x" aria-label="Close" onClick={close}>×</button></div>
        {typeof children === 'function' ? children(close) : children}
      </div>
    </div>
  );
}

/** Form inside a modal: handles busy state and server errors. */
export function FormModal({ title, initial, fields, onSubmit, onClose, submitLabel = 'Save', extra, wide }) {
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <Modal title={title} onClose={onClose} wide={wide}>
      {(close) => (
        <form className="form" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setErr('');
          try { await onSubmit(v); close(); } catch (x) { setErr(x.message); } finally { setBusy(false); }
        }}>
          <div className="form-grid">
            {fields(v, (k, val) => setV((o) => ({ ...o, [k]: val })))}
          </div>
          {err && <p className="form-err" role="alert">{err}</p>}
          <div className="modal-actions">
            {extra}
            <span style={{ flex: 1 }} />
            <button type="button" className="btn-ghost" onClick={close}>Cancel</button>
            <button className="btn-dark" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function Field({ label, children, full, hint }) {
  return <label className={`field ${full ? 'full' : ''}`}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
export const Input = ({ v, k, set, ...p }) => <input value={v[k] ?? ''} onChange={(e) => set(k, e.target.value)} {...p} />;
export const Text = ({ v, k, set, ...p }) => <textarea rows={4} value={v[k] ?? ''} onChange={(e) => set(k, e.target.value)} {...p} />;
export const Select = ({ v, k, set, options, empty, ...p }) => (
  <select value={v[k] ?? ''} onChange={(e) => set(k, e.target.value === '' ? null : isNaN(e.target.value) ? e.target.value : Number(e.target.value))} {...p}>
    {empty !== undefined && <option value="">{empty}</option>}
    {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
  </select>
);

export function Confirm({ title, body, danger = 'Delete', onYes, onClose }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={title} onClose={onClose}>
      {(close) => (
        <>
          <p className="confirm-body">{body}</p>
          <div className="modal-actions">
            <span style={{ flex: 1 }} />
            <button className="btn-ghost" onClick={close}>Cancel</button>
            <button className="btn-danger" disabled={busy} onClick={async () => { setBusy(true); try { await onYes(); close(); } catch { setBusy(false); } }}>{danger}</button>
          </div>
        </>
      )}
    </Modal>
  );
}

/** Small popover menu anchored to its trigger. */
export function Menu({ label, trigger, items, align = 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const list = useRef(null);
  useEffect(() => {
    if (!open) return;
    const off = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  useLayoutEffect(() => {
    if (open && list.current && !reduced()) gsap.from(list.current, { opacity: 0, y: -6, scale: 0.96, transformOrigin: `top ${align}`, duration: 0.35, ease: 'expo.out' });
  }, [open, align]);
  return (
    <span className="menu-wrap" ref={ref} onClick={(e) => e.stopPropagation()}>
      {trigger({ onClick: () => setOpen((o) => !o), 'aria-haspopup': 'menu', 'aria-expanded': open, 'aria-label': label })}
      {open && (
        <div className={`pop ${align}`} ref={list} role="menu">
          {items.filter(Boolean).map((it) => (
            <button key={it.label} role="menuitem" className={it.danger ? 'danger' : ''} onClick={() => { setOpen(false); it.onClick(); }}>{it.label}</button>
          ))}
        </div>
      )}
    </span>
  );
}

export const timeAgo = (d) => {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};
export const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
