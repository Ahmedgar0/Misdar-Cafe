import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { knock } from '../lib/knock';
import type { Alerts, StaffMe } from '../lib/types';
import { rpc } from './shared';

const KEY = 'misdar.sound';
/** يتابع ما يحتاج انتباه الموظف، ويطرق عند كل جديد يخص دوره */
export function useAlerts(me: StaffMe | null | undefined) {
  const [a, setA] = useState<Alerts | null>(null);
  const [sound, setSoundState] = useState(() => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } });
  const on = useRef(sound);
  on.current = sound;
  const prev = useRef<Alerts | null>(null);
  useEffect(() => {
    if (!me) return;
    prev.current = null;
    const load = () => rpc<Alerts>('staff_alerts').then((n) => {
      const p = prev.current;
      prev.current = n;
      setA(n);
      if (!p || !on.current) return;
      const order = !!n.lastOrder && (!p.lastOrder || n.lastOrder > p.lastOrder);
      const counter = me.role !== 'barista' && (n.pending > p.pending || n.bills > p.bills);
      if (order || counter || n.calls > p.calls) knock();
    }).catch(() => {});
    void load();
    return api.staff.subscribe(load);
  }, [me]);
  const setSound = (v: boolean) => {
    setSoundState(v);
    if (v) knock();
    try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* نتجاهل */ }
  };
  return { alerts: a, sound, setSound };
}
