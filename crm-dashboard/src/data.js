// All demo data is fictional.

export const people = [
  { id: 'p1', name: 'Amara Osei', role: 'Support lead', seed: 3 },
  { id: 'p2', name: 'Lukas Brandt', role: 'Billing specialist', seed: 11 },
  { id: 'p3', name: 'Mei Ishikawa', role: 'Success manager', seed: 7 },
  { id: 'p4', name: 'Dante Rivers', role: 'Tier 1 agent', seed: 14 },
  { id: 'p5', name: 'Inês Carvalho', role: 'QA engineer', seed: 5 },
  { id: 'p6', name: 'Omar Farouk', role: 'Integrations engineer', seed: 9 },
  { id: 'p7', name: 'Kiran Patel', role: 'Solutions architect', seed: 2 },
  { id: 'p8', name: 'Hana Seo', role: 'Tier 1 agent', seed: 16 },
  { id: 'p9', name: 'Nils Ekberg', role: 'Senior engineer', seed: 8 },
  { id: 'p10', name: 'Zara Ahmed', role: 'Tier 2 agent', seed: 12 },
];

export const teams = [
  { id: 't1', name: 'Team Cedar', desc: 'Front-line support' },
  { id: 't2', name: 'Team Slate', desc: 'Billing & accounts' },
  { id: 't3', name: 'Team Ember', desc: 'Engineering escalations' },
];

// status: new | working | waiting | resolved ; expired = past allowance
export const initialCases = [
  { id: 'c1', title: 'Payouts not reconciling', client: 'Bluepeak Outfitters', status: 'new', minutes: 30, seed: 4, team: 't2', owner: 'p1', budget: 18400, summary: 'Payout batches from the payment provider stop matching ledger entries after the nightly cut-over.' },
  { id: 'c2', title: 'Magic link expires instantly', client: 'Riverstone Clinic', status: 'new', minutes: 10, seed: 13, team: 't1', owner: 'p4', budget: 6200, summary: 'Sign-in links are rejected as expired the moment users open them from mobile mail apps.' },
  { id: 'c3', title: 'Webhook storm on retries', client: 'Copper & Pine', status: 'new', minutes: 25, seed: 6, team: 't3', owner: 'p6', budget: 12900, summary: 'Failed webhook deliveries are retried without backoff, flooding the client endpoint.' },
  { id: 'c4', title: 'PDF export hangs', client: 'Lanternfield', status: 'new', minutes: 38, seed: 1, team: 't1', owner: 'p8', budget: 4800, late: true, summary: 'Exports over 200 pages stall at the rendering step and never finish.' },
  { id: 'c5', title: 'Licence count drift', client: 'Harbor Mutual', status: 'new', minutes: 42, seed: 10, team: 't2', owner: 'p2', budget: 9100, summary: 'Seat totals on invoices do not match the active users shown in admin.' },
  { id: 'c6', title: 'Shared calendar duplicates', client: 'Northlight Studio', status: 'working', progress: 58, seed: 15, team: 't1', owner: 'p3', budget: 7300, summary: 'Recurring events appear twice when a calendar is shared across workspaces.' },
  { id: 'c7', title: 'Delayed mobile alerts', client: 'Trailmark', status: 'working', progress: 41, seed: 0, team: 't3', owner: 'p9', budget: 15600, summary: 'Push notifications arrive several minutes late on Android devices.' },
  { id: 'c8', title: 'API throttling spikes', client: 'Granite Freight', status: 'working', progress: 74, seed: 17, team: 't3', owner: 'p7', budget: 21000, summary: 'Bursty 429 responses during the morning sync window.' },
  { id: 'c9', title: 'Import freezes at 90%', client: 'Willow & Wren', status: 'working', progress: 47, seed: 5, team: 't3', owner: 'p6', budget: 8800, summary: 'CSV imports with custom fields stall just before completion.' },
  { id: 'c10', title: 'Credit note missing', client: 'Skyline Air', status: 'waiting', minutes: 44, seed: 3, team: 't2', owner: 'p2', budget: 5400, late: true, summary: 'A refund was approved but no credit note was generated for the client.' },
  { id: 'c11', title: 'Permissions lost on upgrade', client: 'Parcelwise', status: 'waiting', minutes: 14, seed: 12, team: 't1', owner: 'p10', budget: 6900, summary: 'Custom roles revert to defaults after a plan upgrade.' },
  { id: 'c12', title: 'Dashboards load slowly', client: 'Mosaic Labs', status: 'waiting', minutes: 9, seed: 9, team: 't3', owner: 'p5', budget: 11200, summary: 'Analytics dashboards take over 20 seconds to render for large accounts.' },
  { id: 'c13', title: 'Bounced reset emails', client: 'Fernway Goods', status: 'resolved', seed: 14, team: 't1', owner: 'p4', budget: 3100, summary: 'Password reset emails were bouncing for one mail provider.' },
  { id: 'c14', title: 'Merged contact records', client: 'Brightfold', status: 'resolved', seed: 16, team: 't2', owner: 'p3', budget: 4200, summary: 'Duplicate contacts were merged incorrectly by the dedupe job.' },
];

