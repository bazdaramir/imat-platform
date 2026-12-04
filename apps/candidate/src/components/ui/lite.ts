import {
  motionValue,
  useSpring,
  useTransform,
  type MotionValue,
  type SpringOptions,
} from 'framer-motion';
import { useEffect, useRef, type RefObject } from 'react';

/**
 * One window scroll position for the whole page. framer-motion's useScroll() re-measures the page height on every
 * scroll frame, once per hook (a forced layout each time); this reads only window.scrollY, which costs nothing.
 */
const scrollYValue = motionValue(0);
let listening = false;
function listen() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  scrollYValue.set(window.scrollY);
  window.addEventListener('scroll', () => scrollYValue.set(window.scrollY), { passive: true });
}
export function useWindowScrollY(): MotionValue<number> {
  listen();
  return scrollYValue;
}

/** 0 → 1 down the whole page; the page height is measured when it changes, not on every frame. */
export function usePageProgress(): MotionValue<number> {
  const scrollY = useWindowScrollY();
  const max = useRef(1);
  useEffect(() => {
    const measure = () => {
      max.current = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scrollY.set(window.scrollY);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [scrollY]);
  return useTransform(scrollY, (y) => Math.min(1, Math.max(0, y / max.current)));
}

/**
 * Scroll progress through a section, 0 → 1: from when its top reaches `startAt` of the screen height (1 = bottom edge)
 * to when its bottom reaches `endAt`. Same result as useScroll({ target, offset: ['start <startAt>', 'end <endAt>'] }),
 * but the section is measured once (and on resize) instead of on every scroll frame, which forced a layout each time.
 */
export function useSectionProgress(
  ref: RefObject<HTMLElement | null>,
  startAt: number,
  endAt: number,
): MotionValue<number> {
  const scrollY = useWindowScrollY();
  const box = useRef({ top: 0, height: 1, vh: 1 });
  useEffect(() => {
    const measure = () => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      box.current = { top: r.top + window.scrollY, height: r.height, vh: window.innerHeight };
      scrollY.set(window.scrollY); // re-derive with the new numbers
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [ref, scrollY]);
  return useTransform(scrollY, (y) => {
    const { top, height, vh } = box.current;
    const s0 = top - startAt * vh;
    const s1 = top + height - endAt * vh;
    return s1 <= s0 ? 1 : Math.min(1, Math.max(0, (y - s0) / (s1 - s0)));
  });
}

/**
 * Phones and touch screens: no pointer or scroll parallax, fewer particles, no springs on scroll-linked values.
 * Scrolling on a phone runs on the compositor; anything that recomputes styles in JavaScript on every scroll frame
 * competes with it, so these effects are dropped there (the picture and the layout stay the same).
 */
export const LITE =
  typeof window !== 'undefined' &&
  window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;

const useSpringed = (v: MotionValue<number>, o?: SpringOptions) => useSpring(v, o);
const useDirect = (v: MotionValue<number>) => v;
/** A spring-smoothed copy of a scroll value on desktop; the value itself on phones (no per-frame spring work). */
export const useSmoothScroll: (v: MotionValue<number>, o?: SpringOptions) => MotionValue<number> =
  LITE ? useDirect : useSpringed;
