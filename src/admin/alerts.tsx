import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import type { Alerts, StaffMe } from '../lib/types';
import { rpc } from './shared';

const KEY = 'misdar.sound';
let ctx: AudioContext | null = null;

/** طرقتان على خشب: صوت طبيعي قصير بلا نغمة */
export function knock() {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    [0, 0.17].forEach((at) => {
      const c = ctx!;
      const len = Math.floor(c.sampleRate * 0.09);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.12));
      const src = c.createBufferSource();
      const f = c.createBiquadFilter();
      const g = c.createGain();
      src.buffer = buf; f.type = 'lowpass'; f.frequency.value = 520; f.Q.value = 2; g.gain.value = 3.2;
      src.connect(f).connect(g).connect(c.destination);
      src.start(c.currentTime + at);
    });
  } catch { /* الصوت غير متاح */ }
}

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
