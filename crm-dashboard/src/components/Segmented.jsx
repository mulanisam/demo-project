import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { reduced } from './motion.jsx';

/** Pill toggle with a dark indicator that glides (with a little stretch) between options. */
export default function Segmented({ options, value, onChange, className = '', label }) {
  const wrap = useRef(null);
  const ind = useRef(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    const place = (animate) => {
      const btn = wrap.current?.querySelector(`[data-v="${CSS.escape(String(value))}"]`);
      if (!btn) { gsap.to(ind.current, { opacity: 0, duration: 0.25 }); return; }
      const to = { x: btn.offsetLeft, width: btn.offsetWidth, opacity: 1 };
      if (!animate || reduced()) { gsap.set(ind.current, to); return; }
      gsap.timeline()
        .to(ind.current, { scaleY: 0.86, duration: 0.15, ease: 'power2.out' })
        .to(ind.current, { ...to, duration: 0.6, ease: 'expo.out' }, 0)
        .to(ind.current, { scaleY: 1, duration: 0.45, ease: 'back.out(3)' }, 0.15);
    };
    place(!first.current);
    first.current = false;
    const ro = new ResizeObserver(() => place(false));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, [value]);
  return (
    <div ref={wrap} className={`seg ${className}`} role="group" aria-label={label}>
      <span ref={ind} className="seg-ind" />
      {options.map((o) => (
        <button key={o.value} data-v={o.value} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
