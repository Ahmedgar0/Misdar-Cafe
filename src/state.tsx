import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from './lib/api';
import { describeCartLine } from './lib/format';
import { errorText } from './lib/pricing';
import type { CartLine, LedgerEntry, Loyalty, Menu, Profile, Service, Session } from './lib/types';

/** جلسة الطاولة تنتهي بعد أربع ساعات، فلا يطلب أحد إلى طاولة غادرها */
const TABLE_TTL = 4 * 3600 * 1000;
/** يتغير مع شكل القائمة حتى لا تُقرأ نسخة قديمة */
const MENU_KEY = 'misdar.menu.8';
const DEFAULT_SERVICE: Service = { type: 'takeaway', table: null, tableSource: null, later: false, pickup: 'now' };

function load<T>(store: Storage | undefined, key: string, fallback: T): T {
  try {
    const raw = store?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(store: Storage | undefined, key: string, value: unknown): void {
  try {
    if (value === null) store?.removeItem(key);
    else store?.setItem(key, JSON.stringify(value));
  } catch { /* التخزين غير متاح */ }
}
const local = typeof window !== 'undefined' ? window.localStorage : undefined;
const sessionStore = typeof window !== 'undefined' ? window.sessionStorage : undefined;

interface AppState {
  menu: Menu | null;
  menuError: string;
  reloadMenu: () => Promise<void>;
  /** أصناف نفدت فحُذفت من السلة، لتُذكر بأسمائها */
  dropped: string[];
  clearDropped: () => void;
  session: Session | null;
  setSession: (s: Session | null) => void;
  loyalty: Loyalty | null;
  history: LedgerEntry[];
  profile: Profile | null;
  refreshMe: () => Promise<void>;
  service: Service;
  setService: (p: Partial<Service>) => void;
  cart: CartLine[];
  addLines: (lines: Omit<CartLine, 'key'>[]) => void;
  removeLine: (key: string) => void;
  setQty: (key: string, qty: number) => void;
  leaveTable: () => void;
  clearCart: () => void;
  /** خروج بطلب العميل: لا يبقى من حسابه ولا من سلته شيء على الجهاز */
  logout: () => void;
  lastOrderId: string | null;
  setLastOrderId: (id: string | null) => void;
  /** حساب الطاولة المفتوح على هذا الجوال */
  tab: { token: string; table: number | null } | null;
  setTab: (t: { token: string; table: number | null } | null) => void;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  // آخر قائمة رآها العميل تظهر فوراً ثم تُحدَّث. لوحة التحكم تنتظر النسخة الحية دائماً
  const [menu, setMenu] = useState<Menu | null>(() => {
    const c = window.location.pathname.startsWith('/admin') ? null : load<{ at: number; menu: Menu } | null>(local, MENU_KEY, null);
    return c && Date.now() - c.at < 24 * 3600 * 1000 ? c.menu : null;
  });
  const fresh = useRef(false);
  const [menuError, setMenuError] = useState('');
  const loaded = useRef(!!menu);
  const [session, setSessionState] = useState<Session | null>(() => load(local, 'misdar.session', null));
  const [loyalty, setLoyalty] = useState<Loyalty | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [history, setHistory] = useState<LedgerEntry[]>([]);
  const [service, setServiceState] = useState<Service>(() => {
    const s = load(sessionStore, 'misdar.service', DEFAULT_SERVICE);
    return s.table != null && Date.now() - (s.tableAt ?? 0) > TABLE_TTL ? DEFAULT_SERVICE : s;
  });
  const [dropped, setDropped] = useState<string[]>([]);
  const clearDropped = useCallback(() => setDropped([]), []);
  const [cart, setCart] = useState<CartLine[]>(() => load(local, 'misdar.cart', []));
  const [lastOrderId, setLastOrderIdState] = useState<string | null>(() => load(local, 'misdar.lastOrder', null));

  const [tab, setTabState] = useState<AppState['tab']>(() => load(local, 'misdar.tab', null));
  const setTab = useCallback((t: AppState['tab']) => { setTabState(t); save(local, 'misdar.tab', t); }, []);

  const reloadMenu = useCallback(async () => {
    try {
      const m = await api.getMenu();
      // لا إعادة رسم ما لم يتغير شيء
      setMenu((prev) => (prev && JSON.stringify(prev) === JSON.stringify(m) ? prev : m));
      setMenuError('');
      loaded.current = true;
      fresh.current = true;
      save(local, MENU_KEY, { at: Date.now(), menu: m });
    } catch (e) {
      // انقطاع عابر لا يخفي قائمة ظاهرة
      if (!loaded.current) setMenuError(errorText(e));
    }
  }, []);
  // القائمة تتحدث وحدها: كل دقيقة، وعند العودة إلى الصفحة
  useEffect(() => {
    void reloadMenu();
    const tick = () => { if (document.visibilityState === 'visible') void reloadMenu(); };
    const h = window.setInterval(tick, 60000);
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearInterval(h); document.removeEventListener('visibilitychange', tick); };
  }, [reloadMenu]);

  const setSession = useCallback((s: Session | null) => {
    setSessionState(s);
    save(local, 'misdar.session', s);
    if (!s) {
      setLoyalty(null);
      setProfile(null);
      setHistory([]);
    }
  }, []);

  const refreshMe = useCallback(async () => {
    if (!session) return;
    try {
      const me = await api.me(session.token);
      setLoyalty(me.loyalty);
      setProfile(me.profile);
      setHistory(me.history);
    } catch (e) {
      // جلسة منتهية: نخرج المستخدم بهدوء
      if (String(e instanceof Error ? e.message : e).includes('AUTH')) setSession(null);
    }
  }, [session, setSession]);
  useEffect(() => { void refreshMe(); }, [refreshMe]);

  const setService = useCallback((p: Partial<Service>) => {
    setServiceState((prev) => {
      const next = { ...prev, ...p, ...(p.table != null ? { tableAt: Date.now() } : {}) };
      save(sessionStore, 'misdar.service', next);
      return next;
    });
  }, []);

  const leaveTable = useCallback(() => setService(DEFAULT_SERVICE), [setService]);

  const updateCart = useCallback((fn: (c: CartLine[]) => CartLine[]) => {
    setCart((prev) => {
      const next = fn(prev);
      save(local, 'misdar.cart', next);
      return next;
    });
  }, []);
  const addLines = useCallback((lines: Omit<CartLine, 'key'>[]) => {
    updateCart((c) => [...c, ...lines.map((l) => ({ ...l, key: Math.random().toString(36).slice(2) + Date.now().toString(36) }))]);
  }, [updateCart]);
  const removeLine = useCallback((key: string) => updateCart((c) => c.filter((l) => l.key !== key)), [updateCart]);
  const setQty = useCallback((key: string, qty: number) => updateCart((c) => c.map((l) => (l.key === key ? { ...l, qty: Math.max(1, Math.min(50, qty)) } : l))), [updateCart]);
  const clearCart = useCallback(() => updateCart(() => []), [updateCart]);
  const logout = useCallback(() => {
    setSession(null);
    updateCart(() => []);
    setDropped([]);
    setLastOrderIdState(null);
    save(local, 'misdar.lastOrder', null);
  }, [setSession, updateCart]);
  // صنف نفد أو حُذف أو أُلغي حجمه: يخرج من السلة ويُخبَر العميل باسمه
  useEffect(() => {
    if (!menu || !fresh.current) return;
    const bad = cart.filter((l) => !describeCartLine(menu, l));
    if (!bad.length) return;
    setDropped((d) => [...new Set([...d, ...bad.map((l) => menu.items.find((i) => i.id === l.itemId)?.name ?? 'صنف لم يعد في القائمة')])]);
    updateCart((c) => c.filter((l) => !bad.some((b) => b.key === l.key)));
  }, [menu, cart, updateCart]);

  const setLastOrderId = useCallback((id: string | null) => {
    setLastOrderIdState(id);
    save(local, 'misdar.lastOrder', id);
  }, []);

  const value = useMemo<AppState>(() => ({
    menu, menuError, reloadMenu, session, setSession, loyalty, history, profile, refreshMe, service, setService,
    cart, addLines, removeLine, setQty, clearCart, logout, dropped, clearDropped, leaveTable, lastOrderId, setLastOrderId, tab, setTab,
  }), [menu, menuError, reloadMenu, session, setSession, loyalty, history, profile, refreshMe, service, setService,
    cart, addLines, removeLine, setQty, clearCart, logout, dropped, clearDropped, leaveTable, lastOrderId, setLastOrderId, tab, setTab]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('AppProvider مفقود');
  return v;
}
