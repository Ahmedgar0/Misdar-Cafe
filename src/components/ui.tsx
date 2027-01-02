import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useBack } from '../lib/history';
import { errorText } from '../lib/pricing';
import { dayText, riyadhDay, serviceSummary, stampMessage } from '../lib/format';
import type { Order, OrderStatus } from '../lib/types';
import { useApp } from '../state';

const WAVE =
  'M-20 10C60-16 130 36 200 10S340-16 420 10M-20 40C60 14 130 66 200 40S340 14 420 40M-20 70C60 44 130 96 200 70S340 44 420 70' +
  'M-20 100C60 74 130 126 200 100S340 74 420 100M-20 130C60 104 130 156 200 130S340 104 420 130M-20 160C60 134 130 186 200 160S340 134 420 160' +
  'M-20 190C60 164 130 216 200 190S340 164 420 190M-20 220C60 194 130 246 200 220S340 194 420 220';

export function Waves({ stroke = '#5B643E', className = 'waves' }: { stroke?: string; className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 400 220" preserveAspectRatio="none">
      <path d={WAVE} fill="none" stroke={stroke} strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

type IconName = 'home' | 'cup' | 'star' | 'bag' | 'plus' | 'close' | 'pin' | 'bell' | 'down' | 'user' | 'share' | 'check' | 'bean' | 'hot' | 'cold' | 'back'
  | 'chart' | 'receipt' | 'users' | 'box' | 'gear' | 'clock' | 'pos' | 'next' | 'store' | 'more' | 'list' | 'shield' | 'menu' | 'print' | 'grid' | 'table' | 'mail' | 'help' | 'doc' | 'id' | 'logout' | 'gift' | 'out';
const PATHS: Record<IconName, ReactNode> = {
  home: <path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1v-8z" />,
  cup: <path d="M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V9zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3v3M12 3v3" />,
  star: <path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6L3.4 9.3l6-.7L12 3z" />,
  bag: <path d="M5 8h14l-1 11a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1L5 8zM9 8V7a3 3 0 0 1 6 0v1" />,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  pin: <><path d="M12 21s-6.5-5.6-6.5-10.5a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z" /><circle cx="12" cy="10.5" r="2.3" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  bell: <path d="M6 16v-4a6 6 0 0 1 12 0v4l1.5 2h-15L6 16zM10 20a2 2 0 0 0 4 0M12 3v3" />,
  bean: <><ellipse cx="12" cy="12" rx="6.5" ry="9" transform="rotate(30 12 12)" /><path d="M8.5 18.5c3-3 1-7 3.5-9.5s3.5-2.5 4-4" /></>,
  hot: <path d="M5 11h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4v-5zM16 12h1.5a2.5 2.5 0 0 1 0 5H16M8 3c-1 1.5 1 2.5 0 4M12 3c-1 1.5 1 2.5 0 4" />,
  cold: <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5" />,
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  share: <path d="M12 15V4M8 7.5L12 3.5l4 4M5 12v8h14v-8" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></>,
  down: <path d="M6 9l6 6 6-6" />,
  next: <path d="M15 6l-6 6 6 6" />,
  store: <path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9M9.5 20v-5h5v5" />,
  more: <><circle cx="12" cy="12" r="9" /><path d="M8 12h.01M12 12h.01M16 12h.01" strokeWidth="2.6" /></>,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  receipt: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6M9 16h4" />,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6 6 0 0 1 3.5 5.5" /></>,
  box: <path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5v-9zM3 7.5l9 4.5 9-4.5M12 12v9" />,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  pos: <path d="M3 5h18v10H3zM7 19h10M12 15v4M7 9h4" />,
  list: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  shield: <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3zM9 12l2 2 4-4" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  print: <path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z" />,
  table: <path d="M3 8h18M5 8v11M19 8v11M8 8l1-4h6l1 4" />,
  mail: <path d="M3.5 6h17v12h-17zM4 6.5l8 6.5 8-6.5" />,
  help: <><circle cx="12" cy="12" r="9" /><path d="M14.4 9.4a2.4 2.4 0 1 0-4.3 1.5c.9 1 1.9 1.3 1.9 2.6M12 16.8h.01" /></>,
  doc: <path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6" />,
  id: <><path d="M3 5.5h18v13H3zM14.5 10H18M14.5 14H18" /><circle cx="8.5" cy="10.3" r="1.8" /><path d="M5.5 15.3a3 3 0 0 1 6 0" /></>,
  logout: <path d="M14 4H5v16h9M10 12h11M17.5 8.5L21 12l-3.5 3.5" />,
  gift: <path d="M4 9h16v4H4zM5.5 13v7h13v-7M12 9v11M12 9c-1.5-5-6-4.5-5-1.6.4 1 2 1.6 5 1.6zM12 9c1.5-5 6-4.5 5-1.6-.4 1-2 1.6-5 1.6z" />,
  out: <path d="M10 5H5v14h14v-5M19 5l-8.5 8.5M13.5 5H19v5.5" />,
  grid: <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />,
};

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name]}
    </svg>
  );
}

