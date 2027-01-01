import { useEffect } from 'react';
import { menuSections, onSale } from '../lib/format';
import { PAGES, SITE } from '../lib/seo';
import type { Menu } from '../lib/types';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** بيانات المقهى والقائمة بصيغة schema.org */
function cafe(menu: Menu) {
  const s = menu.settings;
  const a = s.address;
  return {
    '@context': 'https://schema.org', '@type': 'CafeOrCoffeeShop', '@id': SITE + '/#cafe', name: s.storeName, alternateName: 'Bunn 249',
    url: SITE, image: SITE + '/og.png', logo: SITE + '/icon-512.png', servesCuisine: ['قهوة سودانية', 'قهوة مختصة'], currenciesAccepted: 'SAR',
    address: { '@type': 'PostalAddress', addressCountry: 'SA', addressLocality: a.city || 'الرياض', ...(a.district ? { addressRegion: a.district } : {}), ...(a.street ? { streetAddress: a.street } : {}) },
    ...(s.phone ? { telephone: s.phone } : {}), ...(s.email ? { email: s.email } : {}), ...(s.mapUrl ? { hasMap: s.mapUrl } : {}),
    sameAs: ['https://x.com/bunn249', 'https://www.snapchat.com/add/bunn249cafe'],
    ...(s.hours.enabled ? { openingHoursSpecification: s.hours.days.flatMap((d, i) => (d.closed ? [] : [{ '@type': 'OpeningHoursSpecification', dayOfWeek: DAYS[i], opens: d.open, closes: d.close }])) } : {}),
    hasMenu: { '@type': 'Menu', url: SITE + '/menu', hasMenuSection: menuSections(menu).map((c) => ({
      '@type': 'MenuSection', name: c.name, hasMenuItem: c.items.filter((i) => i.sizes.some(onSale)).map((i) => ({
        '@type': 'MenuItem', name: i.name, ...(i.description ? { description: i.description } : {}),
        offers: i.sizes.filter(onSale).map((z) => ({ '@type': 'Offer', price: z.price, priceCurrency: 'SAR', ...(i.sizes.length > 1 ? { name: z.label } : {}) })),
      })) })) },
  };
}

export function Seo({ menu, path }: { menu: Menu | null; path: string }) {
  useEffect(() => {
    const p = PAGES[path];
    document.title = p?.title ?? 'بن 249';
    document.querySelector('meta[name="description"]')?.setAttribute('content', (p ?? PAGES['/']).description);
    let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!p) { link?.remove(); return; }
    if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.append(link); }
    link.href = SITE + path;
  }, [path]);
  return menu && PAGES[path] ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(cafe(menu)).replace(/</g, '\\u003c') }} /> : null;
}
