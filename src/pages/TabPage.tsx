import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CupFill } from '../components/CupFill';
import { ItemArt } from '../components/ItemArt';
import { Logo } from '../components/Logo';
import { CancelButton, Icon, Loading, WaiterButton, Waves } from '../components/ui';
import { api } from '../lib/api';
import { describeOrderLine, onSale, sar } from '../lib/format';
import { errorText } from '../lib/pricing';
import type { GuestTab, OrderLine, OrderStatus } from '../lib/types';
import { useApp } from '../state';

const ROUND: Partial<Record<OrderStatus, string>> = {
  held: 'بانتظار التأكيد', new: 'وصل للتحضير', preparing: 'قيد التحضير', ready: 'في طريقه إليك', done: 'وصلك', cancelled: 'أُلغي',
};

function headline(t: GuestTab): [string, string] {
  switch (t.status) {
    case 'pending': return t.payFirst
      ? ['استلمنا طلبك', 'ادفع عند الكاشير ليبدأ التحضير.']
      : ['استلمنا طلبك', 'يؤكده الكاشير خلال لحظات. طلباتك التالية تصل مباشرة.'];
    case 'open': return t.billRequested ? ['حسابك في الطريق', 'أبلغنا الكاشير أنك تريد الحساب.'] : ['حسابك مفتوح', 'اطلب ما تشاء، وادفع مرة واحدة قبل مغادرتك.'];
    case 'paid': return ['تم الدفع', 'شكراً لزيارتك. نراك قريباً.'];
    case 'cancelled': return t.closeReason ? ['لم يُقبل الطلب', 'السبب: ' + t.closeReason + '.'] : ['أُلغي الطلب', 'لم يُسجَّل عليك شيء. اطلب من جديد متى شئت، أو نادِ الكاشير.'];
    default: return ['أُغلق الحساب', 'للاستفسار اسأل الكاشير.'];
  }
}

const PROGRESS: Partial<Record<OrderStatus, string>> = { new: 'وصل طلبك للتحضير', preparing: 'طلبك قيد التحضير', ready: 'طلبك في الطريق إليك' };
const STEP: Partial<Record<OrderStatus, number>> = { held: 0, new: 1, preparing: 2, ready: 3 };

