import { useEffect, useMemo, useRef, useState } from 'react';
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

/** القائمة: قسم واحد في كل مرة، يُختار من الدوائر في الأعلى */
export function MenuPage({ kind = 'menu' }: { kind?: 'menu' | 'store' }) {
  const store = kind === 'store';
  const { menu, service, tab, cart, addLines, removeLine } = useApp();
  const [params, setParams] = useSearchParams();
  const [svcOpen, setSvcOpen] = useState(false);
  const [open, setOpen] = useState<Item | null>(null);
  const [added, setAdded] = useState<{ item: Item; text: string } | null>(null);
  const top = useRef<HTMLDivElement>(null);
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

  if (!menu) return null;
  const at = Math.max(0, sections.findIndex((c) => c.id === params.get('cat')));
  const cur = sections[at];
  const next = sections.length > 1 ? sections[(at + 1) % sections.length] : null;
  const atTable = service.type === 'dinein' && service.table != null;
  const mine = tab && atTable && tab.table === service.table ? tab : null;
  const views = cart.map((l) => ({ l, v: describeCartLine(menu, l) })).filter((x) => x.v);
  const total = views.reduce((a, x) => a + x.v!.unit * x.l.qty, 0);
  const count = views.reduce((a, x) => a + x.l.qty, 0);
  const shown = cur?.items ?? [];

  const pick = (id: string, scroll = false) => {
    setParams({ cat: id }, { replace: true });
    if (scroll) window.scrollTo({ top: 0, behavior: 'auto' });
  };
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
    <div className={'menu' + (count ? ' has-cart' : '')} ref={top}>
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

      {sections.length > 1 ? <nav className={'cats' + (sections.length > 4 ? ' many' : '')} aria-label={store ? 'أقسام المتجر' : 'أقسام القائمة'} style={sections.length < 4 ? { gridTemplateColumns: `repeat(${sections.length}, minmax(0, 1fr))` } : undefined}>
        {sections.map((c) => {
          const look = categoryLook(c, menu.items);
          return (
            <button key={c.id} type="button" aria-current={c.id === cur?.id} onClick={() => pick(c.id)}>
              <span className={'cat-pic ' + look.tone}><img src={look.img} alt="" decoding="async" /></span>
              <span>{c.name}</span>
            </button>
          );
        })}
      </nav> : null}

      {cur ? (
        <section className="pad" key={cur.id}>
          <h2 className="h2">{cur.name}</h2>
          {!shown.length ? <div className={'soon ' + categoryLook(cur, menu.items).tone}><img src={categoryLook(cur, menu.items).img} alt="" /><b>قريباً</b><span>نجهّز منتجات هذا القسم. تابعنا لتعرف موعد توفرها.</span></div> : null}
          <div className="grid">
            {shown.map((i) => {
              const off = !i.available || !i.sizes.some(onSale);
              const facts = nutritionText(i.sizes.find(onSale));
              return (
                <article key={i.id} className={'prod' + (off ? ' off' : '')}>
                  <button type="button" className="prod-open" disabled={off} onClick={() => setOpen(i)}>
                    <ItemArt item={i} />
                    <b>{i.name}</b>
                    {i.description ? <span className="desc">{i.description}</span> : null}
                    {facts ? <span className="facts">{facts}</span> : null}
                    <span className="price num">{off ? (i.available && i.sizes.every((z) => z.price == null) ? 'السعر لاحقاً' : store ? 'نفدت الكمية' : 'نفد اليوم') : priceFrom(i)}</span>
                  </button>
                  {off ? null : <button type="button" className="add" aria-label={'أضف ' + i.name} onClick={() => quick(i)}><Icon name="plus" size={20} /></button>}
                </article>
              );
            })}
          </div>
          {next ? <button type="button" className="next" onClick={() => pick(next.id, true)}><span>التالي</span><b>{next.name}</b><Icon name="back" size={20} /></button> : null}
          <div className="stack" style={{ marginTop: 12 }}>
            {shown.some((i) => i.sizes.some((z) => z.kcal != null)) ? <p className="small mute">يحتاج البالغون إلى 2000 سعرة حرارية في المتوسط يومياً، وتختلف الاحتياجات الفردية من السعرات الحرارية من شخص إلى آخر.</p> : null}
            {shown.some((i) => i.sizes.some((z) => z.caffeine != null)) ? <p className="small mute">الحد الأعلى للكافيين 400 ملجم يومياً للبالغين، و200 ملجم للحوامل.</p> : null}
            <Footer />
          </div>
        </section>
      ) : <div className="pad"><div className="dashed">{store ? 'المتجر يُجهَّز. عد إلينا قريباً.' : 'لا توجد أصناف بعد.'}</div></div>}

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
