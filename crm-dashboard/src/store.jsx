import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

export async function api(method, url, body) {
  const r = await fetch(url, {
    method, credentials: 'same-origin',
    headers: { 'X-Tendr': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) {
    window.location.href = '/auth/login?next=' + encodeURIComponent(window.location.pathname + window.location.hash);
    throw new ApiError(401, 'Please sign in');
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, data.error || 'Something went wrong');
  return data;
}

const RANK = { viewer: 0, agent: 1, manager: 2, admin: 3 };
const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

export function StoreProvider({ me, setMe, notify, children }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const reload = useCallback(async () => {
    try { setData(await api('GET', '/api/bootstrap')); setError(null); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { reload(); const t = setInterval(reload, 60000); return () => clearInterval(t); }, [reload]);

  // wraps an action: shows the server's message on failure, re-throws for forms
  const run = useCallback(async (fn, ok) => {
    try { const r = await fn(); if (ok) notify(ok); return r; } catch (e) { notify(e.message, 'error'); throw e; }
  }, [notify]);

  const patch = (key, fn) => setData((d) => ({ ...d, [key]: fn(d[key]) }));
  const upsert = (list, item) => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [item, ...list]);

  const actions = useMemo(() => ({
    reload,
    can: (min) => RANK[me.role] >= RANK[min],
    // cases
    createCase: (f) => run(async () => {
      const { case: c } = await api('POST', '/api/cases', f);
      setData((d) => ({ ...d, cases: [{ ...c, fresh: true }, ...d.cases], journeys: { ...d.journeys, [c.id]: { assigned: c.owner ? { 0: c.owner } : {}, done: {} } } }));
      return c;
    }, 'Case opened'),
    updateCase: (id, f) => run(async () => { const { case: c } = await api('PUT', `/api/cases/${id}`, f); patch('cases', (l) => upsert(l, c)); return c; }, 'Case saved'),
    setStatus: (id, status) => run(async () => { const { case: c } = await api('PATCH', `/api/cases/${id}/status`, { status }); patch('cases', (l) => upsert(l, c)); return c; }),
    deleteCase: (id) => run(async () => { await api('DELETE', `/api/cases/${id}`); patch('cases', (l) => l.filter((c) => c.id !== id)); }, 'Case deleted'),
    setStep: async (caseId, idx, change) => {
      // optimistic: the journey moves at once, the server confirms
      setData((d) => {
        const j = d.journeys[caseId] || { assigned: {}, done: {} };
        const nj = { assigned: { ...j.assigned }, done: { ...j.done } };
        if (change.assignee !== undefined) nj.assigned[idx] = change.assignee;
        if (change.done !== undefined) nj.done[idx] = change.done;
        return { ...d, journeys: { ...d.journeys, [caseId]: nj } };
      });
      try { const { case: c } = await api('PUT', `/api/cases/${caseId}/steps/${idx}`, change); patch('cases', (l) => upsert(l, c)); }
      catch (e) { notify(e.message, 'error'); reload(); }
    },
    comments: (id) => api('GET', `/api/cases/${id}/comments`),
    addComment: (id, body) => run(() => api('POST', `/api/cases/${id}/comments`, { body })),
    deleteComment: (id) => run(() => api('DELETE', `/api/comments/${id}`)),
    // simple lists
    save: (kind, item) => run(async () => {
      const { item: saved } = item.id ? await api('PUT', `/api/${kind}/${item.id}`, item) : await api('POST', `/api/${kind}`, item);
      patch(kind, (l) => upsert(l, { ...(l.find((x) => x.id === saved.id) || {}), ...saved }));
      return saved;
    }, 'Saved'),
    remove: (kind, id) => run(async () => { await api('DELETE', `/api/${kind}/${id}`); patch(kind, (l) => l.filter((x) => x.id !== id)); }, 'Deleted'),
    saveUser: (u) => run(async () => {
      const { user } = u.id ? await api('PUT', `/api/users/${u.id}`, u) : await api('POST', '/api/users', u);
      patch('users', (l) => upsert(l, user));
      if (user.id === me.id) setMe((m) => ({ ...m, ...user }));
      return user;
    }, u.id ? 'Person saved' : 'Person added — share the temporary password with them'),
    saveMe: (f) => run(async () => { const { user } = await api('PUT', '/api/me', f); setMe((m) => ({ ...m, ...user })); patch('users', (l) => upsert(l, user)); return user; }, 'Profile saved'),
    reports: (days) => api('GET', `/api/reports?days=${days}`),
    activity: (limit = 30) => api('GET', `/api/activity?limit=${limit}`),
    // subscription (business admin)
    refreshMe: async () => { const r = await api('GET', '/api/me'); if (r.user) setMe({ ...r.user, platform: r.platform, subscription: r.subscription }); return r; },
    billing: () => api('GET', '/api/billing').catch((e) => { notify(e.message, 'error'); throw e; }),
    startPayment: (plan, period) => run(() => api('POST', '/api/billing/upi', { plan, period })),
    sendUtr: (id, utr) => api('POST', `/api/billing/upi/${id}/paid`, { utr }),
    cancelPayment: (id) => run(() => api('POST', `/api/billing/upi/${id}/cancel`), 'Payment cancelled'),
    invoice: (id) => run(() => api('GET', `/api/billing/invoices/${id}`)),
    sample: (action) => run(async () => { await api('POST', '/api/admin/sample', { action }); await reload(); }, action === 'remove' ? 'Sample data removed' : 'Sample data added'),
    clearFresh: () => patch('cases', (l) => l.map((c) => (c.fresh ? { ...c, fresh: false } : c))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [me, run, reload, notify]);

  const value = useMemo(() => {
    if (!data) return null;
    const people = data.users.filter((u) => u.active);
    return { ...data, people, byId: Object.fromEntries(data.users.map((u) => [u.id, u])), me, ...actions };
  }, [data, me, actions]);

  if (error && !data) return <div className="boot"><p>Could not load Tendr: {error}</p><button className="btn-dark" onClick={reload}>Try again</button></div>;
  if (!value) return <div className="boot"><span className="spinner" aria-label="Loading" /></div>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
