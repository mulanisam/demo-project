// Small generated illustrated avatars (original, deterministic by seed).
const skins = ['#f3d2b3', '#e8b68f', '#c98b5e', '#9c6440', '#6e4428', '#f0c7a0'];
const hairs = ['#1d1a17', '#3b2416', '#6b3e1f', '#b5733a', '#d8b06a', '#2b2b33'];
const bgs = ['#cfe6dc', '#f5d9cf', '#f3e2bd', '#dfe3ea', '#e3dcef', '#d6e9e2'];
const shirts = ['#18805f', '#e05a40', '#e2a229', '#2e4f6b', '#7a5aa6', '#3c4843'];

export default function Avatar({ seed = 0, size = 40, ring = false, title }) {
  const s = Math.abs(seed);
  const skin = skins[s % skins.length];
  const hair = hairs[(s * 7 + 3) % hairs.length];
  const bg = bgs[(s * 5 + 1) % bgs.length];
  const shirt = shirts[(s * 3 + 2) % shirts.length];
  const style = s % 5;
  const glasses = s % 4 === 1;
  const beard = s % 6 === 2;
  const svg = (
    <svg className="av" width={size} height={size} viewBox="0 0 64 64" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <circle cx="32" cy="32" r="32" fill={bg} />
      <clipPath id={`c${s}`}><circle cx="32" cy="32" r="32" /></clipPath>
      <g clipPath={`url(#c${s})`}>
        {style === 3 && <path d="M14 34c0-14 8-22 18-22s18 8 18 22v18H14Z" fill={hair} />}
        <path d="M12 66c0-12 9-18 20-18s20 6 20 18Z" fill={shirt} />
        <rect x="27" y="38" width="10" height="12" rx="4" fill={skin} />
        <ellipse cx="32" cy="30" rx="12" ry="13.5" fill={skin} />
        {style === 0 && <path d="M19.5 27c0-9 5.5-13.5 12.5-13.5S44.5 18 44.5 27c-3-4-7-5.5-12.5-5.5S22.5 23 19.5 27Z" fill={hair} />}
        {style === 1 && <><circle cx="32" cy="12.5" r="5" fill={hair} /><path d="M19.5 28c0-9 5.5-13 12.5-13s12.5 4 12.5 13c-4-5-8-6-12.5-6s-8.5 1-12.5 6Z" fill={hair} /></>}
        {style === 2 && <g fill={hair}>{[...Array(9)].map((_, i) => <circle key={i} cx={20 + i * 3} cy={19 + Math.abs(4 - i) * 1.4} r="4.2" />)}</g>}
        {style === 3 && <path d="M20 26c1-8 6-11.5 12-11.5S43 18 44 26c-5-2-8-6-12-6s-7 4-12 6Z" fill={hair} />}
        {style === 4 && <path d="M21 24c1.5-6 6-9 11-9s9.5 3 11 9c-3-2-7-3-11-3s-8 1-11 3Z" fill={hair} />}
        {beard && <path d="M21.5 32c1 9 5 12.5 10.5 12.5S41.5 41 42.5 32c-2 4-6 5-10.5 5s-8.5-1-10.5-5Z" fill={hair} />}
        <circle cx="27.5" cy="30" r="1.5" fill="#1c1a19" /><circle cx="36.5" cy="30" r="1.5" fill="#1c1a19" />
        {glasses && <g fill="none" stroke="#1c1a19" strokeWidth="1.2"><circle cx="27.5" cy="30" r="3.6" /><circle cx="36.5" cy="30" r="3.6" /><path d="M31.1 30h1.8" /></g>}
        <path d="M28.5 35.5c2 1.8 5 1.8 7 0" stroke="#1c1a19" strokeWidth="1.3" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  );
  return ring ? <span className="av-ring" style={{ display: 'inline-block', lineHeight: 0 }}>{svg}</span> : svg;
}
