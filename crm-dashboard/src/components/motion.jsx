import { useLayoutEffect, useEffect, useRef } from 'react';
import gsap from 'gsap';

export const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const EASE = 'expo.out';

/** Staggered entrance for every `.reveal` inside the scope when deps change. */
export function useReveal(deps = []) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ctx = gsap.context(() => {
      if (reduced()) return;
      gsap.from('.reveal', { opacity: 0, y: 26, scale: 0.985, duration: 0.9, ease: EASE, stagger: 0.07, clearProps: 'transform,opacity' });
    }, ref);
    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

/** Animated number. */
export function CountUp({ value, decimals = 0, suffix = '', duration = 1.4, delay = 0.15 }) {
  const ref = useRef(null);
  const last = useRef(0);
  useEffect(() => {
    const el = ref.current;
    const obj = { v: last.current };
    const fmt = (v) => v.toFixed(decimals) + suffix;
    if (reduced()) { el.textContent = fmt(value); last.current = value; return; }
    const t = gsap.to(obj, {
      v: value, duration, delay, ease: 'power3.out',
      onUpdate: () => { el.textContent = fmt(obj.v); },
      onComplete: () => { last.current = value; },
    });
    return () => { t.kill(); last.current = obj.v; };
  }, [value, decimals, suffix, duration, delay]);
  return <span ref={ref}>{(0).toFixed(decimals) + suffix}</span>;
}

/** Tween a bar's width from its current value to pct. */
export function Bar({ pct, color, delay = 0.2, className = 'track' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (reduced()) { ref.current.style.width = pct + '%'; return; }
    const t = gsap.to(ref.current, { width: pct + '%', duration: 1.2, delay, ease: EASE });
    return () => t.kill();
  }, [pct, delay]);
  return <div className={className}><i ref={ref} style={{ background: color }} /></div>;
}
