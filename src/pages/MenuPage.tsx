import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Footer } from '../components/Footer';
import { categoryLook, ItemArt } from '../components/ItemArt';
import { ItemSheet } from '../components/ItemSheet';
import { ServiceSheet } from '../components/ServiceSheet';
import { ClosedNotice, Icon, WaiterButton } from '../components/ui';
import { describeCartLine, menuSections, nutritionText, priceFrom, sar, serviceSummary, onSale } from '../lib/format';
import { defaultChoices } from '../lib/pricing';
import type { Item } from '../lib/types';
import { useApp } from '../state';

/** القائمة: الأقسام متتابعة بمسافات واسعة، والشريط العلوي يثبت ويتبع القسم الظاهر */
export function MenuPage({ kind = 'menu' }: { kind?: 'menu' | 'store' }) {
  const store = kind === 'store';
  const { menu, service, tab, cart, addLines, removeLine } = useApp();
  const [params, setParams] = useSearchParams();
  const [svcOpen, setSvcOpen] = useState(false);
  const [open, setOpen] = useState<Item | null>(null);
  const [added, setAdded] = useState<{ item: Item; text: string } | null>(null);
  const tabs = useRef<HTMLElement>(null);
  const [active, setActive] = useState('');
  /** أثناء القفز إلى قسم لا يتنقل التحديد بين ما يمر به */
  const jumping = useRef(0);
  const sections = useMemo(() => (menu ? menuSections(menu, kind, kind === 'store') : []), [menu, kind]);

  // رابط صنف شاركه عميل: يفتح قسمه وصفحته
  const wanted = params.get('item');
  useEffect(() => {
    if (!menu || !wanted) return;
    const hit = sections.flatMap((c) => c.items).find((i) => i.id === wanted);
    setParams(hit ? { cat: hit.categoryId } : {}, { replace: true });
    if (hit?.available && hit.sizes.some(onSale)) setOpen(hit);
  }, [menu, wanted, sections, setParams]);
  useEffect(() => {
    if (!added) return;
    const h = window.setTimeout(() => setAdded(null), 6000);
    return () => window.clearTimeout(h);
  }, [added]);

  const cat = params.get('cat');
  const jump = useCallback((id: string, smooth: boolean) => {
    const el = document.getElementById('cat-' + id);
    if (!el) return;
    setActive(id);
    jumping.current = Date.now() + (smooth ? 900 : 200);
    el.scrollIntoView({ behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto', block: 'start' });
  }, []);
  // رابط قسم بعينه، من الرئيسية مثلاً
  const ready = sections.length > 0;
  useEffect(() => {
    if (!ready) return;
    if (cat) jump(cat, false); else window.scrollTo(0, 0);
  }, [ready, cat, jump]);
  useEffect(() => {
    if (!sections.length) return;
    const spy = () => {
      if (Date.now() < jumping.current) return;
      const line = (tabs.current?.getBoundingClientRect().bottom ?? 60) + Math.min(200, window.innerHeight * 0.24);
      let now = sections[0].id;
      for (const c of sections) { const el = document.getElementById('cat-' + c.id); if (el && el.getBoundingClientRect().top <= line) now = c.id; }
      // آخر الصفحة: القسم الأخير قد لا يبلغ أعلاها
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4 && window.scrollY > 40) now = sections[sections.length - 1].id;
      setActive(now);
    };
    spy();
    window.addEventListener('scroll', spy, { passive: true });
    return () => window.removeEventListener('scroll', spy);
  }, [sections]);
  useEffect(() => {
    const bar = tabs.current, b = bar?.querySelector<HTMLElement>('[aria-current="true"]');
    if (bar && b) bar.scrollTo({ left: b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
  }, [active]);

  if (!menu) return null;
  const atTable = service.type === 'dinein' && service.table != null;
  const mine = tab && atTable && tab.table === service.table ? tab : null;
  const views = cart.map((l) => ({ l, v: describeCartLine(menu, l) })).filter((x) => x.v);
  const total = views.reduce((a, x) => a + x.v!.unit * x.l.qty, 0);
  const count = views.reduce((a, x) => a + x.l.qty, 0);
  const all = sections.flatMap((c) => c.items);
  // ما له حجم واحد وتقديم واحد يُضاف بضغطة، وغيره يفتح صفحته ليختار
  const quick = (item: Item) => {
    const priced = item.sizes.map((z, k) => ({ z, k })).filter((x) => onSale(x.z));
    if (priced.length !== 1 || (item.hot && item.cold)) { setOpen(item); return; }
    const line = { itemId: item.id, sizeIndex: priced[0].k, temp: null, note: '', qty: 1, choices: defaultChoices(menu, item, null) };
    addLines([line]);
    const v = describeCartLine(menu, { ...line, key: '' });
    setAdded({ item, text: v ? v.title + (v.meta ? '، ' + v.meta : '') : item.name });
  };
  const customize = () => {
    if (!added) return;
    const l = [...cart].reverse().find((x) => x.itemId === added.item.id);
    if (l) removeLine(l.key);
    setOpen(added.item);
    setAdded(null);
  };

  return (
    <div className={'menu' + (count ? ' has-cart' : '')}>
      <header className="top">
        {store ? (
          <div className="where"><h1>المتجر</h1><span>تطلبه من هنا، وتستلمه من المقهى</span></div>
        ) : atTable ? (
          <button type="button" className="where" onClick={() => setSvcOpen(true)}><span>أهلاً بك</span><h1>طاولة {service.table}</h1></button>
        ) : (
          <button type="button" className="where" onClick={() => setSvcOpen(true)}><h1>القائمة</h1><span>{serviceSummary(service)} · <b>تغيير</b></span></button>
        )}
        {atTable && !store ? <WaiterButton table={service.table} compact /> : null}
      </header>

      <div className="pad stack notices">
        <ClosedNotice />
        {mine && !store ? <Link to={'/tab/' + mine.token} className="card-sage row" style={{ textDecoration: 'none', color: 'inherit' }}><b>حساب طاولتك مفتوح</b><span className="action">عرض</span></Link> : null}
      </div>

      {sections.length > 1 ? <nav className="tabs-bar" ref={tabs} aria-label={store ? 'أقسام المتجر' : 'أقسام القائمة'}>
        {sections.map((c) => (
          <button key={c.id} type="button" aria-current={c.id === (active || sections[0].id)} onClick={() => jump(c.id, true)}>
            <img src={categoryLook(c, menu.items).img} alt="" decoding="async" />{c.name}
          </button>
        ))}
      </nav> : null}

      {sections.map((c, n) => {
        const look = categoryLook(c, menu.items);
        return (
          <section className="pad part" key={c.id} id={'cat-' + c.id} aria-label={c.name}>
            <div className="heading"><h2>{c.name}</h2></div>
            {!c.items.length ? <div className={'soon ' + look.tone}><img src={look.img} alt="" /><b>قريباً</b><span>نجهّز منتجات هذا القسم. تابعنا لتعرف موعد توفرها.</span></div> : null}
            <div className="grid">
              {c.items.map((i) => {
                const off = !i.available || !i.sizes.some(onSale);
                const facts = nutritionText(i.sizes.find(onSale));
                return (
                  <article key={i.id} className={'prod' + (off ? ' off' : '')}>
                    <button type="button" className="prod-open" disabled={off} onClick={() => setOpen(i)}>
                      <ItemArt item={i} eager={n === 0} />
                      <b>{i.name}</b>
                      {facts ? <span className="facts">{facts}</span> : null}
                    </button>
                    {off ? <span className="price gone">{i.available && i.sizes.every((z) => z.price == null) ? 'السعر لاحقاً' : 'غير متوفر حالياً'}</span>
                      : <button type="button" className="price num" aria-label={'أضف ' + i.name + '، ' + priceFrom(i)} onClick={() => quick(i)}>{priceFrom(i)}<Icon name="plus" size={16} /></button>}
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
      {!ready ? <div className="pad"><div className="dashed">{store ? 'المتجر يُجهَّز. عد إلينا قريباً.' : 'لا توجد أصناف بعد.'}</div></div> : null}
      <div className="pad stack" style={{ marginTop: 30 }}>
        {all.some((i) => i.sizes.some((z) => z.kcal != null)) ? <p className="small mute">يحتاج البالغون إلى 2000 سعرة حرارية في المتوسط يومياً، وتختلف الاحتياجات الفردية من السعرات الحرارية من شخص إلى آخر.</p> : null}
        {all.some((i) => i.sizes.some((z) => z.caffeine != null)) ? <p className="small mute">الحد الأعلى للكافيين 400 ملجم يومياً للبالغين، و200 ملجم للحوامل.</p> : null}
        <Footer />
      </div>

      {count ? (
        <div className="cart-dock">
          {added ? <div className="toast" role="status"><span>أُضيف: {added.text}</span><button type="button" onClick={customize}>تعديل</button></div> : null}
          <Link to="/cart" className="cart-bar"><span>{atTable ? 'راجع وأرسل' : 'عرض السلة'} ({count})</span><span className="num">{sar(total)}</span></Link>
        </div>
      ) : null}
      {svcOpen ? <ServiceSheet onClose={() => setSvcOpen(false)} /> : null}
      {open ? <ItemSheet item={open} initialTemp={null} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}
