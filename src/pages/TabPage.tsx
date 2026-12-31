import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CancelButton, Loading, WaiterButton, Waves } from '../components/ui';
import { api } from '../lib/api';
import { describeOrderLine, sar } from '../lib/format';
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

const STEPS = ['استُلم', 'يُحضَّر', 'في الطريق إليك'];
const STEP: Partial<Record<OrderStatus, number>> = { held: 0, new: 1, preparing: 2, ready: 3 };
const lineKey = (l: OrderLine) => JSON.stringify([l.itemId, l.sizeIndex, l.temp, l.note, l.choices.map((c) => c.optionIndexes)]);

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
  // آخر ما طُلب، بلا تكرار، ومما لا يزال متاحاً
  const again = [...t.rounds].reverse().filter((r) => r.status !== 'cancelled').flatMap((r) => r.lines)
    .filter((l, i, a) => a.findIndex((x) => lineKey(x) === lineKey(l)) === i)
    .filter((l) => { const m = menu.items.find((x) => x.id === l.itemId); return !!m?.available && m.sizes[l.sizeIndex]?.price != null; }).slice(0, 4);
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

  return (
    <div className="screen" style={{ paddingTop: 32, gap: 18 }}>
      <div className="hero" style={{ padding: '26px 22px' }}>
        <Waves />
        <div className="inner" style={{ gap: 8 }}>
          <span className="small soft">{t.name}</span>
          <div className="row"><h1 style={{ fontSize: 26, fontWeight: 800 }} role="status">{title}</h1><b className="num" style={{ fontSize: 24, flexShrink: 0 }}>{sar(t.total)}</b></div>
          <p style={{ fontSize: 13, color: '#E3E6DA' }}>{text}</p>
        </div>
      </div>

      {error ? <div className="error" role="alert">{error}</div> : null}
      {t.status === 'paid' ? <Link to="/" className="btn btn-ink btn-block">الرئيسية</Link> : null}
      {t.status === 'cancelled' ? <Link to="/menu" className="btn btn-ink btn-block">اطلب من جديد</Link> : null}
      {live && current ? (
        <div className="card-sage stack" role="status">
          <b style={{ fontSize: 16 }}>{current.status === 'held' ? 'طلبك بانتظار التأكيد' : current.status === 'ready' ? 'طلبك في الطريق إليك' : current.status === 'preparing' ? 'طلبك قيد التحضير' : 'وصل طلبك للتحضير'}</b>
          <div className="track" aria-hidden="true">{STEPS.map((x, i) => <span key={x} className={i < step ? 'on' : ''}>{x}</span>)}</div>
        </div>
      ) : null}
      {live && again.length ? (
        <section>
          <h2 className="section-title">أعد طلبك بضغطة</h2>
          {again.map((l) => {
            const d = describeOrderLine({ ...l, qty: 1 });
            return (
              <div className="line" key={lineKey(l)}>
                <span style={{ minWidth: 0 }}><b>{d.title}</b>{d.meta ? <><br /><span className="small mute">{d.meta}</span></> : null}</span>
                <button type="button" className="btn btn-line" style={{ minHeight: 44, flexShrink: 0 }} aria-label={'أضف ' + d.title + ' إلى السلة'}
                  onClick={() => addLines([{ itemId: l.itemId, sizeIndex: l.sizeIndex, temp: l.temp, note: l.note, qty: 1, choices: l.choices.map((c) => ({ groupId: c.groupId, optionIndexes: c.optionIndexes })) }])}>+ أضف</button>
              </div>
            );
          })}
        </section>
      ) : null}
      {live ? <Link to={inCart ? '/cart' : '/menu'} className="btn btn-ink btn-block">{inCart ? `راجع وأرسل (${inCart})` : 'اطلب المزيد'}</Link> : null}

      <div className="card stack">
        <h2 className="section-title">تفاصيل الحساب</h2>
        {t.rounds.map((r) => (
          <div key={r.id} className="stack" style={{ gap: 6, paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
            <div className="row"><span className="small mute" dir="ltr">{r.number}</span><span className={'status ' + r.status}>{ROUND[r.status] ?? ''}</span></div>
            {r.status === 'cancelled' ? null : r.lines.map((l, i) => {
              const d = describeOrderLine(l);
              return (
                <div className="row" key={i} style={{ alignItems: 'flex-start' }}>
                  <span><b>{d.title}</b>{d.meta ? <><br /><span className="small mute">{d.meta}</span></> : null}</span>
                  <span className="num">{sar(l.unitPrice * l.qty)}</span>
                </div>
              );
            })}
            {live && (r.status === 'held' || r.status === 'new') ? <CancelButton label="إلغاء هذا الطلب" busy={busy} onConfirm={() => cancel(r.id)} /> : null}
          </div>
        ))}
        <div className="summary"><div className="row total"><span>{t.status === 'paid' ? 'المدفوع' : 'المجموع حتى الآن'}</span><span className="num">{sar(t.total)}</span></div></div>
        {t.invoiceId ? <Link className="small" to={'/invoice/' + t.invoiceId} style={{ color: 'var(--olive)', textDecoration: 'underline' }}>عرض الفاتورة</Link> : null}
      </div>

      {t.status === 'open' ? (
        t.billRequested ? <div className="notice" role="status">وصل طلب الحساب للكاشير.</div>
          : <button type="button" className="btn btn-olive btn-block" disabled={busy} onClick={() => void bill()}>اطلب الحساب</button>
      ) : null}
      {live ? <WaiterButton table={t.table} /> : null}
      {live && !session ? (
        <Link to={'/login?next=/tab/' + token} className="card-sage row" style={{ textDecoration: 'none', color: 'inherit' }}>
          <span><b>سجّل جوالك واكسب ختماً</b><br /><span className="small" style={{ color: 'var(--sage-ink)' }}>ختم لكل زيارة تبلغ {sar(s.stampMin)}، وكوب مجاني بعد {s.stampsForFree} أختام</span></span>
          <span className="action">تسجيل</span>
        </Link>
      ) : null}
    </div>
  );
}
