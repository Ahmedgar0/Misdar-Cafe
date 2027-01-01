import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Footer } from '../components/Footer';
import { BannerCard, BannerRail } from '../components/Banner';
import { CafeCard } from '../components/CafeCard';
import { categoryLook, ItemArt } from '../components/ItemArt';
import { ItemSheet } from '../components/ItemSheet';
import { Logo } from '../components/Logo';
import { ServiceSheet } from '../components/ServiceSheet';
import { ActiveOrders, ClosedNotice, Icon, StampRow, WaiterButton, Waves } from '../components/ui';
import { api } from '../lib/api';
import { describeOrderLine, menuSections, onSale, priceFrom, reorderLines, sar, serviceSummary, storeShown, stampMessage } from '../lib/format';
import type { Item, Order } from '../lib/types';
import { useApp } from '../state';

export function Home() {
  const { menu, session, loyalty, service, setService, addLines, tab } = useApp();
  const nav = useNavigate();
  const [svcOpen, setSvcOpen] = useState(false);
  const [open, setOpen] = useState<Item | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [slide, setSlide] = useState(0);
  const rail = useRef<HTMLDivElement>(null);
  const last = orders.find((x) => x.lines.length > 0 && x.status !== 'cancelled') ?? null;

  useEffect(() => {
    if (!session) { setOrders([]); return; }
    let alive = true;
    const load = () => api.myOrders(session.token).then((o) => { if (alive) setOrders(o); }).catch(() => {});
    void load();
    const h = window.setInterval(() => void load(), 15000);
    return () => { alive = false; window.clearInterval(h); };
  }, [session]);

  // «طلبك الأخير» يصل بعد التحميل ويدخل أولاً، فنعيد الشريط إلى بدايته
  const lastId = last?.id;
  useEffect(() => { if (lastId) rail.current?.scrollTo({ left: 0 }); }, [lastId]);

  if (!menu) return null;
  const s = menu.settings;
  const sections = menuSections(menu);
  const sellable = (i: Item) => i.available && i.sizes.some(onSale);
  const orderable = sections.flatMap((c) => c.items).filter(sellable);
  const goods = menuSections(menu, 'store').flatMap((c) => c.items).filter(sellable);
  const featured = [...orderable, ...goods].filter((i) => i.featured).slice(0, 5);
  const heroes = featured.length ? featured : orderable.slice(0, 3);
  const more = orderable.filter((i) => !heroes.includes(i)).filter((i, k, a) => a.findIndex((x) => x.name === i.name) === k);
  // نأخذ من كل قسم صنفاً قبل أن نكرر قسماً
  const tryThese = sections.map((c) => more.filter((i) => i.categoryId === c.id)).reduce<Item[][]>((rows, list) => {
    list.forEach((i, k) => { (rows[k] ??= []).push(i); });
    return rows;
  }, []).flat().slice(0, 6);
  const lastItem = last ? menu.items.find((i) => i.id === last.lines[0].itemId) ?? null : null;
  const slides = heroes.length + (last && lastItem ? 1 : 0);

  const reorder = () => {
    if (!last) return;
    addLines(reorderLines(menu, last));
    nav('/cart');
  };
  const go = (k: number) => {
    const el = rail.current?.children[k] as HTMLElement | undefined;
    rail.current?.scrollTo({ left: el ? el.offsetLeft : 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const onRail = () => {
    const r = rail.current;
    if (r) setSlide(Math.round(Math.abs(r.scrollLeft) / r.clientWidth));
  };
  const dine = service.type === 'dinein';

  return (
    <div className="home">
      <header className="top">
        <Logo height={51} />
        {session && loyalty ? (
          <Link to="/rewards" className="pill"><b className="num">{loyalty.points}</b> نقطة</Link>
        ) : (
          <Link to="/login" className="pill">تسجيل الدخول</Link>
        )}
      </header>

      <div className="pad stack notices">
        <ClosedNotice />
        <ActiveOrders orders={orders} />
        {tab ? (
          <Link to={'/tab/' + tab.token} className="card-sage row" style={{ textDecoration: 'none', color: 'inherit' }}>
            <span><b>حساب طاولتك مفتوح</b><br /><span className="small" style={{ color: 'var(--sage-ink)' }}>تابع طلباتك أو اطلب الحساب</span></span>
            <span className="action">عرض</span>
          </Link>
        ) : null}
      </div>

      {slides ? (
        <section className="stage" aria-label="المميز">
          <div className="rail" ref={rail} onScroll={onRail}>
            {last && lastItem ? (
              <div className="slide">
                <div className="slide-head"><h2>طلبك الأخير</h2><p>{last.lines.map((l) => describeOrderLine(l).title).join('، ')}</p></div>
                <ItemArt item={lastItem} eager />
                <button type="button" className="slide-cta" onClick={reorder}><span>اطلبه الآن</span><span className="num">{sar(last.subtotal)}</span></button>
              </div>
            ) : null}
            {heroes.map((i, k) => (
              <div className="slide" key={i.id}>
                <div className="slide-head"><h2>{i.name}</h2></div>
                <ItemArt item={i} eager={k === 0} />
                <button type="button" className="slide-cta" onClick={() => setOpen(i)}><span>اطلب</span><span className="num">{priceFrom(i)}</span></button>
              </div>
            ))}
          </div>
          {slides > 1 ? (
            <div className="dots">
              {Array.from({ length: slides }, (_, k) => <button key={k} type="button" aria-label={'الشريحة ' + (k + 1)} aria-current={k === slide} onClick={() => go(k)}><span /></button>)}
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="pad">
        <div className="switch" role="group" aria-label="طريقة الطلب">
          <button type="button" aria-pressed={!dine} onClick={() => setService({ type: 'takeaway', table: null, tableSource: null, later: false })}>سفري</button>
          <button type="button" aria-pressed={dine} onClick={() => { setService({ type: 'dinein' }); if (!dine) setSvcOpen(true); }}>في المقهى</button>
        </div>
        <button type="button" className="svc-line" onClick={() => setSvcOpen(true)}><span>{serviceSummary(service)}</span><b>تغيير</b></button>
        {dine ? <WaiterButton table={service.table} /> : null}
      </div>

      <BannerRail menu={menu} onItem={setOpen} />

      <section className="pad sec">
        <h2 className="h2">القائمة</h2>
        <div className="tiles">
          {sections.map((c) => {
            const look = categoryLook(c, menu.items);
            return (
              <Link key={c.id} to={'/menu?cat=' + c.id} className={'tile ' + look.tone}>
                <b>{c.name}</b>
                <span>{c.items.slice(0, 2).map((i) => i.name).join('، ')}</span>
                <img src={look.img} alt="" loading="lazy" decoding="async" />
              </Link>
            );
          })}
        </div>
      </section>

      {tryThese.length > 2 ? <Shelf title="جرّبها أولاً" items={tryThese} onOpen={setOpen} /> : null}
      {goods.length ? <Shelf title="من المتجر" more="/store" items={goods.slice(0, 8)} onOpen={setOpen} />
        : storeShown(menu) ? <div className="pad sec"><BannerCard menu={menu} banner={{ enabled: true, title: 'المتجر', text: 'بن وأواني جبنة تستلمها من المقهى. قريباً', target: 'store' }} /></div> : null}

      <div className="pad sec">
        <Link to="/rewards" className="loyal">
          <Waves />
          <span className="loyal-text">
            <b>{session && loyalty && loyalty.stamps > 0 ? stampMessage(loyalty.stamps, s.stampsForFree) : 'كوب مجاني بعد كل ' + s.stampsForFree + ' طلبات'}</b>
            <span>{session ? 'ختم لكل طلب يبلغ ' + sar(s.stampMin) : 'سجّل دخولك لتجمع الأختام'}</span>
          </span>
          <StampRow stamps={loyalty?.stamps ?? 0} need={s.stampsForFree} bare />
        </Link>
      </div>
      <div className="pad sec">
        <CafeCard s={s} />
        <Footer />
      </div>

      {svcOpen ? <ServiceSheet onClose={() => setSvcOpen(false)} /> : null}
      {open ? <ItemSheet item={open} initialTemp={null} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

function Shelf({ title, items, onOpen, more }: { title: string; items: Item[]; onOpen: (i: Item) => void; more?: string }) {
  return (
    <section className="sec">
      <div className="pad row"><h2 className="h2">{title}</h2>{more ? <Link to={more} className="btn-text shelf-more">الكل</Link> : null}</div>
      <div className="shelf">
        {items.map((i) => (
          <button key={i.id} type="button" onClick={() => onOpen(i)}>
            <span className="shelf-pic"><ItemArt item={i} /><span className="add" aria-hidden="true"><Icon name="plus" size={18} /></span></span>
            <b>{i.name}</b>
            <span className="num mute">{priceFrom(i)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