/** عنوان ثابت أعلى الصفحة، يصير زجاجياً عند التمرير */
export function Head({ title, back, extra }: { title: string; back?: string; extra?: ReactNode }) {
  const goBack = useBack(back ?? '/');
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const on = () => setStuck(window.scrollY > 6);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <header className={'head' + (stuck ? ' stuck' : '')}>
      {back ? <button type="button" className="head-back" aria-label="رجوع" onClick={goBack}><Icon name="next" size={22} /></button> : null}
      <h1>{title}</h1>
      {extra ? <div className="head-extra">{extra}</div> : null}
    </header>
  );
}

export function Sheet({ label, onClose, children, tall = false }: { label: string; onClose: () => void; children: ReactNode; tall?: boolean }) {
  // زر الرجوع في الجوال يغلق النافذة بدل أن يغادر الصفحة
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const depth = () => (window.history.state as { sheet?: number } | null)?.sheet ?? 0;
    const mine = depth() + 1;
    window.history.pushState({ ...window.history.state, sheet: mine }, '');
    const pop = () => { if (depth() < mine) close.current(); };
    window.addEventListener('popstate', pop);
    return () => { window.removeEventListener('popstate', pop); if (depth() >= mine) window.history.back(); };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'sheet' + (tall ? ' tall' : '')} role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  );
}

export function SheetHead({ title, sub, onClose }: { title: string; sub?: string; onClose: () => void }) {
  return (
    <div className="row" style={{ alignItems: 'flex-start' }}>
      <div>
        <h2 style={{ fontSize: 22, fontWeight: 700 }}>{title}</h2>
        {sub ? <p className="mute" style={{ fontSize: 13 }}>{sub}</p> : null}
      </div>
      <button type="button" className="icon-btn" aria-label="إغلاق" onClick={onClose}><Icon name="close" size={18} /></button>
    </div>
  );
}

/** بطاقة الأختام. tone يحدد ألوانها فوق الزيتي أو الأسود */
export function StampRow({ stamps, need, tone = 'olive', bare = false }: { stamps: number; need: number; tone?: 'olive' | 'ink'; bare?: boolean }) {
  const fill = '#F5EFE4';
  const onInk = tone === 'olive' ? '#4A5230' : '#11120F';
  const offBd = tone === 'olive' ? '#A9B39A' : '#8D9086';
  const offFg = tone === 'olive' ? '#D5D8CC' : '#C9CCC1';
  const ready = stamps >= need;
  if (bare) return (
    <span className="beans" role="img" aria-label={stampMessage(stamps, need)}>
      {Array.from({ length: need }, (_, i) => <span key={i} className={i < stamps ? 'on' : ''}><Icon name="bean" size={28} /></span>)}
    </span>
  );
  return (
    <div className="stamps" role="img" aria-label={stampMessage(stamps, need)}>
      {Array.from({ length: need }, (_, i) => {
        const on = i < stamps;
        return (
          <div key={i} className="stamp" style={{ background: on ? fill : 'transparent', borderColor: on ? fill : offBd, color: on ? onInk : offFg }}>
            <Icon name="bean" size={24} />
          </div>
        );
      })}
      <div className="cup" style={{ background: ready ? fill : 'transparent', borderColor: ready ? fill : offBd, color: ready ? onInk : offFg }}>
        <Icon name="cup" size={20} /> كوب مجاني
      </div>
    </div>
  );
}

export function ServiceBar({ onOpen }: { onOpen: () => void }) {
  const { service } = useApp();
  return (
    <button type="button" className="service-bar" onClick={onOpen}>
      <span className="row" style={{ justifyContent: 'flex-start', minWidth: 0 }}>
        <span className="dot"><Icon name="pin" /></span>
        <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <span className="small mute">طريقة الطلب</span>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{serviceSummary(service)}</span>
        </span>
      </span>
      <span className="action">تغيير</span>
    </button>
  );
}

