const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' };
const I = (d, s = 18) => (props) => (
  <svg width={props.size || s} height={props.size || s} viewBox="0 0 24 24" aria-hidden="true" {...P}>{d}</svg>
);
export const Search = I(<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>);
export const Bell = I(<><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15Z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></>);
export const Plus = I(<path d="M12 5v14M5 12h14" />);
export const ChevronLeft = I(<path d="m14.5 6-6 6 6 6" />);
export const ChevronDown = I(<path d="m6 9.5 6 6 6-6" />, 16);
export const Flow = I(<><circle cx="6" cy="6" r="2.2" /><circle cx="18" cy="18" r="2.2" /><path d="M8.2 6H15a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h6.8" /></>);
export const Download = I(<><path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5" /><path d="M5 20h14" /></>);
export const Keyboard = I(<><rect x="3" y="6" width="18" height="12" rx="3" /><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8" /></>);
export const Moon = I(<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z" />, 16);
export const Sun = I(<><circle cx="12" cy="12" r="3.5" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></>, 16);
export const Dots = I(<path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth="2.6" />);
export const Clock = I(<><circle cx="12" cy="12" r="8" /><path d="M12 8v4l2.5 2" /></>);
export const Checks = I(<path d="m3 12.5 3.5 3.5L13 9.5M11 15.5l.5.5L18 9.5" />);
export const Check = I(<path d="m6 12.5 4 4L18 8.5" strokeWidth="2" />, 16);
export const Share = I(<><path d="M12 15V4m-4 4 4-4 4 4" /><path d="M6 12v6a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-6" /></>);
export const Pencil = I(<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" />, 16);
export const Star = (p) => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...P} fill={p.filled ? 'currentColor' : 'none'}>
    <path d="m12 3.8 2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8Z" />
  </svg>
);
export const Logo = () => (
  <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
    <rect x="3" y="3" width="26" height="26" rx="9" fill="currentColor" />
    <path d="M10 16.5c2.5 3.2 9.5 3.2 12 0" stroke="var(--bg)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    <circle cx="12" cy="12" r="1.8" fill="var(--emerald)" /><circle cx="20" cy="12" r="1.8" fill="var(--coral)" />
  </svg>
);
export const Chat = I(<><path d="M5 18.5V7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H8.5L5 18.5Z" /><path d="M9 9.5h6M9 12.5h4" /></>);
export const Phone = I(<path d="M7 4h3l1.5 4-2 1.5a10 10 0 0 0 5 5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 5 6a2 2 0 0 1 2-2Z" />);
export const Send = I(<path d="M4.5 12 19.5 5l-4 14-3.5-5.5L4.5 12Zm7.5 1.5 7.5-8.5" />);
