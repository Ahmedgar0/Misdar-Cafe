import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { dayText, riyadhDay } from '../lib/format';
import type { Settings } from '../lib/types';
import { Logo } from './Logo';
import { Waves } from './ui';

/** رابط صورة المقهى: من الخادم، وفي الوضع التجريبي من قاعدة المتصفح */
export function useSiteImage(rev: number): string | null {
  const [demo, setDemo] = useState<string | null>(null);
  useEffect(() => {
    if (api.mode !== 'demo') return;
    let alive = true;
    if (rev) void api.siteImage().then((x) => { if (alive) setDemo(x ? `data:${x.mime};base64,${x.data}` : null); }).catch(() => {});
    else setDemo(null);
    return () => { alive = false; };
  }, [rev]);
  if (!rev) return null;
  return api.mode === 'demo' ? demo : '/img/cafe?v=' + rev;
}

/** بطاقة المقهى في الرئيسية: صورته، ومفتوح أم مغلق، ومكانه */
export function CafeCard({ s }: { s: Settings }) {
  const src = useSiteImage(s.photo);
  const place = [s.address.district, s.address.city].filter(Boolean).join('، ');
  return (
    <section className="cafe-card" aria-label="المقهى">
      <div className="cafe-pic">{src ? <img src={src} alt={'مقهى ' + s.storeName} loading="lazy" decoding="async" /> : <><Waves /><Logo height={84} dark /></>}</div>
      <div className="cafe-body">
        <div className="row"><b className="cafe-name">{s.storeName}</b><span className={'open-dot' + (s.openNow ? ' on' : '')}>{s.openNow ? 'مفتوح الآن' : s.ordersPaused ? 'الطلب متوقف مؤقتاً' : 'مغلق الآن'}</span></div>
        <span className="mute">{[place, s.hours.enabled ? 'اليوم ' + dayText(s.hours.days[riyadhDay()]) : ''].filter(Boolean).join(' · ')}</span>
        <div className={s.mapUrl ? 'two' : ''} style={{ marginTop: 12 }}>
          {s.mapUrl ? <a className="btn btn-olive" href={s.mapUrl} target="_blank" rel="noreferrer">الاتجاهات</a> : null}
          <Link to="/info" className="btn btn-soft btn-block">الأوقات والتواصل</Link>
        </div>
      </div>
    </section>
  );
}