/** حساب الطاولة على جوال العميل: طلباته وحالتها، والمجموع، وطلب الحساب */
export function TabPage() {
  const { token = '' } = useParams();
  const { session, setTab, tab, menu, refreshMe, service, leaveTable, addLines, cart } = useApp();
  const [t, setT] = useState<GuestTab | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const live = !t || t.status === 'pending' || t.status === 'open';

  const load = useCallback(() => api.getTab(token).then((x) => { setT(x); setError(''); }).catch((e) => setError(errorText(e))), [token]);
  useEffect(() => {
    void load();
    if (!live) return;
    const h = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(h);
  }, [load, live]);
  useEffect(() => {
    if (!t || live || tab?.token !== token) return;
    setTab(null);
    void refreshMe();
    // بعد الدفع ينفك الجوال عن الطاولة، فلا يصل إليها طلب ممن غادر
    if (t.status !== 'cancelled' && service.table === t.table) leaveTable();
  }, [t, live, tab, token, setTab, refreshMe, service.table, leaveTable]);
  // من سجّل دخوله يُربط الحساب به ليكسب ختم هذه الزيارة
  useEffect(() => {
    if (t && live && !t.linked && session) void api.linkTab(token, session.token).then(setT).catch(() => {});
  }, [t, live, session, token]);

  if (error && !t) return <div className="screen"><div className="error" role="alert">{error}</div><Link to="/" className="btn btn-plain">الرئيسية</Link></div>;
  if (!t || !menu) return <Loading />;
  const canAgain = (l: OrderLine) => { const m = menu.items.find((x) => x.id === l.itemId); return !!m?.available && onSale(m.sizes[l.sizeIndex]); };
  const heroItem = (() => { const l = [...t.rounds].reverse().find((r) => r.status !== 'cancelled')?.lines[0]; return l ? menu.items.find((x) => x.id === l.itemId) : undefined; })();
  const current = [...t.rounds].reverse().find((r) => STEP[r.status] != null);
  const step = current ? STEP[current.status]! : 0;
  const inCart = cart.reduce((a, l) => a + l.qty, 0);
  const [title, text] = headline(t);
  const s = menu.settings;

  const bill = async () => {
    setBusy(true);
    try { setT(await api.requestBill(token)); setError(''); } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  const cancel = async (id: string) => {
    setBusy(true);
    try { setT(await api.cancelRound(token, id)); setError(''); } catch (e) { setError(errorText(e)); void load(); }
    setBusy(false);
  };

  const [big, sub] = live && t.status === 'open' && !t.billRequested && current ? [PROGRESS[current.status] ?? title, text] : [title, text];

  return (
    <div className="screen tabpage">
      <header className="top" style={{ padding: 0 }}>
        <Logo height={51} />
        {live ? <WaiterButton table={t.table} compact /> : null}
      </header>
      <div className="tab-hero">
        <Waves />
        <div className="tab-hero-text">
          <span>{t.name}</span>
          <h1 role="status">{big}</h1>
          <p>{sub}</p>
          {live && current ? <div className="track" role="img" aria-label={'المرحلة ' + Math.max(step, 0) + ' من 3'}>{[1, 2, 3].map((x) => <span key={x} className={x <= step ? 'on' : ''} />)}</div> : null}
        </div>
        {live && current ? <CupFill level={step} /> : heroItem ? <ItemArt item={heroItem} eager /> : null}
      </div>

      {error ? <div className="error" role="alert">{error}</div> : null}
      {t.status === 'paid' ? <Link to="/" className="btn btn-ink btn-block">الرئيسية</Link> : null}
      {t.status === 'cancelled' ? <Link to="/menu" className="btn btn-ink btn-block">اطلب من جديد</Link> : null}

      <div className="card account">
        <div className="row"><h2 className="h2" style={{ margin: 0 }}>{t.status === 'paid' ? 'المدفوع' : 'حسابك'}</h2><b className="num" style={{ fontSize: 22 }}>{sar(t.total)}</b></div>
        {t.rounds.map((r) => (
          <div key={r.id}>
            {t.rounds.length > 1 || r.status === 'held' || r.status === 'cancelled' ? <div className="row round"><span className="small mute" dir="ltr">{r.number}</span><span className="small"><b>{ROUND[r.status] ?? ''}</b></span></div> : null}
            {r.status === 'cancelled' ? null : r.lines.map((l, i) => {
              const d = describeOrderLine(l);
              const item = menu.items.find((x) => x.id === l.itemId);
              return (
                <div className="acc-line" key={i}>
                  {item ? <ItemArt item={item} className="thumb" /> : <span className="art thumb" />}
                  <span className="grow"><b>{d.title}</b>{d.meta ? <span className="small mute">{d.meta}</span> : null}<span className="num small">{sar(l.unitPrice * l.qty)}</span></span>
                  {live && canAgain(l) ? <button type="button" className="again" aria-label={'أعد طلب ' + d.title}
                    onClick={() => addLines([{ itemId: l.itemId, sizeIndex: l.sizeIndex, temp: l.temp, note: l.note, qty: 1, choices: l.choices.map((c) => ({ groupId: c.groupId, optionIndexes: c.optionIndexes })) }])}><Icon name="plus" size={16} /> أعد</button> : null}
                </div>
              );
            })}
            {live && (r.status === 'held' || r.status === 'new') ? <CancelButton label="إلغاء هذا الطلب" busy={busy} onConfirm={() => cancel(r.id)} /> : null}
          </div>
        ))}
        {t.invoiceId ? <Link className="small" to={'/invoice/' + t.invoiceId} style={{ color: 'var(--olive)', textDecoration: 'underline' }}>عرض الفاتورة</Link> : null}
      </div>

      {live && !session ? (
        <Link to={'/login?next=/tab/' + token} className="card-sage row" style={{ textDecoration: 'none', color: 'inherit' }}>
          <span><b>اكسب ختم هذه الزيارة</b><br /><span className="small" style={{ color: 'var(--sage-ink)' }}>لكل زيارة تبلغ {sar(s.stampMin)}، وكوب مجاني بعد {s.stampsForFree} أختام</span></span>
          <Icon name="back" size={20} />
        </Link>
      ) : null}

      {live ? (
        <div className="two">
          <Link to={inCart ? '/cart' : '/menu'} className="btn btn-ink">{inCart ? `راجع وأرسل (${inCart})` : 'اطلب المزيد'}</Link>
          {t.status === 'open' ? <button type="button" className="btn btn-soft" disabled={busy || t.billRequested} onClick={() => void bill()}>{t.billRequested ? 'وصل طلبك للكاشير' : 'اطلب الحساب'}</button> : null}
        </div>
      ) : null}
    </div>
  );
}
