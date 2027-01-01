import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ItemArt } from '../components/ItemArt';
import { Logo } from '../components/Logo';
import { Icon, Loading } from '../components/ui';
import { api } from '../lib/api';
import { describeOrderLine, menuSections, reorderLines, sar, storeShown, timeAgo } from '../lib/format';
import { errorText } from '../lib/pricing';
import type { Order, OrderStatus } from '../lib/types';
import { useApp } from '../state';

type IconName = Parameters<typeof Icon>[0]['name'];
const SOCIAL = [['X', 'https://x.com/bunn249'], ['سناب شات', 'https://www.snapchat.com/add/bunn249cafe']] as const;

function Row({ to, icon, title, sub }: { to: string; icon: IconName; title: string; sub?: string }) {
  return (
    <Link to={to} className="more-row">
      <span className="more-ic"><Icon name={icon} size={20} /></span>
      <span className="grow"><b>{title}</b>{sub ? <span>{sub}</span> : null}</span>
      <Icon name="next" size={18} />
    </Link>
  );
}
const Group = ({ title, children }: { title: string; children: ReactNode }) => <section><h2 className="section-title">{title}</h2><div className="card more-list">{children}</div></section>;

export function More() {
  const { menu, session, setSession, loyalty, profile } = useApp();
  const [sure, setSure] = useState(false);
  if (!menu) return null;
  const s = menu.settings;
  return (
    <div className="screen" style={{ gap: 22 }}>
      <div className="row"><h1 className="title">المزيد</h1><Logo height={44} /></div>
      {session ? (
        <div className="card">
          <div className="row"><b style={{ fontSize: 18 }}>{profile?.name || 'حسابك'}</b><span dir="ltr" className="num mute">{session.phone}</span></div>
          <div className="stats">
            <Link to="/rewards"><b className="num">{loyalty?.points ?? 0}</b><span>نقطة</span></Link>
            <Link to="/rewards"><b className="num">{loyalty?.stamps ?? 0}/{s.stampsForFree}</b><span>ختم</span></Link>
            <Link to="/orders"><Icon name="receipt" size={24} /><span>طلباتي</span></Link>
          </div>
        </div>
      ) : (
        <div className="hero"><div className="inner">
          <h2 style={{ fontSize: 20, fontWeight: 800 }}>سجّل دخولك برقم جوالك</h2>
          <span className="soft small">تُحفظ به أختامك ونقاطك وطلباتك.</span>
          <Link to="/login?next=/more" className="btn btn-light" style={{ alignSelf: 'flex-start' }}>تسجيل الدخول</Link>
        </div></div>
      )}
      <Group title="خدماتك">
        {session ? <Row to="/profile" icon="user" title="الملف الشخصي" sub={s.birthdayGift && profile?.birthMonth == null ? 'أضف يوم ميلادك ولك كوب هدية' : 'اسمك وبياناتك'} /> : null}
        <Row to="/rewards" icon="star" title="مكافآتي" sub={'كوب مجاني بعد كل ' + s.stampsForFree + ' أختام'} />
        <Row to="/orders" icon="list" title="طلباتي" sub="تابعها أو أعد طلبها" />
        {storeShown(menu) ? <Row to="/store" icon="store" title="المتجر" sub="بن وأوانٍ تستلمها من المقهى" /> : null}
        <Row to="/feedback" icon="bean" title="شاركنا ملاحظتك" sub="تصل إلى الإدارة مباشرة" />
      </Group>
      <Group title="المساعدة">
        <Row to="/info" icon="pin" title="أوقات العمل والتواصل" />
        <Row to="/faq" icon="list" title="الأسئلة الشائعة" />
        <Row to="/terms" icon="receipt" title="الشروط والأحكام" />
        <Row to="/privacy" icon="shield" title="سياسة الخصوصية" />
      </Group>
      <section>
        <h2 className="section-title">تابعنا</h2>
        <div className="two" style={{ marginTop: 10 }}>{SOCIAL.map(([n, u]) => <a key={n} className="btn btn-soft" href={u} target="_blank" rel="noreferrer">{n}</a>)}</div>
      </section>
      {session ? (sure
        ? <div className="two"><button type="button" className="btn btn-ink" onClick={() => { setSession(null); setSure(false); }}>نعم، سجّل الخروج</button><button type="button" className="btn btn-soft" onClick={() => setSure(false)}>تراجع</button></div>
        : <button type="button" className="btn-text" style={{ alignSelf: 'center' }} onClick={() => setSure(true)}>تسجيل الخروج</button>) : null}
      {s.legalName || s.crNumber ? <span className="small mute" style={{ textAlign: 'center' }}>{[s.legalName, s.crNumber ? 'سجل تجاري ' + s.crNumber : ''].filter(Boolean).join(' · ')}</span> : null}
    </div>
  );
}

