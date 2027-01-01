import { expect, it } from 'vitest';
import { dayPart, heroItems, pairing, riyadhHour, usualOrder } from './moment';
import type { Menu, Order } from './types';

const item = (id: string, name: string, cat: string, x = {}) => ({ id, name, categoryId: cat, description: '', sizes: [{ label: 'عادي', price: 5 }], hot: false, cold: false, groupIds: [], noteTitle: '', allergens: [], image: 0, featured: false, available: true, freeCupEligible: false, sort: 0, ...x });
const menu = {
  categories: [{ id: 'c', name: 'قهوة سودانية', sort: 0, visible: true, kind: 'menu' }, { id: 't', name: 'الشاي', sort: 1, visible: true, kind: 'menu' }, { id: 's', name: 'حلا', sort: 2, visible: true, kind: 'menu' }, { id: 'g', name: 'البن', sort: 3, visible: true, kind: 'store' }],
  groups: [], settings: {},
  items: [item('j', 'قهوة سودانية', 'c', { hot: true, featured: true }), item('m', 'شاي بالحليب', 't', { hot: true }), item('r', 'شاي أحمر', 't', { hot: true }), item('l', 'لقيمات', 's'), item('k', 'كوكيز', 's', { featured: true }), item('x', 'باسطة', 's', { available: false }), item('b', 'بن', 'g')],
} as unknown as Menu;
const order = (id: string, lines: [string, number][], status = 'done') => ({ id, status, lines: lines.map(([itemId, qty]) => ({ itemId, qty, sizeIndex: 0, temp: null, note: '', choices: [], unitPrice: 1 })) }) as unknown as Order;

it('وقت اليوم بتوقيت الرياض', () => {
  expect(riyadhHour(new Date('2027-01-01T22:30:00Z'))).toBe(1);
  expect([4, 5, 11, 12, 17, 21, 2].map(dayPart)).toEqual(['night', 'morning', 'morning', 'noon', 'evening', 'night', 'night']);
});
it('شرائح المميز: ما يناسب الوقت ثم ما ميّزه المالك، بلا نافد ولا تكرار', () => {
  const h = heroItems(menu, 'morning');
  expect([h.opener?.id, h.items.map((i) => i.id)]).toEqual(['j', ['m', 'l', 'k']]);
  expect(heroItems(menu, 'night').items.map((i) => i.id)).toEqual(['r', 'l', 'k']);
});
it('المعتاد هو الأكثر تكراراً، وسعره من القائمة الحالية', () => {
  const u = usualOrder(menu, [order('1', [['r', 1]]), order('2', [['j', 1], ['l', 2]]), order('3', [['l', 2], ['j', 1]]), order('4', [['r', 1]], 'cancelled')])!;
  expect([u.repeated, u.total, u.lines.map((l) => l.itemId)]).toEqual([true, 15, ['j', 'l']]);
  expect(usualOrder(menu, [order('1', [['r', 1]]), order('2', [['j', 1]])])).toMatchObject({ repeated: false, total: 5 });
  expect(usualOrder(menu, [order('1', [['x', 1]])])).toBeNull();
});
it('الإضافة المقترحة تكمل الناقص فقط', () => {
  const p = (...ids: string[]) => { const r = pairing(menu, ids.map((itemId) => ({ itemId })), 'morning'); return r && [r.kind, ...r.items.map((i) => i.id)]; };
  expect(p('j')).toEqual(['sweet', 'l', 'k']);
  expect(p('l')).toEqual(['drink', 'm', 'j']);
  expect([p('j', 'l'), p('b'), p()]).toEqual([null, null, null]);
});
