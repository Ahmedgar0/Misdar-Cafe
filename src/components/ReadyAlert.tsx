import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { knock } from '../lib/knock';
import type { Order } from '../lib/types';
import { Icon } from './ui';

const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const key = (id: string) => 'misdar.alert.' + id;
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** «نبّهني عند الجاهزية»: طرق واهتزاز والصفحة مفتوحة، وإشعار يصل والجوال مقفل حيث يدعمه الجهاز */
export function ReadyAlert({ order, token }: { order: Order; token: string }) {
  const [state, setState] = useState<'off' | 'busy' | 'page' | 'push'>(() => {
    try { return (sessionStorage.getItem(key(order.id)) as 'page' | 'push' | null) ?? 'off'; } catch { return 'off'; }
  });
  const prev = useRef(order.status);
  useEffect(() => {
    if (prev.current !== 'ready' && order.status === 'ready') {
      knock();
      window.setTimeout(() => knock(), 900);
      navigator.vibrate?.([220, 120, 220]);
    }
    prev.current = order.status;
  }, [order.status]);

  const on = async () => {
    knock(0.8);
    setState('busy');
    let got: 'page' | 'push' = 'page';
    try {
      if (canPush() && await Notification.requestPermission() === 'granted') {
        const { key: pub } = await api.push<{ key: string }>({ action: 'key' });
        await navigator.serviceWorker.register('/sw.js');
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription() ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(pub) });
        await api.push({ action: 'subscribe', token, orderId: order.id, endpoint: sub.endpoint });
        got = 'push';
      }
    } catch { /* يبقى التنبيه داخل الصفحة */ }
    setState(got);
    try { sessionStorage.setItem(key(order.id), got); } catch { /* نتجاهل */ }
  };

  if (!['held', 'new', 'preparing'].includes(order.status)) return null;
  if (state === 'push') return <div className="alert-row on" role="status"><Icon name="check" size={20} /><span><b>سننبّهك حين يجهز</b><span>يصلك إشعار ولو أقفلت جوالك.</span></span></div>;
  if (state === 'page') return (
    <div className="alert-row on" role="status"><Icon name="check" size={20} /><span><b>أبقِ هذه الصفحة مفتوحة</b><span>{ios() && !canPush()
      ? 'تسمع طرقتين حين يجهز طلبك. ليصلك إشعار والجوال مقفل: زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية»، وافتح الموقع منها.'
      : 'تسمع طرقتين حين يجهز طلبك.'}</span></span></div>
  );
  return <button type="button" className="alert-row" disabled={state === 'busy'} onClick={() => void on()}><Icon name="bell" size={20} /><span><b>نبّهني حين يجهز</b><span>صوت واهتزاز، وإشعار على جوالك</span></span></button>;
}