const STATUS: Record<OrderStatus, string> = {
  awaiting_payment: 'بانتظار الدفع', held: 'بانتظار التأكيد', waiting_arrival: 'بانتظار وصولك', new: 'وصل للتحضير', preparing: 'قيد التحضير', ready: 'جاهز', done: 'مكتمل', cancelled: 'ملغى', refunded: 'مسترجع',
};
const OVER: OrderStatus[] = ['done', 'cancelled', 'refunded'];

export function MyOrders() {
  const { menu, session, addLines } = useApp();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [view, setView] = useState<'live' | 'past'>('past');
  const [error, setError] = useState('');
  const [added, setAdded] = useState<string | null>(null);
  useEffect(() => {
    if (!session) return;
    let first = true;
    const load = () => api.myOrders(session.token).then((o) => {
      setOrders(o);
      setError('');
      if (first && o.some((x) => !OVER.includes(x.status))) setView('live');
      first = false;
    }).catch((e) => setError(errorText(e)));
    void load();
    const h = window.setInterval(() => void load(), 15000);
    return () => window.clearInterval(h);
  }, [session]);
  if (!menu) return null;
  if (!session) return (
    <div className="screen"><h1 className="title">طلباتي</h1>
      <div className="dashed"><span>سجّل دخولك لترى طلباتك السابقة. من طلب من طاولته يتابع طلبه من «حساب الطاولة».</span><Link to="/login?next=/orders" className="btn btn-olive">تسجيل الدخول</Link></div></div>
  );
  if (!orders) return error ? <div className="screen"><div className="error" role="alert">{error}</div></div> : <Loading />;
  const live = orders.filter((o) => !OVER.includes(o.status));
  const list = view === 'live' ? live : orders.filter((o) => OVER.includes(o.status));
  return (
    <div className="screen">
      <h1 className="title">طلباتي</h1>
      <div className="switch" role="group" aria-label="نوع الطلبات">
        <button type="button" aria-pressed={view === 'live'} onClick={() => setView('live')}>الجارية{live.length ? ` (${live.length})` : ''}</button>
        <button type="button" aria-pressed={view === 'past'} onClick={() => setView('past')}>السابقة</button>
      </div>
      {list.map((o) => {
        const again = reorderLines(menu, o);
        return (
          <article key={o.id} className="card order-card">
            <Link to={'/order/' + o.id}>
              <span className="row"><b>{STATUS[o.status]}</b><span className="small mute"><span dir="ltr">{o.number}</span> · {timeAgo(o.createdAt)}</span></span>
              <span className="order-body">
                <span className="thumbs">{o.lines.slice(0, 3).map((l, i) => { const it = menu.items.find((x) => x.id === l.itemId); return it ? <ItemArt key={i} item={it} className="thumb" /> : null; })}</span>
                <span className="grow small">{o.lines.map((l) => describeOrderLine(l).title).join('، ') || o.freeCup?.name}</span>
              </span>
            </Link>
            <div className="row">
              <b className="num">{sar(o.total)}</b>
              {again.length ? <button type="button" className="again" onClick={() => { addLines(again); setAdded(o.id); }}><Icon name="plus" size={16} /> {added === o.id ? 'أُضيف إلى السلة' : 'أعد الطلب'}</button> : null}
            </div>
          </article>
        );
      })}
      {!list.length ? <div className="dashed"><span>{view === 'live' ? 'لا طلبات جارية الآن.' : 'لا طلبات سابقة بعد.'}</span><Link to="/menu" className="btn btn-olive">تصفّح القائمة</Link></div> : null}
    </div>
  );
}

