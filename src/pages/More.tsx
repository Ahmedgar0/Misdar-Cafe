import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ItemArt } from '../components/ItemArt';
import { Logo } from '../components/Logo';
import { Head, Icon, Loading } from '../components/ui';
import { api } from '../lib/api';
import { dayText, describeOrderLine, menuSections, MONTHS, reorderLines, riyadhDay, sar, storeShown, timeAgo } from '../lib/format';
import { errorText } from '../lib/pricing';
import type { Order, OrderStatus } from '../lib/types';
import { useApp } from '../state';

type IconName = Parameters<typeof Icon>[0]['name'];
const SOCIAL = [['إكس', 'https://x.com/bunn249', '@bunn249'], ['سناب شات', 'https://www.snapchat.com/add/bunn249cafe', 'bunn249cafe']] as const;

function Row({ to, icon, title, sub }: { to: string; icon: IconName; title: string; sub?: string }) {
  return (
    <Link to={to} className="more-row">
      <span className="more-ic"><Icon name={icon} size={25} /></span>
      <span className="more-in"><span className="grow"><b>{title}</b>{sub ? <span>{sub}</span> : null}</span><Icon name="next" size={19} /></span>
    </Link>
  );
}
const Group = ({ title, children }: { title: string; children: ReactNode }) => <section className="more-group"><h2>{title}</h2><div className="card more-list">{children}</div></section>;

/** نسبة اكتمال الملف: الجوال والاسم ويوم الميلاد */
function Ring({ value }: { value: number }) {
  return (
    <span className="ring">
      <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28" /><circle cx="32" cy="32" r="28" pathLength={100} strokeDasharray={`${value} 100`} /></svg>
      <b className="num">{value}%</b>
    </span>
  );
}

