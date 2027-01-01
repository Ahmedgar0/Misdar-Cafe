import type { SupabaseClient } from '@supabase/supabase-js';
import type { Transport } from './api';
import { OrderError } from './pricing';
import type { Order, StaffMe } from './types';

/** العميل يستدعي دوال القاعدة بطلب مباشر، ومكتبة Supabase تُحمَّل للموظفين فقط فتفتح القائمة أسرع */
export function createSupabaseTransport(url: string, anonKey: string): Transport {
  let lib: Promise<SupabaseClient> | null = null;
  const staff = () => (lib ??= import('@supabase/supabase-js').then((m) => m.createClient(url, anonKey)).catch((e) => { lib = null; throw e; }));

  const post = async <T>(to: string, body: object, headers: Record<string, string> = {}): Promise<T> => {
    const res = await fetch(to, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }).catch((e) => { throw new OrderError(String(e)); });
    const out = await res.json().catch(() => null);
    if (!res.ok) throw new OrderError(out?.message ?? out?.error ?? 'SERVER');
    return out as T;
  };

  const me = async (): Promise<StaffMe | null> => {
    const { data, error } = await (await staff()).rpc('staff_me');
    if (error) throw new OrderError(error.message);
    return (data as StaffMe | null) ?? null;
  };

  return {
    mode: 'supabase',

    async rpc<T>(fn: string, args: Record<string, unknown>, asStaff: boolean) {
      if (!asStaff) return post<T>(`${url}/rest/v1/rpc/${fn}`, args, { apikey: anonKey, authorization: 'Bearer ' + anonKey });
      const { data, error } = await (await staff()).rpc(fn, args);
      if (error) throw new OrderError(error.message);
      return data as T;
    },

    async staffSession() {
      const { data } = await (await staff()).auth.getSession();
      return data.session ? me() : null;
    },
    async staffLogin(email, password) {
      const sb = await staff();
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw new OrderError('BAD_LOGIN');
      const m = await me();
      if (!m) {
        await sb.auth.signOut();
        throw new OrderError('NOT_STAFF');
      }
      return m;
    },
    async staffLogout() {
      await (await staff()).auth.signOut();
    },

    async fn<T>(name: string, body: object) {
      const { data } = await (await staff()).auth.getSession();
      return post<T>('/api/' + name, body, { authorization: 'Bearer ' + (data.session?.access_token ?? '') });
    },
    publicFn: (name, body) => post('/api/' + name, body),

    async confirmPayment(token, orderId, paymentId) {
      return (await post<{ order: Order }>('/api/confirm-payment', { token, orderId, paymentId })).order;
    },

    subscribe(cb) {
      let off = () => {};
      let dead = false;
      void staff().then((sb) => {
        if (dead) return;
        const channel = sb
          .channel('staff-live-' + Math.random().toString(36).slice(2))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, cb)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'waiter_calls' }, cb)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'tabs' }, cb)
          .subscribe();
        off = () => void sb.removeChannel(channel);
      });
      const timer = window.setInterval(cb, 20000);
      return () => {
        dead = true;
        window.clearInterval(timer);
        off();
      };
    },
  };
}
