import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ItemArt } from '../components/ItemArt';
import { ItemSheet } from '../components/ItemSheet';
import { JoinPanel } from '../components/JoinPanel';
import { ServiceSheet } from '../components/ServiceSheet';
import { ClosedNotice, Head, Icon, ServiceBar, Sheet, Waves } from '../components/ui';
import { api } from '../lib/api';
import { describeCartLine, priceFrom, sar } from '../lib/format';
import { computeTotals, errorText, freeCupReady, needsArrival } from '../lib/pricing';
import { dayPart, pairing, quickLine } from '../lib/moment';
import type { FreeCup, Item, PayMethod } from '../lib/types';
import { useApp } from '../state';
import { PK } from '../lib/pay';

/** الدفع الإلكتروني يظهر فقط حين تكون البوابة مربوطة */
const ONLINE = !!PK || api.mode === 'demo';

export function Cart() {
  const { menu, cart, addLines, removeLine, setQty, clearCart, dropped, clearDropped, reloadMenu, service, setService, session, loyalty, refreshMe, setLastOrderId, tab, setTab } = useApp();
  const nav = useNavigate();
  const [svcOpen, setSvcOpen] = useState(false);
  const [usePoints, setUsePoints] = useState(false);
  const [free, setFree] = useState<FreeCup | null>(null);
  const [pay, setPay] = useState<PayMethod>('cashier');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [join, setJoin] = useState(false);
  const [sure, setSure] = useState(false);
  const [pick, setPick] = useState<Item | null>(null);

  const views = menu ? cart.map((l) => ({ l, v: describeCartLine(menu, l) })) : [];
  useEffect(() => { void reloadMenu(); }, [reloadMenu]);

  if (!menu) return null;
  const s = menu.settings;
  const lines = views.filter((x) => x.v);
  const pair = pairing(menu, lines.map((x) => x.l), dayPart());
  const l = loyalty ?? { stamps: 0, points: 0 };
  // طلب من الطاولة: يدخل في حسابها المفتوح ويُدفع مرة واحدة في النهاية، دون تسجيل دخول
  const atTable = service.type === 'dinein' && service.table != null;
  const rewardsLater = atTable || (service.type === 'dinein' && pay === 'cashier');
  const ready = !!session && !rewardsLater && freeCupReady(l, s);
  const subtotal = lines.reduce((a, x) => a + x.v!.unit * x.l.qty, 0);
  const t = computeTotals(subtotal, l, s, usePoints && !!session && !rewardsLater);
  const maxDiscount = Math.floor(l.points / s.pointsPerRiyalDiscount);
  const usedFree = ready && !!free;
  const empty = lines.length === 0 && !usedFree;
  const svcReady = !(service.type === 'dinein' && service.table == null && !service.later);
  const waits = needsArrival(service);
  // الحساب المفتوح يكمل طلبه ولو أغلق المقهى باب الطلبات الجديدة
  const closed = !s.openNow && !(atTable && tab?.table === service.table);

  type FreeOption = FreeCup & { label: string };
  const freeOptions = menu.items.filter((i) => i.freeCupEligible && i.available).flatMap<FreeOption>((i) =>
    i.hot && i.cold
      ? [{ itemId: i.id, temp: 'hot', label: i.name + ' ساخنة' }, { itemId: i.id, temp: 'cold', label: i.name + ' باردة' }]
      : [{ itemId: i.id, temp: null, label: i.name }]);

  let hint: string;
  if (atTable) hint = s.payFirst ? 'الدفع أولاً الليلة: ادفع عند الكاشير ليبدأ التحضير.' : 'اطلب الآن وادفع لاحقاً. كل ما تطلبه يُضاف إلى حساب طاولتك، وتُستخدم المكافآت عند المحاسبة.';
  else if (!session) hint = 'سجّل دخولك لتكسب الأختام والنقاط من هذا الطلب.';
  else if (usedFree) hint = 'كوبك المجاني ضمن هذا الطلب. تبدأ بعده بطاقة جديدة.';
  else if (ready) hint = 'كوبك المجاني جاهز. اختره من القائمة أعلاه.';
  else if (t.qualifies) hint = 'هذا الطلب يضيف ختماً إلى بطاقتك بعد الدفع.';
  else hint = 'أضف ' + sar(s.stampMin - t.total) + ' ليُحتسب الطلب ختماً. الحد الأدنى ' + sar(s.stampMin) + '.';

  const submit = async (joined = !!service.joined) => {
    if (atTable) {
      setBusy(true);
      setError('');
      try {
        // حساب مفتوح لم يبدأه هذا الجوال: يؤكد العميل أنه مع أصحابه قبل أن يدخل طلبه فيه
        if (!joined && tab?.table !== service.table && (await api.tableState(service.table!)).open) { setJoin(true); setBusy(false); return; }
        const g = await api.placeTableOrder(service.table!, lines.map(({ l: { key: _key, ...rest } }) => rest), session?.token ?? null);
        clearCart();
        setTab({ token: g.token, table: g.table });
        void reloadMenu();
        nav('/tab/' + g.token, { replace: true });
      } catch (e) {
        await reloadMenu();
        setError(String(e).includes('ITEM_UNAVAILABLE') ? '' : errorText(e));
        setBusy(false);
      }
      return;
    }
    if (!session) { nav('/login?next=/cart'); return; }
    setBusy(true);
    setError('');
    try {
      const order = await api.placeOrder(session.token, {
        lines: lines.map(({ l: { key: _key, ...rest } }) => rest),
        service, payMethod: pay, usePoints: usePoints && !rewardsLater, freeCup: usedFree ? free : null,
      });
      clearCart();
      setLastOrderId(order.id);
      void reloadMenu();
      await refreshMe();
      nav(order.status === 'awaiting_payment' ? '/pay/' + order.id : '/order/' + order.id, { replace: true });
    } catch (e) {
      await reloadMenu();
      setError(String(e).includes('ITEM_UNAVAILABLE') ? '' : errorText(e));
      setBusy(false);
    }
  };

  let cta: string;
  if (atTable) cta = 'أرسل الطلب · ' + sar(t.total);
  else if (!session) cta = 'سجّل الدخول لإتمام الطلب';
  else if (!svcReady) cta = 'حدد طاولتك أولاً';
  else if (t.total === 0) cta = 'أرسل الطلب';
  else if (pay === 'cashier') cta = 'أرسل الطلب وادفع عند الكاشير';
  else cta = 'متابعة إلى الدفع · ' + sar(t.total);

  return (
    <div className="screen">
      <Head title="السلة" back="/menu" extra={lines.length ? <button type="button" className="head-text" onClick={() => setSure(true)}>تفريغ</button> : null} />
      {sure && lines.length ? (
        <div className="card ask" role="alert">
          <b>تفريغ السلة كاملة؟</b>
          <div className="two"><button type="button" className="btn btn-red" onClick={() => { clearCart(); setFree(null); setSure(false); }}>فرّغ السلة</button><button type="button" className="btn btn-soft" onClick={() => setSure(false)}>تراجع</button></div>
        </div>
      ) : null}
      <ServiceBar onOpen={() => setSvcOpen(true)} />
      {tab && atTable && tab.table === service.table ? <Link to={'/tab/' + tab.token} className="btn-text" style={{ alignSelf: 'flex-start' }}>ما طلبته حتى الآن</Link> : null}

      <ClosedNotice />
      {dropped.length > 0 ? (
        <div className="error row" role="alert">
          <span>نفد وحذفناه من سلتك: <b>{dropped.join('، ')}</b></span>
          <button type="button" className="btn-text" style={{ color: 'inherit', flexShrink: 0 }} onClick={clearDropped}>حسناً</button>
        </div>
      ) : null}

      {empty && !ready ? (
        <div className="dashed">
          <span>سلتك فارغة</span>
          <Link to="/menu" className="btn btn-olive">تصفح القائمة</Link>
        </div>
      ) : null}

      <div className={lines.length || usedFree ? 'card lines' : ''}>
        {lines.map(({ l: line, v }) => (
          <div className="line" key={line.key}>
            <ItemArt item={menu.items.find((i) => i.id === line.itemId)!} className="thumb" />
            <div className="grow">
              <div style={{ fontWeight: 700 }}>{v!.title}</div>
              {v!.meta ? <div className="small mute">{v!.meta}</div> : null}
              <div className="qty small-qty">
                <button type="button" aria-label={'إنقاص ' + v!.title} disabled={line.qty <= 1} onClick={() => setQty(line.key, line.qty - 1)}>−</button>
                <span className="num">{line.qty}</span>
                <button type="button" aria-label={'زيادة ' + v!.title} disabled={line.qty >= (menu.items.find((i) => i.id === line.itemId)?.sizes[line.sizeIndex]?.stock ?? 50)} onClick={() => setQty(line.key, line.qty + 1)}>+</button>
              </div>
            </div>
            <div className="row" style={{ gap: 6, flexShrink: 0 }}>
              <span className="num" style={{ fontSize: 13 }}>{sar(v!.unit * line.qty)}</span>
              <button type="button" className="icon-btn bare" aria-label={'حذف ' + v!.title} onClick={() => removeLine(line.key)}><Icon name="close" size={18} /></button>
            </div>
          </div>
        ))}
        {usedFree ? (
          <div className="line">
            <div><div style={{ fontWeight: 600 }}>{freeOptions.find((o) => o.itemId === free!.itemId && o.temp === free!.temp)?.label}</div><div className="small mute">كوبك المجاني</div></div>
            <div className="row" style={{ gap: 6, flexShrink: 0 }}>
              <span style={{ fontSize: 13 }}>مجاناً</span>
              <button type="button" className="icon-btn bare" aria-label="إزالة الكوب المجاني" onClick={() => setFree(null)}><Icon name="close" size={18} /></button>
            </div>
          </div>
        ) : null}
      </div>

      {lines.length ? <Link to="/menu" className="btn btn-soft more-items"><Icon name="plus" size={18} /> أضف أصنافاً أخرى</Link> : null}

      {pair ? (
        <section className="pair" aria-label="إضافة مقترحة">
          <h2>{pair.kind === 'sweet' ? 'ما رأيك بشيء حلو معه؟' : 'وماذا تشرب معه؟'}</h2>
          <div>{pair.items.map((i) => (
            <button key={i.id} type="button" aria-label={'أضف ' + i.name + '، ' + priceFrom(i)} onClick={() => { const q = quickLine(menu, i); if (q) addLines([q]); else setPick(i); }}>
              <ItemArt item={i} /><span className="grow"><b>{i.name}</b><span className="num">{priceFrom(i)}</span></span><span className="plus"><Icon name="plus" size={18} /></span>
            </button>
          ))}</div>
        </section>
      ) : null}

      {ready ? (
        <div className="hero" style={{ borderRadius: 22, padding: 18 }}>
          <Waves />
          <div className="inner" style={{ gap: 12 }}>
            <div><div style={{ fontSize: 16, fontWeight: 600 }}>اكتملت أختامك</div><div className="small soft">اختر كوبك المجاني</div></div>
            <div className="wrap">
              {freeOptions.map((o) => {
                const on = free?.itemId === o.itemId && free?.temp === o.temp;
                return (
                  <button key={o.label} type="button" className="chip" aria-pressed={on}
                    style={on ? { background: '#F4F3EE', borderColor: '#F4F3EE', color: '#4A5230' } : { background: 'transparent', borderColor: '#A9B39A', color: '#F5EFE4' }}
                    onClick={() => setFree(on ? null : { itemId: o.itemId, temp: o.temp })}>{o.label}</button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {session && !rewardsLater && maxDiscount > 0 && lines.length > 0 ? (
        <button type="button" className="service-bar" aria-pressed={usePoints} style={usePoints ? { background: 'var(--sage)', borderColor: 'var(--olive)' } : undefined}
          onClick={() => setUsePoints(!usePoints)}>
          <span><b>استخدم نقاطي</b><br /><span className="small num" style={{ color: 'var(--sage-ink)' }}>رصيدك {l.points} نقطة، تساوي {sar(maxDiscount)}</span></span>
          <span className="action">{usePoints ? 'مفعّل' : 'تفعيل'}</span>
        </button>
      ) : null}

      {!empty ? (
        <>
          <div className="card summary">
            <div className="row" style={{ color: 'var(--sage-ink)' }}><span>المجموع</span><span className="num">{sar(t.subtotal)}</span></div>
            {t.discount > 0 ? <div className="row" style={{ color: 'var(--sage-ink)' }}><span>خصم النقاط</span><span className="num">− {sar(t.discount)}</span></div> : null}
            <div className="row total"><span>الإجمالي</span><span className="num">{sar(t.total)}</span></div>
            <div className="hint">{hint}</div>
          </div>

          {t.total > 0 && !atTable ? (
            <div className="stack">
              <span className="label">طريقة الدفع</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                <button type="button" className={'chip block' + (pay === 'cashier' ? ' on' : '')} aria-pressed={pay === 'cashier'} onClick={() => setPay('cashier')}>عند الكاشير</button>
                {ONLINE ? <button type="button" className={'chip block' + (pay === 'online' ? ' on' : '')} aria-pressed={pay === 'online'} onClick={() => setPay('online')}>دفع إلكتروني</button> : null}
              </div>
              {service.type === 'takeaway' && pay === 'cashier' ? (
                <span className="small" style={{ color: 'var(--sage-ink)' }}>{waits ? 'يبدأ التحضير حين تضغط «وصلت» عند دخولك.' : s.approveTakeaway ? 'يؤكد الكاشير طلبك خلال لحظات فيبدأ التحضير، وتدفع عند الاستلام.' : 'يبدأ التحضير فوراً، وتدفع عند الاستلام.'}</span>
              ) : null}
            </div>
          ) : null}

          {error ? <div className="error" role="alert">{error}</div> : null}
          <button type="button" className="btn btn-ink btn-block" disabled={busy || closed || (!svcReady && (atTable || !!session))} onClick={() => void submit()}>
            {busy ? 'جارٍ إرسال الطلب' : closed ? (s.ordersPaused ? 'الطلب متوقف مؤقتاً' : 'المقهى مغلق الآن') : cta}
          </button>
        </>
      ) : null}

      {join ? (
        <Sheet label="حساب الطاولة" onClose={() => setJoin(false)}>
          <JoinPanel table={service.table!} onBrowse={() => setJoin(false)} onJoin={() => { setService({ joined: true }); setJoin(false); void submit(true); }} />
        </Sheet>
      ) : null}
      {pick ? <ItemSheet item={pick} initialTemp={null} onClose={() => setPick(null)} /> : null}
      {svcOpen ? <ServiceSheet onClose={() => setSvcOpen(false)} /> : null}
    </div>
  );
}
