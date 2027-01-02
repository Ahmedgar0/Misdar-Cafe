import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Category, Item } from '../lib/types';

/** أسماء القائمة تُكتب أحياناً بالتشكيل، فنقارنها بدونه */
const norm = (s: string) => s.replace(/[\u064B-\u0652]/g, '').replace(/[أإآ]/g, 'ا');

/** صورة الاستوديو الأقرب إلى الصنف، تظهر حتى يضيف المالك صورته */
function productOf(i: Pick<Item, 'name' | 'hot' | 'cold'>): string {
  const n = norm(i.name);
  const has = (...w: string[]) => w.some((x) => n.includes(x));
  if (/(^|\s)(ال)?بن(\s|$)|محصول|محاصيل/.test(n)) return 'bag';
  if (/صينية|جبنة في جبنة/.test(n)) return 'tray';
  if (/فنج[اي]|فناج/.test(n)) return 'fanajin-2';
  if (has('سودانية')) return 'jebena-2';
  if (has('جبن')) return 'pot-2';
  if (has('مقنن')) return 'muq';
  if (has('شيك')) return 'shake';
  if (has('كركد')) return i.cold && !i.hot ? 'karkadi' : 'karkhot';
  if (has('يانسون')) return 'yansoon';
  if (has('شاي') && has('اخضر')) return 'greentea';
  if (has('تبلدي', 'قنقليز', 'قونقليز')) return 'tabaldi';
  if (has('عرديب', 'تمر هندي')) return 'aradeeb';
  if (has('ليمون')) return 'lemon';
  if (has('برتقال')) return 'orange';
  if (has('مانجو')) return 'mango';
  if (has('افوكادو')) return 'avocado';
  if (has('شاي')) return has('حليب') ? 'milktea' : 'redtea';
  if (has('لقيمات')) return 'luq';
  if (has('بسبوسة')) return 'basbousa';
  if (has('كنافة')) return 'kunafa';
  if (has('اصابع', 'صباع')) return 'asabe';
  if (has('كعب')) return 'kaab';
  if (has('باسطة', 'بسطة', 'بقلاوة')) return 'baklava';
  if (has('كيك', 'تورتة')) return 'cake';
  if (has('كريم كرام')) return 'flan';
  if (has('كوكيز', 'بسكويت')) return 'cookie';
  if (has('مديدة')) return has('دخن') ? 'mdokhn' : has('تمر', 'بلح') ? 'mtamr' : has('مشكل') ? 'mmix' : 'madeeda';
  if (has('ماتشا')) return 'matcha';
  if (has('اسبريسو')) return 'espresso';
  if (has('سبانيش', 'ايس', 'مثلج')) return 'iced';
  if (has('كابتشينو')) return 'capp';
  if (has('نسكافيه')) return 'nescafe';
  if (has('امريكانو', 'قهوة', 'مقطرة', 'فلتر')) return 'black';
  return i.cold && !i.hot ? 'iced' : i.hot ? 'latte' : 'cookie';
}
export const productSrc = (name: string) => `/products/${name}.webp`;

/** رابط صورة الصنف: من الخادم مباشرة، وفي الوضع التجريبي من قاعدة المتصفح */
export function useItemImage(id: string, rev: number): string | null {
  const [demo, setDemo] = useState<string | null>(null);
  const isDemo = api.mode === 'demo';
  useEffect(() => {
    if (!isDemo) return;
    let alive = true;
    if (rev) void api.itemImage(id).then((x) => { if (alive) setDemo(x ? `data:${x.mime};base64,${x.data}` : null); }).catch(() => {});
    else setDemo(null);
    return () => { alive = false; };
  }, [id, rev, isDemo]);
  if (!rev) return null;
  return isDemo ? demo : `/img/${id}?v=${rev}`;
}

/** صورة المالك تملأ الإطار، وصورة الاستوديو مقصوصة على خلفية شفافة */
export function ItemArt({ item, className = '', eager = false }: { item: Item; className?: string; eager?: boolean }) {
  const own = useItemImage(item.id, item.image);
  const [failed, setFailed] = useState<string | null>(null);
  const photo = own && failed !== own;
  return (
    <span className={'art ' + className + (photo ? ' photo' : '')}>
      <img src={photo ? own : productSrc(productOf(item))} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async"
        onError={() => { if (photo) setFailed(own); }} />
    </span>
  );
}

/** لون القسم وصورته من اسمه، وإلا فمن أول أصنافه */
export function categoryLook(c: Category, items: Item[]): { tone: string; img: string } {
  const n = norm(c.name);
  if (/(^|\s)(ال)?بن(\s|$)|محصول|محاصيل/.test(n)) return { tone: 'latte', img: productSrc('beans') };
  if (/اوان|ادوات|جبن/.test(n)) return { tone: 'sage', img: productSrc('pot-2') };
  if (n.includes('مشروبات سودانية')) return { tone: 'rose', img: productSrc('karkadi') };
  if (n.includes('سودان')) return { tone: 'sage', img: productSrc('jebena-2') };
  if (/عصير|عصائر|شيك/.test(n)) return { tone: 'honey', img: productSrc('orange') };
  if (n.includes('باسط')) return { tone: 'honey', img: productSrc('baklava') };
  if (n.includes('مديد')) return { tone: 'latte', img: productSrc('mdokhn') };
  if (n.includes('شاي')) return { tone: 'rose', img: productSrc('redtea') };
  if (n.includes('قهوة')) return { tone: 'latte', img: productSrc('cups') };
  if (/حل[اىو]|حلويات/.test(n)) return { tone: 'honey', img: productSrc('luq') };
  const first = items.find((i) => i.categoryId === c.id);
  const tones = ['latte', 'sage', 'honey', 'rose'];
  return { tone: tones[c.sort % 4] ?? 'latte', img: productSrc(first ? productOf(first) : 'latte') };
}
