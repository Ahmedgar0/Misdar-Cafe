import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { menuSections, onSale, storeShown } from '../lib/format';
import type { Banner, Item, Menu } from '../lib/types';
import { categoryLook, ItemArt, productSrc } from './ItemArt';

/** صنف الإعلان إن كان ظاهراً ومتاحاً */
function bannerItem(menu: Menu, b: Banner): Item | null {
  if (!b.target?.startsWith('item:')) return null;
  const id = b.target.slice(5);
  return [...menuSections(menu), ...menuSections(menu, 'store')].flatMap((c) => c.items).find((i) => i.id === id && i.available && i.sizes.some(onSale)) ?? null;
}
export function bannerLive(menu: Menu, b: Banner): boolean {
  if (!b.enabled || !b.title) return false;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
  if (b.until && b.until < today) return false;
  if (b.target?.startsWith('item:')) return !!bannerItem(menu, b);
  return b.target !== 'store' || storeShown(menu);
}

export function BannerCard({ menu, banner, onItem, tone = '' }: { menu: Menu; banner: Banner; onItem?: (i: Item) => void; tone?: string }) {
  const item = bannerItem(menu, banner);
  const store = banner.target === 'store' || (item && menu.categories.find((c) => c.id === item.categoryId)?.kind === 'store');
  const cat = item ? menu.categories.find((c) => c.id === item.categoryId) : menuSections(menu, store ? 'store' : 'menu', !!store)[0];
  const look = cat ? categoryLook(cat, menu.items) : null;
  const own = banner.target === 'rewards' ? { to: '/rewards', cta: 'بطاقة القهوة', img: productSrc('cups') } : banner.target === 'profile' ? { to: '/profile', cta: 'سجّل يومك', img: productSrc('jebena-2') } : null;
  const img = own?.img ?? look?.img;
  const inner = <>
    <span className="promo-text"><b>{banner.title}</b>{banner.text ? <span>{banner.text}</span> : null}<i>{item ? 'اطلبه' : own ? own.cta : store ? 'تصفّح المتجر' : 'تصفّح القائمة'}</i></span>
    {item ? <ItemArt item={item} /> : img ? <span className="art"><img src={img} alt="" /></span> : null}
  </>;
  return item ? <button type="button" className={'promo ' + tone} onClick={() => onItem?.(item)}>{inner}</button>
    : <Link to={own?.to ?? (store ? '/store' : '/menu')} className={'promo ' + tone}>{inner}</Link>;
}

const TONES = ['latte', 'sage', 'honey', 'rose'];

/** شرائح يسحبها العميل بيده. لا تتحرك وحدها فلا تفوته وهو يقرأ */
export function BannerRail({ menu, onItem }: { menu: Menu; onItem: (i: Item) => void }) {
  const rail = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const live = menu.settings.banners.filter((b) => bannerLive(menu, b));
  if (!live.length) return null;
  const go = (k: number) => {
    const el = rail.current, x = el?.children[k] as HTMLElement | undefined;
    if (el && x) el.scrollTo({ left: x.offsetLeft + x.offsetWidth - el.clientWidth + 18, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const onScroll = () => {
    const el = rail.current, x = el?.children[0] as HTMLElement | undefined;
    if (el && x) setAt(Math.min(live.length - 1, Math.round(Math.abs(el.scrollLeft) / (x.offsetWidth + 12))));
  };
  return (
    <section aria-label="العروض والجديد">
      <div className={'promos' + (live.length === 1 ? ' one' : '')} ref={rail} onScroll={onScroll}>
        {live.map((b, k) => <BannerCard key={k} menu={menu} banner={b} onItem={onItem} tone={TONES[k % 4]} />)}
      </div>
      {live.length > 1 ? <div className="dots flow">{live.map((b, k) => <button key={k} type="button" aria-label={'العرض ' + (k + 1) + ': ' + b.title} aria-current={k === at} onClick={() => go(k)}><span /></button>)}</div> : null}
    </section>
  );
}
