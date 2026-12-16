// Shared labels for leads, the inbox and channels.
export const STAGES = [
  { id: 'NEW', label: 'New' },
  { id: 'CONTACTED', label: 'Contacted' },
  { id: 'QUALIFIED', label: 'Qualified' },
  { id: 'QUOTE', label: 'Quote sent' },
  { id: 'WON', label: 'Won' },
  { id: 'LOST', label: 'Lost' },
];
export const stageLabel = (id) => STAGES.find((s) => s.id === id)?.label || id;

// colour per channel: tokens only, so both themes work
export const CHANNELS = {
  WHATSAPP: { label: 'WhatsApp', short: 'WA', color: 'var(--emerald)' },
  CALL: { label: 'Call', short: 'Call', color: 'var(--ink-2)' },
  SMS: { label: 'SMS', short: 'SMS', color: 'var(--amber)' },
  EMAIL: { label: 'Email', short: 'Mail', color: '#4a6fa5' },
  INSTAGRAM: { label: 'Instagram', short: 'IG', color: '#c2477a' },
  FACEBOOK: { label: 'Facebook', short: 'FB', color: '#3f63b5' },
  WEB: { label: 'Website', short: 'Web', color: 'var(--coral)' },
  MANUAL: { label: 'Added by hand', short: 'Added', color: 'var(--ink-4)' },
  IMPORT: { label: 'Imported', short: 'Import', color: 'var(--ink-4)' },
  NOTE: { label: 'Note', short: 'Note', color: 'var(--amber)' },
};
export const channelLabel = (c) => CHANNELS[c]?.label || c;
export const SOURCE_OPTIONS = ['MANUAL', 'WHATSAPP', 'CALL', 'SMS', 'EMAIL', 'INSTAGRAM', 'FACEBOOK', 'WEB'].map((v) => ({ value: v, label: CHANNELS[v].label }));

export const phoneText = (p) => (p ? (p.length === 12 && p.startsWith('91') ? `+91 ${p.slice(2, 7)} ${p.slice(7)}` : '+' + p) : '');
// ₹45k, ₹1.2L, ₹3.4Cr: short Indian amounts for cards
export const shortMoney = (n) => {
  const v = Number(n || 0);
  if (v >= 1e7) return '₹' + +(v / 1e7).toFixed(1) + 'Cr';
  if (v >= 1e5) return '₹' + +(v / 1e5).toFixed(1) + 'L';
  if (v >= 1e3) return '₹' + +(v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'k';
  return '₹' + v;
};
export const leadSeed = (l) => (l.id * 7 + 3) % 997;

export function ChannelTag({ ch, small }) {
  const c = CHANNELS[ch] || { label: ch, color: 'var(--ink-4)' };
  return <span className={`ch-tag ${small ? 'sm' : ''}`}><i style={{ background: c.color }} />{small ? c.short : c.label}</span>;
}
