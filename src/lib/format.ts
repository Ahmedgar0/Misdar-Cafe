import { groupApplies } from './pricing';
import type { CartLine, Category, DayHours, Item, Menu, Order, OrderLine, Pickup, Service, Size, Temp } from './types';

export const sar = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(2)) + ' ر.س';
/** حجم مسعَّر ولم تنفد كميته */
export const onSale = (z: Size | undefined): z is Size & { price: number } => !!z && z.price != null && (z.stock == null || z.stock > 0);
/** أقل سعر للصنف، مسبوقاً بـ«من» إن تعددت أحجامه */
export function priceFrom(i: Item): string {
  const p = i.sizes.filter(onSale).map((z) => z.price);
  return (p.length > 1 ? 'من ' : '') + sar(Math.min(...p));
}
export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
/** الأقسام الظاهرة بأصنافها مرتبة. قسم القائمة الفارغ لا يظهر للعميل، وقسم المتجر الفارغ يظهر «قريباً» حين تطلبه soon */
export function menuSections(menu: Menu, kind: Category['kind'] = 'menu', soon = false): (Category & { items: Item[] })[] {
  return menu.categories.filter((c) => c.visible && c.kind === kind).sort((a, b) => a.sort - b.sort)
    .map((c) => ({ ...c, items: menu.items.filter((i) => i.categoryId === c.id).sort((a, b) => a.sort - b.sort) }))
    .filter((c) => soon || c.items.length > 0);
}
/** المتجر يظهر ما دام فيه قسم ظاهر، ولو لم تُضف منتجاته بعد */
export const storeShown = (menu: Menu): boolean => menu.categories.some((c) => c.kind === 'store' && c.visible);
/** أسطر طلب سابق جاهزة للسلة، مما لا يزال متاحاً */
export function reorderLines(menu: Menu, o: Order): Omit<CartLine, 'key'>[] {
  const shown = new Set(menu.categories.filter((c) => c.visible).map((c) => c.id));
  return o.lines.filter((l) => !l.voided && menu.items.some((i) => i.id === l.itemId && i.available && shown.has(i.categoryId) && onSale(i.sizes[l.sizeIndex])))
    .map((l) => ({ itemId: l.itemId, sizeIndex: l.sizeIndex, temp: l.temp, note: l.note, qty: l.qty, choices: l.choices.map((c) => ({ groupId: c.groupId, optionIndexes: c.optionIndexes })) }));
}
export const tempLabel = (t: Temp | null): string => (t === 'hot' ? 'ساخن' : t === 'cold' ? 'بارد' : '');

export const PICKUP_LABEL: Record<Pickup, string> = {
  now: 'الآن', '15': 'بعد 15 دقيقة', '30': 'بعد 30 دقيقة', arrive: 'عند وصولي',
};

export function serviceSummary(s: Service): string {
  if (s.type === 'dinein') {
    if (s.table != null) return 'محلي · طاولة ' + s.table;
    return s.later ? 'محلي · عند وصولك' : 'محلي · حدد طاولتك';
  }
  return 'سفري · الاستلام ' + PICKUP_LABEL[s.pickup];
}

export function orderWhere(o: Order): string {
  if (o.serviceType === 'dinein') return o.table != null ? 'محلي · طاولة ' + o.table : 'محلي · بانتظار الوصول';
  return 'سفري · ' + PICKUP_LABEL[o.pickup];
}

export interface LineView {
  title: string;
  meta: string;
  unit: number;
}

/** وقت الاستلام الذي اختاره العميل، محسوباً من لحظة الطلب */
export function pickupAt(o: Pick<Order, 'createdAt' | 'pickup' | 'serviceType'>): string {
  if (o.serviceType !== 'takeaway' || (o.pickup !== '15' && o.pickup !== '30')) return '';
  return new Date(new Date(o.createdAt).getTime() + Number(o.pickup) * 60000).toLocaleTimeString('ar-SA-u-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' });
}

export const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export function clock(t: string): string {
  const [h, m] = t.split(':').map(Number);
  return (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? ' ص' : ' م');
}
export const riyadhDay = (): number => DAYS_EN.indexOf(new Date().toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Riyadh' }));
const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export function dayText(d: DayHours | undefined): string {
  if (!d || d.closed) return 'مغلق';
  return d.open === d.close ? 'على مدار اليوم' : 'من ' + clock(d.open) + ' إلى ' + clock(d.close);
}

/** ملح يزيد على 5 غرامات في الحصة يستوجب وسم الملّاحة */
export function nutritionText(z: Size | undefined): string {
  if (!z) return '';
  return [
    z.kcal != null ? z.kcal + ' سعرة حرارية' : '',
    z.walk != null ? 'مشي ' + z.walk + ' دقيقة لحرقها' : '',
    z.caffeine != null ? 'كافيين ' + z.caffeine + ' ملجم' : '',
    z.salt != null && z.salt > 5 ? 'عالي الملح' : '',
  ].filter(Boolean).join(' · ');
}

export const CHANNEL_LABEL: Record<string, string> = { online: 'طلبات الموقع', pos: 'بيع مباشر', table: 'حسابات الطاولات' };

/** وصف سطر السلة من القائمة الحالية. يعيد null إن حُذف الصنف أو لم يعد صالحاً */
export function describeCartLine(menu: Menu, l: CartLine): LineView | null {
  const item = menu.items.find((i) => i.id === l.itemId);
  if (!item || !item.available) return null;
  const size = item.sizes[l.sizeIndex];
  if (!onSale(size)) return null;
  const temp = item.hot && item.cold ? l.temp : null;
  let unit = size.price;
  const meta: string[] = [];
  if (temp) meta.push(tempLabel(temp));
  for (const c of l.choices) {
    const g = menu.groups.find((x) => x.id === c.groupId);
    if (!g || !groupApplies(item, g, temp)) continue;
    for (const i of g.multi ? c.optionIndexes : c.optionIndexes.slice(0, 1)) {
      const o = g.options[i];
      if (!o) return null;
      unit += o.price || 0;
      meta.push(o.label);
    }
  }
  if (item.noteTitle && l.note.trim()) meta.push('الوصف: ' + l.note.trim());
  return { title: item.sizes.length > 1 ? item.name + ' · ' + size.label : item.name, meta: meta.join('، '), unit };
}

export function describeOrderLine(l: OrderLine): { title: string; meta: string } {
  const meta: string[] = [];
  if (l.temp) meta.push(tempLabel(l.temp));
  l.choices.forEach((c) => meta.push(...c.labels));
  if (l.note) meta.push('الوصف: ' + l.note);
  const name = l.sizeLabel ? l.name + ' · ' + l.sizeLabel : l.name;
  return { title: l.qty > 1 ? name + ' × ' + l.qty : name, meta: meta.join('، ') };
}

export function stampMessage(stamps: number, need: number): string {
  const left = need - stamps;
  if (left <= 0) return 'كوبك المجاني جاهز في طلبك القادم';
  if (left === 1) return 'باقي طلب واحد لكوبك المجاني';
  if (left === 2) return 'باقي طلبان لكوبك المجاني';
  return 'باقي ' + left + ' طلبات لكوبك المجاني';
}

export function timeAgo(iso: string): string {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return 'الآن';
  if (m < 60) return 'قبل ' + m + ' د';
  const h = Math.round(m / 60);
  if (h < 24) return 'قبل ' + h + ' س';
  return new Date(iso).toLocaleDateString('ar-SA', { day: 'numeric', month: 'short' });
}
