import { useState } from 'react';
import { ItemSheet } from '../components/ItemSheet';
import { Link } from 'react-router-dom';
import { Footer } from '../components/Footer';
import { ServiceSheet } from '../components/ServiceSheet';
import { ClosedNotice, Icon, ServiceBar, WaiterButton } from '../components/ui';
import { nutritionText, sar } from '../lib/format';
import type { Item, Temp } from '../lib/types';
import { useApp } from '../state';

type Filter = 'all' | Temp;
const FILTERS: [Filter, string][] = [['all', 'الكل'], ['hot', 'ساخن'], ['cold', 'بارد']];

export function MenuPage() {
  const { menu, service, tab } = useApp();
  const [svcOpen, setSvcOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [cat, setCat] = useState('all');
  const [open, setOpen] = useState<Item | null>(null);
  if (!menu) return null;

  // قسم بلا أصناف لا يظهر للعميل
  const cats = menu.categories.filter((c) => c.visible && menu.items.some((i) => i.categoryId === c.id)).sort((a, b) => a.sort - b.sort);
  const visible = new Set(cats.map((c) => c.id));
  const items = menu.items
    .filter((i) => visible.has(i.categoryId))
    .filter((i) => cat === 'all' || i.categoryId === cat)
    .filter((i) => (filter === 'all' ? true : filter === 'hot' ? i.hot : i.cold))
    .sort((a, b) => a.sort - b.sort);

  return (
    <div className="screen" style={{ gap: 14 }}>
      <h1 className="title">القائمة</h1>
      <ClosedNotice />
      {service.type === 'dinein' && service.table != null ? (
        <>
          <ServiceBar onOpen={() => setSvcOpen(true)} />
          {tab?.table === service.table ? <Link to={'/tab/' + tab.token} className="card-sage row" style={{ textDecoration: 'none', color: 'inherit' }}><b>حساب طاولتك مفتوح</b><span className="action">عرض</span></Link> : null}
          <WaiterButton table={service.table} />
        </>
      ) : null}
      <div className="seg" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" className={filter === k ? 'on' : ''} aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}</button>
        ))}
      </div>
      <div className="wrap">
        <button type="button" className={'chip' + (cat === 'all' ? ' on' : '')} aria-pressed={cat === 'all'} onClick={() => setCat('all')}>الكل</button>
        {cats.map((c) => (
          <button key={c.id} type="button" className={'chip' + (cat === c.id ? ' on' : '')} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</button>
        ))}
      </div>
      <div>
        {items.map((it) => {
          const first = it.sizes.find((z) => z.price != null);
          return (
            <button key={it.id} type="button" className="menu-row" disabled={!it.available || !first} onClick={() => setOpen(it)}>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                <span className="name">{it.name}</span>
                <span className="wrap" style={{ gap: 6, alignItems: 'center' }}>
                  {it.description ? <span className="small mute">{it.description}</span> : null}
                  {it.hot && it.cold ? <span className="tag">ساخن أو بارد</span> : null}
                  {nutritionText(first) ? <span className="small mute">{it.sizes.length > 1 ? first!.label + ': ' : ''}{nutritionText(first)}</span> : null}
                  {!it.available ? <span className="small mute">نفد اليوم</span> : null}
                </span>
              </span>
              <span className="row" style={{ flexShrink: 0 }}>
                <span className="num" style={{ fontSize: 13, color: 'var(--sage-ink)' }}>
                  {first ? (it.sizes.filter((z) => z.price != null).length > 1 ? 'من ' : '') + sar(first.price as number) : 'السعر لاحقاً'}
                </span>
                <span className="plus"><Icon name="plus" size={18} /></span>
              </span>
            </button>
          );
        })}
      </div>
      {items.length === 0 ? <div className="dashed">لا توجد أصناف بهذا التصنيف.</div> : null}
      {items.some((i) => i.sizes.some((z) => z.kcal != null)) ? <p className="small mute">يحتاج البالغون إلى 2000 سعرة حرارية في المتوسط يومياً، وتختلف الاحتياجات الفردية من السعرات الحرارية من شخص إلى آخر.</p> : null}
      {items.some((i) => i.sizes.some((z) => z.caffeine != null)) ? <p className="small mute">الحد الأعلى للكافيين 400 ملجم يومياً للبالغين، و200 ملجم للحوامل.</p> : null}
      <Footer />
      {svcOpen ? <ServiceSheet onClose={() => setSvcOpen(false)} /> : null}
      {open ? <ItemSheet item={open} initialTemp={filter === 'all' ? null : filter} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}
