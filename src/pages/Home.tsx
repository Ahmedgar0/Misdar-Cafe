import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Footer } from '../components/Footer';
import { BannerRail } from '../components/Banner';
import { CafeCard } from '../components/CafeCard';
import { categoryLook, ItemArt, productSrc } from '../components/ItemArt';
import { JebenaPour } from '../components/JebenaPour';
import { ItemSheet } from '../components/ItemSheet';
import { Logo } from '../components/Logo';
import { ServiceSheet } from '../components/ServiceSheet';
import { ActiveOrders, ClosedNotice, Icon, StampRow, WaiterButton, Waves } from '../components/ui';
import { api } from '../lib/api';
import { describeCartLine, menuSections, priceFrom, sar, serviceSummary, storeShown, stampMessage } from '../lib/format';
import { dayPart, GREETING, heroItems, usualOrder } from '../lib/moment';
import type { Item, Order } from '../lib/types';
import { useApp } from '../state';

export function Home() {
  const { menu, session, loyalty, profile, service, addLines, tab } = useApp();
  const nav = useNavigate();
  const [svcOpen, setSvcOpen] = useState(false);
  const [open, setOpen] = useState<Item | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [slide, setSlide] = useState(0);
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!session) { setOrders([]); return; }
    let alive = true;
    const load = () => api.myOrders(session.token).then((o) => { if (alive) setOrders(o); }).catch(() => {});
    void load();
    const h = window.setInterval(() => void load(), 15000);
    return () => { alive = false; window.clearInterval(h); };
  }, [session]);

  if (!menu) return null;
  const s = menu.settings;
  const sections = menuSections(menu);
  const part = dayPart();
  const { opener, items: heroes } = heroItems(menu, part);
  const usual = usualOrder(menu, orders);
  const slides = heroes.length + (opener ? 1 : 0);
  const [hello, line] = GREETING[part];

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
        {session ? (
          <Link to="/rewards" className="pill">{loyalty ? <><b className="num">{loyalty.points}</b> نقطة</> : 'مكافآتي'}</Link>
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
        <section className={'stage ' + part} aria-label="المميز">
          <div className="rail" ref={rail} onScroll={onRail}>
            {opener ? (
              <div className="slide">
                <div className="slide-head"><h2>{hello}{profile?.name ? <><br />{profile.name}</> : null}</h2><p>{line}</p></div>
                <JebenaPour />
                <button type="button" className="slide-cta" onClick={() => setOpen(opener)}><span>اطلب</span><span className="num">{priceFrom(opener)}</span></button>
              </div>
            ) : null}
            {heroes.map((i, k) => (
              <div className="slide" key={i.id}>
                <div className="slide-head"><h2>{i.name}</h2>{i.description ? <p>{i.description}</p> : null}</div>
                <ItemArt item={i} eager={k === 0 && !opener} />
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

      {usual ? (
        <section className="usual" aria-label={usual.repeated ? 'طلبك المعتاد' : 'طلبك الأخير'}>
          <span className="usual-art">{usual.lines.slice(0, 2).map((l, k) => <ItemArt key={k} item={menu.items.find((i) => i.id === l.itemId)!} />)}</span>
          <span className="grow"><b>{usual.repeated ? 'طلبك المعتاد' : 'طلبك الأخير'}</b><span>{usual.lines.map((l) => { const v = describeCartLine(menu, { ...l, key: '' })!; return (l.qty > 1 ? l.qty + ' × ' : '') + v.title; }).join('، ')}</span></span>
          <button type="button" onClick={() => { addLines(usual.lines); nav('/cart'); }}><span>اطلبه</span><span className="num">{sar(usual.total)}</span></button>
        </section>
      ) : null}

      <BannerRail menu={menu} onItem={setOpen} />

      <section className="pad sec">
        <div className="heading"><h2>القائمة</h2>
          <button type="button" className="svc-pill" onClick={() => setSvcOpen(true)}>{serviceSummary(service)}<Icon name="down" size={16} /></button></div>
        {dine ? <div style={{ margin: '4px 0 22px', display: 'grid', justifyItems: 'center' }}><WaiterButton table={service.table} /></div> : null}
        <div className="rounds">
          {sections.map((c) => {
            const look = categoryLook(c, menu.items);
            return <Link key={c.id} to={'/menu?cat=' + c.id}><span className={'round ' + look.tone}><img src={look.img} alt="" loading="lazy" decoding="async" /></span><b>{c.name}</b></Link>;
          })}
          {storeShown(menu) ? <Link to="/store"><span className="round sun"><img src={productSrc('beans')} alt="" loading="lazy" decoding="async" /></span><b>المتجر</b></Link> : null}
        </div>
      </section>

      <div className="pad sec">
        <Link to="/rewards" className="loyal">
          <Waves />
          <span className="loyal-text">
            <b>{session && loyalty && loyalty.stamps > 0 ? stampMessage(loyalty.stamps, s.stampsForFree) : 'كوب مجاني بعد كل ' + s.stampsForFree + ' طلبات'}</b>
            <span>{session ? 'ختم لكل طلب يبلغ ' + sar(s.stampMin) : 'سجّل دخولك لتجمع الأختام'}</span>
          </span>
          <StampRow stamps={loyalty?.stamps ?? 0} need={s.stampsForFree} bare />
        </Link>
        <CafeCard s={s} />
        <Footer />
      </div>

      {svcOpen ? <ServiceSheet onClose={() => setSvcOpen(false)} /> : null}
      {open ? <ItemSheet item={open} initialTemp={null} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