/** المقهى مغلق أو الطلب موقوف مؤقتاً */
export function ClosedNotice() {
  const { menu } = useApp();
  if (!menu || menu.settings.openNow) return null;
  const { ordersPaused, hours } = menu.settings;
  return (
    <div className="panel warn" role="status" style={{ gap: 2 }}>
      <b>{ordersPaused ? 'الطلب من الموقع متوقف مؤقتاً' : 'المقهى مغلق الآن'}</b>
      <span className="small">{ordersPaused ? 'نعود لاستقبال الطلبات بعد قليل.' : 'دوام اليوم: ' + dayText(hours.days[riyadhDay()]) + '. تصفّح القائمة واطلب عند الافتتاح.'}</span>
    </div>
  );
}

const ACTIVE: Partial<Record<OrderStatus, string>> = {
  awaiting_payment: 'بانتظار الدفع', held: 'بانتظار تأكيد الكاشير', waiting_arrival: 'بانتظار وصولك', new: 'وصل للتحضير', preparing: 'قيد التحضير', ready: 'جاهز للاستلام',
};
/** طلبات العميل الجارية: يعود منها إلى صفحة طلبه من أي مكان */
export function ActiveOrders({ orders }: { orders: Order[] }) {
  const live = orders.filter((o) => ACTIVE[o.status] && Date.now() - new Date(o.createdAt).getTime() < 12 * 3600 * 1000);
  return (
    <>
      {live.map((o) => (
        <Link key={o.id} to={'/order/' + o.id} className="card-sage row" style={{ textDecoration: 'none', color: 'inherit', border: '1px solid var(--olive)' }}>
          <span><b>طلبك الجاري <span dir="ltr">{o.number}</span></b><br /><span className="small" style={{ color: 'var(--sage-ink)' }}>{ACTIVE[o.status]}</span></span>
          <span className="action">متابعة</span>
        </Link>
      ))}
    </>
  );
}

/** نداء النادل: متاح لكل من له طاولة محددة */
export function WaiterButton({ table, compact = false }: { table: number | null; compact?: boolean }) {
  const key = 'misdar.waiter.' + table;
  const [called, setCalled] = useState(() => {
    try { return sessionStorage.getItem(key) === '1'; } catch { return false; }
  });
  const [error, setError] = useState('');
  if (table == null) return null;
  const call = async () => {
    try {
      await api.callWaiter(table);
      setCalled(true);
      setError('');
      try { sessionStorage.setItem(key, '1'); } catch { /* نتجاهل */ }
    } catch (e) {
      setError(errorText(e));
    }
  };
  const reset = () => {
    setCalled(false);
    try { sessionStorage.removeItem(key); } catch { /* نتجاهل */ }
  };
  if (compact) return (
    <button type="button" className="waiter-pill" onClick={called ? reset : call} aria-live="polite">
      <Icon name="bell" size={18} /> {error ? 'تعذر النداء، أعد المحاولة' : called ? 'النادل في الطريق' : 'نداء النادل'}
    </button>
  );
  if (called) {
    return (
      <div className="notice row" role="status">
        <span style={{ fontWeight: 600 }}>وصل نداؤك. النادل في طريقه إلى طاولة {table}</span>
        <button type="button" className="btn-text" onClick={reset}>نداء جديد</button>
      </div>
    );
  }
  return (
    <>
      <button type="button" className="btn btn-line" style={{ borderRadius: 18, minHeight: 52 }} onClick={call}>
        <Icon name="bell" size={20} /> نداء النادل
      </button>
      {error ? <div className="error" role="alert">{error}</div> : null}
    </>
  );
}

/** إلغاء بضغطتين حتى لا يُلغى طلب بالخطأ */
export function CancelButton({ label, busy, onConfirm }: { label: string; busy: boolean; onConfirm: () => void | Promise<void> }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <button type="button" className="btn-text" style={{ alignSelf: 'center' }} onClick={() => setSure(true)}>{label}</button>;
  return (
    <div className="row" role="group" aria-label={label}>
      <span className="small">متأكد من الإلغاء؟</span>
      <span className="row" style={{ gap: 6 }}>
        <button type="button" className="btn btn-plain" style={{ minHeight: 44 }} disabled={busy} onClick={() => void onConfirm()}>نعم، ألغِ</button>
        <button type="button" className="btn btn-olive" style={{ minHeight: 44 }} onClick={() => setSure(false)}>تراجع</button>
      </span>
    </div>
  );
}

export function Loading({ text = 'جارٍ التحميل' }: { text?: string }) {
  return <div className="screen"><p className="mute" role="status">{text}</p></div>;
}