export function More() {
  const { menu, session, logout, cart, loyalty, profile } = useApp();
  const [sure, setSure] = useState(false);
  if (!menu) return null;
  const s = menu.settings;
  const born = profile?.birthMonth != null;
  const done = profile ? [34, profile.name ? 33 : 0, born ? 33 : 0].reduce((a, b) => a + b, 0) : 100;
  const missing = profile ? [profile.name ? '' : 'اسمك', born ? '' : 'يوم ميلادك'].filter(Boolean).join(' و') : '';
  const gift = s.birthdayGift;
  return (
    <div className="screen more">
      <Head title="المزيد" />
      {session ? (
        <div className="card tiles">
          <Link to="/rewards"><Icon name="star" size={30} /><b className="num">{loyalty?.points ?? 0}</b><span>نقاطي</span></Link>
          <Link to="/rewards"><Icon name="bean" size={30} /><b className="num" dir="ltr">{loyalty?.stamps ?? 0} / {s.stampsForFree}</b><span>أختامي</span></Link>
          {gift
            ? <Link to="/profile"><Icon name="gift" size={30} /><b>{born ? `${profile!.birthDay} ${MONTHS[profile!.birthMonth! - 1]}` : 'أضف يومك'}</b><span>هدية الميلاد</span></Link>
            : <Link to="/orders"><Icon name="receipt" size={30} /><b>طلباتي</b><span>تابعها أو أعدها</span></Link>}
        </div>
      ) : (
        <div className="card join">
          <span className="join-text"><b>سجّل دخولك برقم جوالك</b><span>تُحفظ به أختامك ونقاطك وطلباتك.</span></span>
          <Link to="/login?next=/more" className="btn btn-olive btn-block">تسجيل الدخول</Link>
        </div>
      )}
      {session && profile && done < 100 ? (
        <Link to="/profile" className="card fill">
          <Ring value={done} />
          <span className="grow"><b>أكمل ملفك الشخصي</b><span>أضف {missing}{gift && !born ? '، ولك كوب هدية كل سنة' : ''}</span></span>
          <Icon name="next" size={19} />
        </Link>
      ) : null}
      <Group title="الخدمات">
        <Row to="/rewards" icon="cup" title="مكافآتي" sub={'كوب مجاني بعد كل ' + s.stampsForFree + ' أختام'} />
        <Row to="/orders" icon="receipt" title="طلباتي" sub="تابعها أو أعد طلبها" />
        {storeShown(menu) ? <Row to="/store" icon="store" title="المتجر" sub="بن وأوانٍ تستلمها من المقهى" /> : null}
      </Group>
      <Group title="الدعم">
        <Row to="/feedback" icon="mail" title="شاركنا ملاحظتك" sub="تصل إلى إدارة المقهى مباشرة" />
        <Row to="/info" icon="pin" title="أوقات العمل والتواصل" sub={s.hours.enabled ? 'اليوم: ' + dayText(s.hours.days[riyadhDay()]) : 'موقعنا وطرق التواصل'} />
        <Row to="/faq" icon="help" title="الأسئلة الشائعة" sub="الطلب والدفع والمكافآت" />
      </Group>
      <Group title="الشروط والسياسات">
        <Row to="/terms" icon="doc" title="الشروط والأحكام" />
        <Row to="/privacy" icon="shield" title="سياسة الخصوصية" />
      </Group>
      <Group title="تابعنا">
        {SOCIAL.map(([n, u, h], i) => (
          <a key={n} className="more-row" href={u} target="_blank" rel="noreferrer">
            <span className="more-ic">{i ? <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M12 3.2c3 0 4.7 2 4.7 4.8v2l1.8-.3c.9 0 1 1 .2 1.4l-1.7.9c.5 2 1.9 3.200 3.500 3.700.5.3.2 1-.6 1.200l-1.500.4-.5 1.300c-1.900-.3-2.700.1-3.700.8-1.400 1-3 1-4.400 0-1-.7-1.800-1.100-3.700-.8l-.5-1.300-1.500-.4c-.8-.2-1.100-.9-.6-1.200 1.600-.5 3-1.700 3.500-3.700l-1.700-.9c-.8-.4-.7-1.400.2-1.400l1.800.3V8c0-2.800 1.700-4.800 4.700-4.800z" /></svg> : <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><path d="M4.500 4l15 16M19 4L5 20" /></svg>}</span>
            <span className="more-in"><span className="grow"><b>{n}</b><span dir="ltr">{h}</span></span><Icon name="out" size={18} /></span>
          </a>
        ))}
      </Group>
      {session ? (
        <Group title="الحساب">
          <Row to="/profile" icon="id" title="الملف الشخصي" sub={profile?.name || 'اسمك ويوم ميلادك'} />
          {sure ? (
            <div className="bye"><b>تسجيل الخروج من هذا الجهاز؟</b>{cart.length ? <span className="small mute">ستُفرَّغ سلتك أيضاً.</span> : null}<div className="two"><button type="button" className="btn btn-red" onClick={() => { logout(); setSure(false); }}>سجّل الخروج</button><button type="button" className="btn btn-soft" onClick={() => setSure(false)}>تراجع</button></div></div>
          ) : (
            <button type="button" className="more-row red" onClick={() => setSure(true)}>
              <span className="more-ic"><Icon name="logout" size={25} /></span><span className="more-in"><span className="grow"><b>تسجيل الخروج</b><span dir="ltr" className="num">{session.phone}</span></span></span>
            </button>
          )}
        </Group>
      ) : null}
      <footer className="more-foot">
        <Logo height={46} />
        <span>صُنع بحب في الرياض</span>
        {s.legalName || s.crNumber ? <span className="small mute">{[s.legalName, s.crNumber ? 'سجل تجاري ' + s.crNumber : ''].filter(Boolean).join(' · ')}</span> : null}
      </footer>
    </div>
  );
}

const STATUS: Record<OrderStatus, string> = {
  awaiting_payment: 'بانتظار الدفع', held: 'بانتظار التأكيد', waiting_arrival: 'بانتظار وصولك', new: 'وصل للتحضير', preparing: 'قيد التحضير', ready: 'جاهز', done: 'مكتمل', cancelled: 'ملغى', refunded: 'مسترجع',
};
const OVER: OrderStatus[] = ['done', 'cancelled', 'refunded'];

export function MyOrders() {
  const { menu, session, addLines, service, tab } = useApp();
  const atTable = service.type === 'dinein' && service.table != null && tab?.table === service.table;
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
    <div className="screen"><Head title="طلباتي" back={atTable ? '/more' : undefined} />
      <div className="dashed"><span>سجّل دخولك لترى طلباتك السابقة. من طلب من طاولته يتابع طلبه من «حساب الطاولة».</span><Link to="/login?next=/orders" className="btn btn-olive">تسجيل الدخول</Link></div></div>
  );
  if (!orders) return error ? <div className="screen"><Head title="طلباتي" /><div className="error" role="alert">{error}</div></div> : <Loading />;
  const live = orders.filter((o) => !OVER.includes(o.status));
  const list = view === 'live' ? live : orders.filter((o) => OVER.includes(o.status));
  return (
    <div className="screen">
      <Head title="طلباتي" back={atTable ? '/more' : undefined} />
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
      <Head title="شاركنا ملاحظتك" back="/more" />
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
      <Head title="الأسئلة الشائعة" back="/more" />
      <div className="card faq">{list.map(([q, a]) => <details key={q}><summary>{q}<Icon name="plus" size={18} /></summary><p>{a}</p></details>)}</div>
      <Link to="/feedback" className="card-sage row" style={{ textDecoration: 'none', color: 'inherit' }}><b>لم تجد جوابك؟ اكتب لنا</b><Icon name="next" size={18} /></Link>
    </div>
  );
}
