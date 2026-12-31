import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Footer } from '../components/Footer';
import { ItemArt } from '../components/ItemArt';
import { ItemSheet } from '../components/ItemSheet';
import { Logo } from '../components/Logo';
import { ServiceSheet } from '../components/ServiceSheet';
import { ClosedNotice, ServiceBar, WaiterButton, Waves } from '../components/ui';
import { describeCartLine, nutritionText, sar } from '../lib/format';
import { defaultChoices } from '../lib/pricing';
import type { Item } from '../lib/types';
import { useApp } from '../state';

export function MenuPage() {
  const { menu, service, tab, cart, addLines, removeLine } = useApp();
  const [svcOpen, setSvcOpen] = useState(false);
  const [open, setOpen] = useState<{ item: Item; size?: number } | null>(null);
  const [active, setActive] = useState('');
  const [added, setAdded] = useState<{ item: Item; size: number; text: string } | null>(null);
  const tabs = useRef<HTMLElement>(null);

  // قسم بلا أصناف لا يظهر للعميل
  const sections = useMemo(() => (menu?.categories ?? []).filter((c) => c.visible).sort((a, b) => a.sort - b.sort)
    .map((c) => ({ ...c, items: menu!.items.filter((i) => i.categoryId === c.id).sort((a, b) => a.sort - b.sort) }))
    .filter((c) => c.items.length > 0), [menu]);

  // القسم الظاهر هو المحدد في الشريط الثابت
  useEffect(() => {
    const spot = () => {
      const line = (tabs.current?.getBoundingClientRect().bottom ?? 0) + 24;
      let cur = sections[0]?.id ?? '';
      for (const s of sections) if ((document.getElementById('sec-' + s.id)?.getBoundingClientRect().top ?? Infinity) <= line) cur = s.id;
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4 && window.scrollY > 0) cur = sections[sections.length - 1]?.id ?? cur;
      setActive(cur);
    };
    spot();
    window.addEventListener('scroll', spot, { passive: true });
    return () => window.removeEventListener('scroll', spot);
  }, [sections]);
  useEffect(() => {
    const bar = tabs.current;
    const el = bar?.querySelector<HTMLElement>('[aria-current="true"]');
    if (bar && el && bar.scrollWidth > bar.clientWidth) bar.scrollBy({ left: el.getBoundingClientRect().left + el.offsetWidth / 2 - bar.getBoundingClientRect().left - bar.clientWidth / 2 });
  }, [active]);
  useEffect(() => {
    if (!added) return;
    const h = window.setTimeout(() => setAdded(null), 6000);
    return () => window.clearTimeout(h);
  }, [added]);

  if (!menu) return null;
  const atTable = service.type === 'dinein' && service.table != null;
  const mine = tab && atTable && tab.table === service.table ? tab : null;
  const canOrder = (i: Item) => i.available && i.sizes.some((z) => z.price != null);
  const featured = sections.flatMap((s) => s.items).filter((i) => i.featured && canOrder(i)).slice(0, 3);
  const views = cart.map((l) => ({ l, v: describeCartLine(menu, l) })).filter((x) => x.v);
  const total = views.reduce((a, x) => a + x.v!.unit * x.l.qty, 0);
  const count = views.reduce((a, x) => a + x.l.qty, 0);
  const all = sections.flatMap((s) => s.items);

  const jump = (id: string) => {
    const el = document.getElementById('sec-' + id);
    if (!el) return;
    const y = el.getBoundingClientRect().top + window.scrollY - (tabs.current?.offsetHeight ?? 0) - 8;
    window.scrollTo({ top: y, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  // ضغطة على الحجم تضيفه بالخيارات المعتادة. ما يُقدَّم ساخناً وبارداً يحتاج اختياراً
  const quick = (item: Item, size: number) => {
    if (item.hot && item.cold) { setOpen({ item, size }); return; }
    const line = { itemId: item.id, sizeIndex: size, temp: null, note: '', qty: 1, choices: defaultChoices(menu, item, null) };
    addLines([line]);
    const v = describeCartLine(menu, { ...line, key: '' });
    setAdded({ item, size, text: v ? v.title + (v.meta ? '، ' + v.meta : '') : item.name });
  };
  const customize = () => {
    if (!added) return;
    const last = [...cart].reverse().find((l) => l.itemId === added.item.id && l.sizeIndex === added.size);
    if (last) removeLine(last.key);
    setOpen({ item: added.item, size: added.size });
    setAdded(null);
  };

  return (
    <div className={'menu' + (count ? ' has-cart' : '')}>
      {atTable ? (
        <header className="menu-head">
          <Waves stroke="#5B643E" />
          <div className="row">
            <Link to="/" aria-label="الرئيسية" style={{ color: '#F4F3EE', display: 'flex' }}><Logo height={50} dark /></Link>
            <WaiterButton table={service.table} compact />
          </div>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div>
              <h1>أهلاً بك</h1>
              <p>{menu.settings.payFirst ? 'اطلب من مكانك، وادفع عند الكاشير ليبدأ التحضير.' : 'اطلب من مكانك، ونوصله إلى طاولتك.'}</p>
            </div>
            <button type="button" className="table-no" onClick={() => setSvcOpen(true)} aria-label={'طاولة ' + service.table + '، تغيير'}>
              <span>طاولة</span><b className="num">{service.table}</b>
            </button>
          </div>
        </header>
      ) : (
        <div className="menu-pad" style={{ paddingTop: 20 }}>
          <h1 className="title" style={{ marginBottom: 14 }}>القائمة</h1>
          <ServiceBar onOpen={() => setSvcOpen(true)} />
        </div>
      )}

      <div className="menu-pad stack" style={{ gap: 12, paddingTop: 16 }}>
        <ClosedNotice />
        {mine ? <Link to={'/tab/' + mine.token} className="card-sage row" style={{ textDecoration: 'none', color: 'inherit' }}><b>حساب طاولتك مفتوح</b><span className="action">عرض</span></Link> : null}
        {featured.length > 1 ? (
          <section>
            <h2 className="section-title">ابدأ من هنا</h2>
            <div className="feat" style={{ gridTemplateColumns: `repeat(${featured.length}, minmax(0, 1fr))` }}>
              {featured.map((i) => (
                <button key={i.id} type="button" onClick={() => setOpen({ item: i })}>
                  <ItemArt item={i} className="art wide" />
                  <b>{i.name}</b>
                  <span className="small num">{priceFrom(i)}</span>
                </button>
              ))}
            </div>
          </section>
        ) : null}
      </div>

      <nav className="menu-tabs" aria-label="أقسام القائمة" ref={tabs}>
        {sections.map((s) => <button key={s.id} type="button" aria-current={active === s.id} onClick={() => jump(s.id)}>{s.name}</button>)}
      </nav>

      <div className="menu-pad">
        {sections.map((s) => (
          <section key={s.id} id={'sec-' + s.id} className="menu-sec">
            <h2>{s.name}</h2>
            {s.items.map((i) => {
              const priced = i.sizes.map((z, k) => ({ z, k })).filter((x) => x.z.price != null);
              const off = !canOrder(i);
              const facts = nutritionText(priced[0]?.z);
              return (
                <article key={i.id} className={'item' + (off ? ' off' : '')}>
                  <button type="button" className="item-open" disabled={off} onClick={() => setOpen({ item: i })}>
                    <span className="grow">
                      <span className="name">{i.name}</span>
                      {i.description ? <span className="desc">{i.description}</span> : null}
                      {facts ? <span className="desc small">{priced.length > 1 ? priced[0].z.label + ': ' : ''}{facts}</span> : null}
                      {off ? <span className="desc"><b>{i.available ? 'السعر لاحقاً' : 'نفد اليوم'}</b></span> : null}
                    </span>
                  </button>
                  <button type="button" className="item-pic" disabled={off} tabIndex={-1} aria-hidden="true" onClick={() => setOpen({ item: i })}><ItemArt item={i} /></button>
                  {off ? null : (
                    <div className="wrap">
                      {priced.map(({ z, k }) => (
                        <button key={k} type="button" className="chip" onClick={() => quick(i, k)} aria-label={'أضف ' + i.name + (priced.length > 1 ? ' ' + z.label : '') + '، ' + sar(z.price!)}>
                          <span aria-hidden="true">+</span>{priced.length > 1 ? z.label + ' ' : ''}<b className="num">{sar(z.price!)}</b>
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        ))}
        {sections.length === 0 ? <div className="dashed">لا توجد أصناف بعد.</div> : null}
        <div className="stack" style={{ marginTop: 20 }}>
          {all.some((i) => i.sizes.some((z) => z.kcal != null)) ? <p className="small mute">يحتاج البالغون إلى 2000 سعرة حرارية في المتوسط يومياً، وتختلف الاحتياجات الفردية من السعرات الحرارية من شخص إلى آخر.</p> : null}
          {all.some((i) => i.sizes.some((z) => z.caffeine != null)) ? <p className="small mute">الحد الأعلى للكافيين 400 ملجم يومياً للبالغين، و200 ملجم للحوامل.</p> : null}
          <Footer />
        </div>
      </div>

      {count ? (
        <div className="cart-dock">
          {added ? <div className="toast" role="status"><span>أُضيف: {added.text}</span><button type="button" onClick={customize}>تعديل</button></div> : null}
          <Link to="/cart" className="cart-bar">
            <span className="row" style={{ gap: 12 }}><span className="cart-n num">{count}</span>راجع وأرسل</span><span className="num">{sar(total)}</span>
          </Link>
        </div>
      ) : null}
      {svcOpen ? <ServiceSheet onClose={() => setSvcOpen(false)} /> : null}
      {open ? <ItemSheet item={open.item} initialSize={open.size} initialTemp={null} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

function priceFrom(i: Item): string {
  const p = i.sizes.filter((z) => z.price != null).map((z) => z.price!);
  return (p.length > 1 ? 'من ' : '') + sar(Math.min(...p));
}
