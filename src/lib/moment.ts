import type { CartLine, Category, Item, Menu, Order } from './types';
import { describeCartLine, menuSections, onSale, reorderLines } from './format';
import { defaultChoices } from './pricing';

export type DayPart = 'morning' | 'noon' | 'evening' | 'night';
type Line = Omit<CartLine, 'key'>;

const norm = (s: string) => s.replace(/[\u064B-\u0652]/g, '').replace(/[أإآ]/g, 'ا');
export const riyadhHour = (d = new Date()): number => (d.getUTCHours() + 3) % 24;
export function dayPart(h = riyadhHour()): DayPart {
  return h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'noon' : h >= 17 && h < 21 ? 'evening' : 'night';
}
export const GREETING: Record<DayPart, [string, string]> = {
  morning: ['صباح الخير', 'ابدأ يومك بفنجان قهوة سودانية.'],
  noon: ['نهارك سعيد', 'استراحة قصيرة مع فنجان قهوة سودانية.'],
  evening: ['مساء الخير', 'حان وقت القهوة السودانية.'],
  night: ['سهرة سعيدة', 'ولا تكتمل بلا قهوة سودانية.'],
};
/** ما يناسب كل وقت، بالترتيب */
const PICKS: Record<DayPart, RegExp[]> = {
  morning: [/شاي.*حليب/, /لقيمات/, /مقنن/, /لاتيه/],
  noon: [/كركدي بارد/, /ليمون/, /سبانيش|مثلج|بارد/, /كوكيز/],
  evening: [/جبنة في جبنة/, /باسط/, /مقنن/, /لقيمات/],
  night: [/جبنة في جبنة/, /باسط/, /شاي احمر/, /لقيمات/, /كابتشينو/],
};
export const sellable = (i: Item): boolean => i.available && i.sizes.some(onSale);

/** شرائح المميز: صنفان يناسبان الوقت، ثم ما ميّزه المالك */
export function heroItems(menu: Menu, part: DayPart, max = 5): { opener: Item | null; items: Item[] } {
  const all = menuSections(menu).flatMap((c) => c.items).filter(sellable);
  const goods = menuSections(menu, 'store').flatMap((c) => c.items).filter(sellable);
  const opener = all.find((i) => norm(i.name).includes('قهوة سودانية')) ?? null;
  const picks = PICKS[part].map((r) => all.find((i) => i !== opener && r.test(norm(i.name)))).filter((i): i is Item => !!i).slice(0, 2);
  const featured = [...all, ...goods].filter((i) => i.featured);
  const items = [...new Set([...picks, ...featured])].filter((i) => i !== opener);
  return { opener, items: (items.length || opener ? items : all).slice(0, opener ? max - 1 : max) };
}

const sign = (ls: Line[]) => JSON.stringify(ls.map((l) => [l.itemId, l.sizeIndex, l.temp, l.qty, l.note, l.choices.map((c) => [c.groupId, [...c.optionIndexes].sort()])]).map((x) => JSON.stringify(x)).sort());
/** أكثر ما يتكرر من طلبات العميل، وإلا فآخرها. الأسعار من القائمة الحالية */
export function usualOrder(menu: Menu, orders: Order[]): { lines: Line[]; total: number; repeated: boolean } | null {
  const seen = new Map<string, { lines: Line[]; n: number }>();
  for (const o of orders) {
    if (o.status === 'cancelled' || o.status === 'refunded') continue;
    const lines = reorderLines(menu, o).filter((l) => describeCartLine(menu, { ...l, key: '' }));
    if (!lines.length) continue;
    const k = sign(lines), e = seen.get(k);
    if (e) e.n++; else seen.set(k, { lines, n: 1 });
  }
  let best: { lines: Line[]; n: number } | null = null;
  for (const e of seen.values()) if (!best || e.n > best.n) best = e;
  if (!best) return null;
  return { lines: best.lines, repeated: best.n > 1, total: best.lines.reduce((a, l) => a + describeCartLine(menu, { ...l, key: '' })!.unit * l.qty, 0) };
}

/** صنف بحجم واحد وتقديم واحد يُضاف بضغطة. null = يحتاج اختياراً */
export function quickLine(menu: Menu, item: Item): Line | null {
  const priced = item.sizes.map((z, k) => ({ z, k })).filter((x) => onSale(x.z));
  if (priced.length !== 1 || (item.hot && item.cold)) return null;
  // نكهة بلا خيار «سادة» لا نختارها عن العميل
  if (menu.groups.some((g) => !g.multi && item.groupIds.includes(g.id) && !/سادة|بدون|عادي|متوسط|وسط|كامل|خفيف/.test(g.options[g.defaultIndex]?.label ?? 'سادة'))) return null;
  return { itemId: item.id, sizeIndex: priced[0].k, temp: null, note: '', qty: 1, choices: defaultChoices(menu, item, null) };
}

const SWEET = /لقيمات|كوكيز|باسط|بسطة|بقلاوة|مديدة|كيك|كنافة|اصابع|كعب الغزال|كريم كرام/;
function course(i: Item, cats: Category[]): 'sweet' | 'drink' | null {
  const c = cats.find((x) => x.id === i.categoryId);
  if (!c || c.kind === 'store') return null;
  if (SWEET.test(norm(i.name)) || /حل[اىو]|باسط|مديد/.test(norm(c.name))) return 'sweet';
  return i.hot || i.cold || /قهوة|شاي|مشروب|عصير|عصائر/.test(norm(c.name)) ? 'drink' : null;
}
/** ما ينقص الطلب: حلا لمن طلب مشروباً، ومشروب لمن طلب حلا */
export function pairing(menu: Menu, cart: Pick<CartLine, 'itemId'>[], part: DayPart): { kind: 'sweet' | 'drink'; items: Item[] } | null {
  const has = new Set(cart.map((l) => menu.items.find((i) => i.id === l.itemId)).map((i) => (i ? course(i, menu.categories) : null)));
  const kind = has.has('drink') && !has.has('sweet') ? 'sweet' : has.has('sweet') && !has.has('drink') ? 'drink' : null;
  if (!kind) return null;
  const rank = (i: Item) => { const n = norm(i.name), k = PICKS[part].findIndex((r) => r.test(n)); return k >= 0 ? k : n.includes('قهوة سودانية') ? 0.5 : i.featured ? 10 : 20; };
  const items = menuSections(menu).flatMap((c) => c.items).filter((i) => sellable(i) && course(i, menu.categories) === kind)
    .map((i, k) => ({ i, k })).sort((a, b) => rank(a.i) - rank(b.i) || a.k - b.k).slice(0, 2).map((x) => x.i);
  return items.length ? { kind, items } : null;
}
