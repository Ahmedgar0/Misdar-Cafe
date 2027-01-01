// طبقة البيانات: كل العمليات دوال في قاعدة البيانات (RPC) تُستدعى بالطريقة نفسها في الإنتاج والوضع التجريبي.
// الإنتاج: Supabase. الوضع التجريبي: قاعدة Postgres نفسها (PGlite) داخل المتصفح بالملفين ذاتهما.
import { OrderError } from './pricing';
import type { GuestTab, LedgerEntry, Loyalty, Menu, Order, Profile, OrderInput, CartLine, Invoice, Session, StaffMe } from './types';

export interface Transport {
  mode: 'demo' | 'supabase';
  rpc<T>(fn: string, args: Record<string, unknown>, asStaff: boolean): Promise<T>;
  staffSession(): Promise<StaffMe | null>;
  staffLogin(email: string, password: string): Promise<StaffMe>;
  staffLogout(): Promise<void>;
  /** دالة خادم (Netlify) بجلسة الموظف */
  fn<T>(name: string, body: object): Promise<T>;
  /** دالة خادم يستدعيها العميل دون جلسة موظف */
  publicFn<T>(name: string, body: object): Promise<T>;
  confirmPayment(token: string, orderId: string, paymentId: string): Promise<Order>;
  subscribe(cb: () => void): () => void;
  /** حسابات الدخول التجريبية (الوضع التجريبي فقط) */
  demoAccounts?: { email: string; name: string; role: string }[];
}

let transport: Promise<Transport> | null = null;
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const mode: 'demo' | 'supabase' = url && key ? 'supabase' : 'demo';

function t(): Promise<Transport> {
  if (!transport) {
    transport = mode === 'supabase'
      ? import('./api.supabase').then((m) => m.createSupabaseTransport(url!, key!))
      : import('./api.demo').then((m) => m.createDemoTransport());
  }
  return transport;
}

const anon = async <T>(fn: string, args: Record<string, unknown> = {}) => (await t()).rpc<T>(fn, args, false);

export const api = {
  mode,
  ready: () => t(),

  // ─── العميل ───
  getMenu: () => anon<Menu>('get_menu'),
  itemImage: (id: string) => anon<{ mime: string; data: string } | null>('get_item_image', { p_id: id }),
  siteImage: () => anon<{ mime: string; data: string } | null>('get_site_image'),
  tableState: (table: number) => anon<{ open: boolean }>('table_state', { p_table: table }),
  loginMode: () => anon<'test' | 'sms'>('login_mode'),
  sendCode: async (phone: string) => (await t()).publicFn<{ ok: true }>('send-code', { phone }),
  login: async (phone: string, code: string) => {
    const r = await anon<Session & { error?: string }>('login_with_phone', { p_phone: phone, p_code: code });
    if (r.error) throw new OrderError(r.error);
    return r;
  },
  me: (token: string) => anon<{ loyalty: Loyalty; profile: Profile; history: LedgerEntry[] }>('customer_me', { p_token: token }),
  saveProfile: (token: string, p: { name: string; birthMonth: number | null; birthDay: number | null }) => anon<void>('save_profile', { p_token: token, p }),
  placeOrder: (token: string, input: OrderInput) => anon<Order>('place_order', { p_token: token, p_input: input }),
  getOrder: (token: string, id: string) => anon<Order>('get_order', { p_token: token, p_id: id }),
  myOrders: (token: string) => anon<Order[]>('my_orders', { p_token: token }),
  markArrived: (token: string, id: string, table: number | null) => anon<Order>('mark_arrived', { p_token: token, p_id: id, p_table: table }),
  cancelOrder: (token: string, id: string) => anon<Order>('cancel_my_order', { p_token: token, p_id: id }),
  cancelRound: (tab: string, round: string) => anon<GuestTab>('cancel_my_round', { p_tab: tab, p_round: round }),
  // ─── حساب الطاولة: دون تسجيل دخول ───
  placeTableOrder: (table: number, lines: Omit<CartLine, 'key'>[], token: string | null) =>
    anon<GuestTab>('place_table_order', { p_table: table, p_lines: lines, p_token: token }),
  getTab: (tab: string) => anon<GuestTab>('get_tab', { p_tab: tab }),
  requestBill: (tab: string) => anon<GuestTab>('request_bill', { p_tab: tab }),
  linkTab: (tab: string, token: string) => anon<GuestTab>('link_tab', { p_tab: tab, p_token: token }),
  sendFeedback: (p: { rating: number | null; body: string; phone: string; table: number | null }, token: string | null) => anon<void>('submit_feedback', { p, p_token: token }),
  callWaiter: (table: number) => anon<void>('call_waiter', { p_table: table }),
  push: async <T>(body: object) => (await t()).publicFn<T>('push', body),
  getInvoice: (id: string) => anon<Invoice | null>('get_invoice', { p_id: id }),
  confirmPayment: async (token: string, orderId: string, paymentId: string) => (await t()).confirmPayment(token, orderId, paymentId),

  // ─── الموظفون ───
  staff: {
    session: async () => (await t()).staffSession(),
    login: async (email: string, password: string) => (await t()).staffLogin(email, password),
    logout: async () => (await t()).staffLogout(),
    rpc: async <T>(fn: string, args: Record<string, unknown> = {}) => (await t()).rpc<T>(fn, args, true),
    fn: async <T>(name: string, body: object) => (await t()).fn<T>(name, body),
    subscribe: (cb: () => void) => {
      let off: (() => void) | null = null;
      let dead = false;
      void t().then((x) => { if (!dead) off = x.subscribe(cb); });
      return () => { dead = true; off?.(); };
    },
  },
};

export function demoOnly(): never {
  throw new OrderError('DEMO_ONLY');
}

export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2);