const RATING = ['سيئة', 'أقل من المتوقع', 'مقبولة', 'جيدة', 'ممتازة'];
export function Feedback() {
  const { menu, session, service } = useApp();
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  if (!menu) return null;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.sendFeedback({ rating: rating || null, body, phone, table: service.type === 'dinein' ? service.table : null }, session?.token ?? null);
      setSent(true);
      setError('');
    } catch (err) { setError(errorText(err)); }
    setBusy(false);
  };
  if (sent) return (
    <div className="screen"><div className="hero"><div className="inner"><h1 style={{ fontSize: 24, fontWeight: 800 }} role="status">شكراً لك</h1><p className="soft">وصلت ملاحظتك إلى إدارة {menu.settings.storeName}.{session || phone ? ' وقد نتواصل معك بشأنها.' : ''}</p></div></div>
      <Link to="/menu" className="btn btn-ink btn-block">القائمة</Link></div>
  );
  return (
    <form className="screen" onSubmit={submit}>
      <h1 className="title">شاركنا ملاحظتك</h1>
      <p className="mute">تصل إلى إدارة المقهى مباشرة، ولا تُنشر.</p>
      <fieldset className="card rate">
        <legend className="section-title">كيف كانت تجربتك؟</legend>
        <div role="radiogroup" aria-label="التقييم">
          {RATING.map((r, i) => <button key={r} type="button" role="radio" aria-checked={rating === i + 1} aria-label={r} className={i < rating ? 'on' : ''} onClick={() => setRating(rating === i + 1 ? 0 : i + 1)}><Icon name="bean" size={34} /></button>)}
        </div>
        <span className="small" aria-live="polite">{rating ? RATING[rating - 1] : 'اختر من حبة إلى خمس'}</span>
      </fieldset>
      <div className="field"><label htmlFor="fb-body">ملاحظتك (اختياري مع التقييم)</label><textarea id="fb-body" className="input" rows={4} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="ما الذي أعجبك؟ وما الذي نحسّنه؟" /></div>
      {!session ? <div className="field"><label htmlFor="fb-phone">رقم جوالك إن أردت أن نتواصل معك (اختياري)</label><input id="fb-phone" className="input num ltr" dir="ltr" type="tel" inputMode="tel" placeholder="05XXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value.trim())} /></div> : null}
      {error ? <div className="error" role="alert">{error}</div> : null}
      <button type="submit" className="btn btn-ink btn-block" disabled={busy || (!rating && !body.trim())}>{busy ? 'جارٍ الإرسال' : 'أرسل'}</button>
    </form>
  );
}

export function Faq() {
  const { menu } = useApp();
  if (!menu) return null;
  const s = menu.settings;
  const free = menu.items.filter((i) => i.freeCupEligible).map((i) => i.name).join('، أو ');
  const list: [string, string][] = [
    ['كيف أطلب من طاولتي؟', 'امسح الرمز الموجود على الطاولة، واختر من القائمة، ثم أرسل طلبك. لا يلزمك تسجيل دخول.' + (s.approveFirst ? ' يؤكد الكاشير أول طلب، وما بعده يصل مباشرة.' : '')],
    ['متى أدفع؟', s.payFirst ? 'ندفع أولاً في أوقات الازدحام: ادفع عند الكاشير ليبدأ التحضير.' : 'اطلب ما تشاء، وادفع مرة واحدة عند الكاشير قبل مغادرتك.'],
    ['كيف أطلب سفري؟', 'اختر «سفري» وحدد وقت الاستلام، ثم سجّل دخولك برقم جوالك وأرسل الطلب.' + (s.approveTakeaway ? ' يبدأ التحضير بعد أن يؤكده الكاشير.' : '')],
    ['هل يوجد توصيل؟', 'ليس حالياً. الاستلام من المقهى.'],
    ...(menuSections(menu, 'store').length ? [['كيف أستلم مشتريات المتجر؟', 'تطلبها مع قهوتك أو وحدها، وتستلمها من المقهى.'] as [string, string]] : []),
    ['هل أستطيع إلغاء طلبي؟', 'نعم، من صفحة الطلب ما لم يبدأ تحضيره. بعدها اطلب ذلك من الكاشير.'],
    ['كيف أحصل على كوب مجاني؟', `كل طلب يبلغ ${sar(s.stampMin)} يضيف ختماً بعد الدفع. وبعد ${s.stampsForFree} أختام يكون في طلبك التالي كوب مجاني${free ? ': ' + free : ''}.`],
    ['ما فائدة النقاط؟', `كل ${s.pointsPerRiyalDiscount} نقطة تخصم ريالاً من طلبك.`],
  ];
  return (
    <div className="screen">
      <h1 className="title">الأسئلة الشائعة</h1>
      <div className="card faq">{list.map(([q, a]) => <details key={q}><summary>{q}<Icon name="plus" size={18} /></summary><p>{a}</p></details>)}</div>
      <Link to="/feedback" className="card-sage row" style={{ textDecoration: 'none', color: 'inherit' }}><b>لم تجد جوابك؟ اكتب لنا</b><Icon name="next" size={18} /></Link>
    </div>
  );
}
