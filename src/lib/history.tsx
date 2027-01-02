import { useCallback, useLayoutEffect } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';

/** ما فُتح من صفحات بترتيبه، وأين توقف التمرير في كل منها */
const KEY = 'misdar.trail';
interface Trail { paths: string[]; scroll: Record<string, number> }
const read = (): Trail => {
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? '') as Trail; } catch { return { paths: [], scroll: {} }; }
};
const trail: Trail = typeof window === 'undefined' ? { paths: [], scroll: {} } : read();
const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify(trail)); } catch { /* التخزين غير متاح */ } };
const index = (): number => (window.history.state as { idx?: number } | null)?.idx ?? 0;

/** صفحات عابرة لا يُرجع إليها */
const PASSING = /^\/(login|pay|t)(\/|$)/;

/** كم خطوة إلى الوراء لنبلغ صفحة مختلفة. null = لا صفحة سابقة داخل الموقع */
export function stepsBack(paths: string[], at: number, here: string): number | null {
  for (let k = at - 1; k >= 0; k--) {
    const p = paths[k];
    if (!p) return null;
    if (p !== here && !PASSING.test(p)) return k - at;
  }
  return null;
}

/** رجوع حقيقي: إلى الصفحة التي جاء منها العميل، وإلا فإلى الصفحة الأم */
export function useBack(fallback: string): () => void {
  const nav = useNavigate();
  const { pathname } = useLocation();
  return useCallback(() => {
    const n = stepsBack(trail.paths, index(), pathname);
    if (n == null) nav(fallback, { replace: true }); else nav(n);
  }, [nav, pathname, fallback]);
}

/** هل سيعود التمرير إلى موضع محفوظ؟ تسألها الصفحات التي تقفز من نفسها عند الفتح */
let restoring = '';
export const isRestoring = (key: string): boolean => restoring === key;

/** الصفحة الجديدة تبدأ من أعلاها، والرجوع يعيد العميل إلى حيث كان */
export function ScrollKeeper() {
  const { pathname, key } = useLocation();
  const type = useNavigationType();
  useLayoutEffect(() => {
    try { window.history.scrollRestoration = 'manual'; } catch { /* متصفح قديم */ }
    window.addEventListener('pagehide', keep);
    return () => window.removeEventListener('pagehide', keep);
  }, []);
  useLayoutEffect(() => {
    if (pathname.startsWith('/admin')) return;
    const at = index(), same = trail.paths[at] === pathname && type === 'REPLACE';
    trail.paths.length = Math.max(trail.paths.length, at);
    trail.paths[at] = pathname;
    if (type === 'PUSH') trail.paths.length = at + 1;
    const y = type === 'POP' ? trail.scroll[key] : undefined;
    let raf = 0;
    if (y) {
      // المحتوى قد يصل بعد لحظة، فننتظر حتى يطول بما يكفي
      restoring = key;
      const until = Date.now() + 1500;
      const go = () => {
        window.scrollTo(0, y);
        if (Math.abs(window.scrollY - y) > 2 && Date.now() < until) raf = requestAnimationFrame(go);
        else restoring = '';
      };
      go();
      if (Math.abs(window.scrollY - y) <= 2) { restoring = key; raf = requestAnimationFrame(() => { window.scrollTo(0, y); restoring = ''; }); }
    } else if (!same) window.scrollTo(0, 0);
    const stop = () => { cancelAnimationFrame(raf); restoring = ''; };
    const save = () => { if (restoring !== key) trail.scroll[key] = window.scrollY; };
    window.addEventListener('scroll', save, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('wheel', stop, { passive: true });
    return () => { stop(); window.removeEventListener('scroll', save); window.removeEventListener('touchstart', stop); window.removeEventListener('wheel', stop); };
  }, [pathname, key, type]);
  return null;
}