export const columns = [
  { id: 'new', label: 'New' },
  { id: 'working', label: 'Working' },
  { id: 'waiting', label: 'Waiting on client' },
  { id: 'resolved', label: 'Resolved' },
];

export const drivers = {
  30: [
    { label: 'Billing questions', value: 44, color: 'var(--emerald)' },
    { label: 'Integration errors', value: 29, color: 'var(--coral)' },
    { label: 'Access & login', value: 18, color: 'var(--amber)' },
    { label: 'Everything else', value: 9, color: 'var(--ink-4)' },
  ],
  90: [
    { label: 'Billing questions', value: 38, color: 'var(--emerald)' },
    { label: 'Integration errors', value: 33, color: 'var(--coral)' },
    { label: 'Access & login', value: 21, color: 'var(--amber)' },
    { label: 'Everything else', value: 8, color: 'var(--ink-4)' },
  ],
};
export const driverTotals = { 30: 104, 90: 287 };

export const stages = [
  { id: 'intake', label: 'Intake', steps: ['Assign the case to an agent', 'Acknowledge the client'] },
  { id: 'diagnosis', label: 'Diagnosis', steps: ['Classify the issue', 'Set the severity', 'Measure the impact', 'Route to a resolver', 'Share a first estimate'] },
  { id: 'resolution', label: 'Resolution', steps: ['Map dependencies', 'Find the root cause', 'Estimate time to fix', 'Ship the fix', 'Confirm the fix with the client'] },
  { id: 'followup', label: 'Follow-up', steps: ['Close the request', 'Write the fix up', 'Update the client', 'Verify in production', 'Notify stakeholders', 'Send a satisfaction survey'] },
];

export const articles = [
  { id: 'a1', title: 'Reconciling payouts with your ledger', match: 92, status: 'Review', updated: 'Nov 11', owner: 'p3' },
  { id: 'a2', title: 'When refunds do not settle', match: 64, status: 'Draft', updated: 'Nov 18', owner: 'p2' },
  { id: 'a3', title: 'Seats, licences and proration', match: 61, status: 'Published', updated: 'Nov 04', owner: 'p2' },
  { id: 'a4', title: 'Roles after a plan upgrade', match: 33, status: 'Published', updated: 'Oct 21', owner: 'p5' },
];

// deterministic pseudo-random series
function series(n, seed, base, amp) {
  const out = [];
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 9301 + 49297) % 233280;
    const r = s / 233280;
    out.push(Math.max(1, Math.round(base + Math.sin(i / 2.1 + seed) * amp + (r - 0.5) * amp)));
  }
  return out;
}
export const flow = {
  14: { opened: series(14, 3, 13, 6), resolved: series(14, 5, 12.5, 5) },
  30: { opened: series(30, 7, 12, 7), resolved: series(30, 9, 12, 6) },
};
