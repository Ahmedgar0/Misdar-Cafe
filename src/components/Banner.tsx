import { Link } from 'react-router-dom';
import { menuSections, onSale } from '../lib/format';
import type { Banner, Item, Menu } from '../lib/types';
import { categoryLook, ItemArt } from './ItemArt';

/** صنف الإعلان إن كان ظاهراً ومتاحاً */
function bannerItem(menu: Menu, b: Banner): Item | null {
  if (!b.target?.startsWith('item:')) return null;
  const id = b.target.slice(5);
  return [...menuSections(menu), ...menuSections(menu, 'store')].flatMap((c) => c.items).find((i) => i.id === id && i.available && i.sizes.some(onSale)) ?? null;
}
export function bannerLive(menu: Menu, b: Banner = menu.settings.banner): boolean {
  if (!b.enabled || !b.title) return false;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
  if (b.until && b.until < today) return false;
  if (b.target?.startsWith('item:')) return !!bannerItem(menu, b);
  return b.target !== 'store' || menuSections(menu, 'store').length > 0;
}

export function BannerCard({ menu, banner = menu.settings.banner, onItem }: { menu: Menu; banner?: Banner; onItem?: (i: Item) => void }) {
  const item = bannerItem(menu, banner);
  const store = banner.target === 'store' || (item && menu.categories.find((c) => c.id === item.categoryId)?.kind === 'store');
  const cat = item ? menu.categories.find((c) => c.id === item.categoryId) : menuSections(menu, store ? 'store' : 'menu')[0];
  const look = cat ? categoryLook(cat, menu.items) : null;
  const inner = <>
    <span className="promo-text"><b>{banner.title}</b>{banner.text ? <span>{banner.text}</span> : null}<i>{item ? 'اطلبه' : store ? 'تصفّح المتجر' : 'تصفّح القائمة'}</i></span>
    {item ? <ItemArt item={item} /> : look ? <span className="art"><img src={look.img} alt="" /></span> : null}
  </>;
  return item ? <button type="button" className="promo" onClick={() => onItem?.(item)}>{inner}</button>
    : <Link to={store ? '/store' : '/menu'} className="promo">{inner}</Link>;
}
