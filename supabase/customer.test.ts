// تجربة العميل: السفري بقبول الكاشير، الإلغاء، أوقات العمل، والرفض بسبب.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

let db: PGlite;
const ids: Record<string, string> = {};
const OWNER = '00000000-0000-0000-0000-0000000000c1', CASH = '00000000-0000-0000-0000-0000000000c2', BAR = '00000000-0000-0000-0000-0000000000c3';
const as = (id: string) => db.exec(`select set_config('test.uid', '${id}', false)`);
async function rpc<T = any>(fn: string, ...args: unknown[]): Promise<T> {
  const r = await db.query<{ v: T }>(`select ${fn}(${args.map((_, i) => '$' + (i + 1)).join(', ')}) as v`, args.map((a) => (a && typeof a === 'object' ? JSON.stringify(a) : a)));
  return r.rows[0].v;
}
const line = (name: string, qty = 1) => ({ itemId: ids[name], sizeIndex: 0, temp: null, choices: [], note: '', qty });
const lines = (...l: object[]) => JSON.stringify(l);
const login = async (p: string) => (await rpc('login_with_phone', p, '1234')).token as string;
const takeaway = (pickup = '15', extra = {}) => ({ lines: [line('لاتيه')], service: { type: 'takeaway', pickup }, payMethod: 'cashier', ...extra });
const at = async (iso: string) => rpc<boolean>('store_open', iso);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table auth.users (id uuid primary key, email text);`);
  for (const [id, m] of [[OWNER, 'o'], [CASH, 'c'], [BAR, 'b']]) await db.query('insert into auth.users values ($1, $2)', [id, m + '@t.test']);
  const sql = (f: string) => readFileSync(new URL(`./${f}.sql`, import.meta.url), 'utf8');
  await db.exec(sql('schema'));
  await db.query('insert into staff (user_id) values ($1)', [OWNER]);
  for (const f of ['002_admin_pos', '003_open_tabs', '004_customer', '004_customer']) await db.exec(sql(f));
  for (const r of (await db.query<any>('select id, name from items')).rows) ids[r.name] = r.id;
  await as(OWNER);
  await rpc('staff_add_member', 'c@t.test', 'كاشير', 'cashier');
  await rpc('staff_add_member', 'b@t.test', 'باريستا', 'barista');
  await as(CASH);
  await rpc('staff_open_shift', 0);
});

describe('السفري من خارج المقهى', () => {
  it('يقبله الكاشير فيبدأ التحضير دون وصول، ويُحصَّل قبل التسليم', async () => {
    const tk = await login('0500000021');
    const o = await rpc('place_order', tk, takeaway());
    expect([o.status, o.customerVisits]).toEqual(['held', 0]);
    await as(BAR);
    await expect(rpc('staff_set_order_status', o.id, 'preparing')).rejects.toThrow('HELD');
    await expect(rpc('staff_order_accept', o.id)).rejects.toThrow('FORBIDDEN');
    await as(CASH);
    expect((await rpc('staff_alerts')).newOrders).toBe(1);
    await rpc('staff_order_accept', o.id);
    await expect(rpc('staff_order_accept', o.id)).rejects.toThrow('CLOSED');
    await rpc('staff_set_order_status', o.id, 'preparing');
    await expect(rpc('cancel_my_order', tk, o.id)).rejects.toThrow('STARTED');
    await rpc('staff_set_order_status', o.id, 'ready');
    await expect(rpc('staff_set_order_status', o.id, 'done')).rejects.toThrow('UNPAID');
    await rpc('staff_mark_paid', o.id, 'cash');
    await rpc('staff_set_order_status', o.id, 'done');
    const next = await rpc('place_order', tk, takeaway());
    expect([next.customerVisits, next.customerDropped]).toEqual([1, 0]);
    await rpc('staff_order_reject', next.id, 'نفد الحليب');
    const seen = await rpc('get_order', tk, next.id);
    expect([seen.status, seen.cancelReason, seen.customerCancelled]).toEqual(['cancelled', 'نفد الحليب', false]);
  });

  it('«عند وصولي» ينتظر الوصول، وإيقاف القبول يرسل الطلب مباشرة', async () => {
    const tk = await login('0500000022');
    const a = await rpc('place_order', tk, takeaway('arrive'));
    expect(a.status).toBe('waiting_arrival');
    expect((await rpc('mark_arrived', tk, a.id, null)).status).toBe('new');
    await as(OWNER);
    await rpc('staff_save_service', { approveTakeaway: false });
    expect((await rpc('place_order', tk, takeaway('now'))).status).toBe('new');
    await rpc('staff_save_service', { approveTakeaway: true });
  });

  it('العميل يلغي قبل التحضير فيعود رصيده، ولا يلغي طلب غيره', async () => {
    const tk = await login('0500000023');
    const other = await login('0500000024');
    await db.query(`update customers set points = 100, stamps = 3 where phone = '+966500000023'`);
    const o = await rpc('place_order', tk, takeaway('now', { usePoints: true, freeCup: { itemId: ids['قهوة سودانية'], temp: null } }));
    expect([o.discount, o.status]).toEqual([5, 'held']);
    await expect(rpc('cancel_my_order', other, o.id)).rejects.toThrow('NOT_FOUND');
    const c = await rpc('cancel_my_order', tk, o.id);
    expect([c.status, c.customerCancelled]).toEqual(['cancelled', true]);
    await rpc('cancel_my_order', tk, o.id);
    expect((await rpc('customer_me', tk)).loyalty).toEqual({ points: 100, stamps: 3 });
  });

  it('ثلاثة طلبات جارية حد أعلى', async () => {
    const tk = await login('0500000025');
    for (let i = 0; i < 3; i++) await rpc('place_order', tk, takeaway());
    await expect(rpc('place_order', tk, takeaway())).rejects.toThrow('ACTIVE_LIMIT');
  });
});

describe('حساب الطاولة', () => {
  it('إلغاء جولة قبل التحضير، وإغلاق الحساب إن فرغ', async () => {
    const a = await rpc('place_table_order', 6, lines(line('كوكيز')));
    const gone = await rpc('cancel_my_round', a.token, a.rounds[0].id);
    expect([gone.status, gone.total]).toEqual(['cancelled', 0]);
    const b = await rpc('place_table_order', 6, lines(line('كوكيز')));
    await as(CASH);
    const t = (await rpc<any[]>('staff_tabs')).find((x) => x.table === 6);
    await rpc('staff_tab_accept', t.id);
    const c = await rpc('place_table_order', 6, lines(line('إسبريسو')));
    await rpc('staff_set_order_status', b.rounds[0].id, 'preparing');
    await expect(rpc('cancel_my_round', b.token, b.rounds[0].id)).rejects.toThrow('STARTED');
    expect((await rpc('cancel_my_round', b.token, c.rounds[1].id)).total).toBe(5);
    await expect(rpc('cancel_my_round', a.token, c.rounds[0].id)).rejects.toThrow('TAB_CLOSED');
  });

  it('الرفض يصل للعميل بسببه', async () => {
    const a = await rpc('place_table_order', 7, lines(line('كوكيز')));
    const t = (await rpc<any[]>('staff_tabs')).find((x) => x.table === 7);
    await rpc('staff_tab_reject', t.id, 'الطاولة غير مشغولة');
    expect((await rpc('get_tab', a.token)).closeReason).toBe('الطاولة غير مشغولة');
  });
});

describe('أوقات العمل', () => {
  const day = (open: string, close: string, closed = false) => ({ open, close, closed });
  it('دوام بعد منتصف الليل ويوم مغلق', async () => {
    expect(await at('2027-01-03T02:00:00Z')).toBe(true);
    await as(OWNER);
    // الأحد 16:00 إلى 01:00، والاثنين مغلق
    await rpc('staff_save_service', { hours: { enabled: true, days: [day('16:00', '01:00'), day('16:00', '01:00', true), ...Array(5).fill(day('08:00', '23:00'))] } });
    expect(await at('2027-01-03T15:59:00+03:00')).toBe(false);
    expect(await at('2027-01-03T16:00:00+03:00')).toBe(true);
    expect(await at('2027-01-04T00:59:00+03:00')).toBe(true);
    expect(await at('2027-01-04T01:00:00+03:00')).toBe(false);
    expect(await at('2027-01-04T18:00:00+03:00')).toBe(false);
    expect(await at('2027-01-05T00:30:00+03:00')).toBe(false);
    expect(await at('2027-01-05T22:59:00+03:00')).toBe(true);
    expect(await at('2027-01-05T23:00:00+03:00')).toBe(false);
  });

  it('خارج الدوام: لا حساب جديد ولا سفري، والحساب المفتوح يكمل', async () => {
    const tk = await login('0500000026');
    await rpc('staff_save_service', { hours: { enabled: true, days: Array(7).fill(day('10:00', '11:00', true)) } });
    expect((await rpc('get_menu')).settings.openNow).toBe(false);
    await expect(rpc('place_order', tk, takeaway())).rejects.toThrow('STORE_CLOSED');
    await expect(rpc('place_table_order', 9, lines(line('كوكيز')))).rejects.toThrow('STORE_CLOSED');
    await rpc('place_table_order', 6, lines(line('كوكيز')));
    await rpc('staff_save_service', { hours: { enabled: false, days: [] , } }).then(() => { throw new Error('يجب أن يُرفض'); }, (e) => expect(String(e)).toContain('HOURS'));
    await rpc('staff_save_service', { hours: { enabled: false, days: Array(7).fill(day('10:00', '11:00')) }, ordersPaused: true });
    await expect(rpc('place_order', tk, takeaway())).rejects.toThrow('ORDERS_PAUSED');
    await expect(rpc('staff_save_service', { mapUrl: 'javascript:alert(1)' })).rejects.toThrow('MAP_URL');
    await rpc('staff_save_service', { ordersPaused: false, whatsapp: '0500000000' });
    expect((await rpc('get_menu')).settings).toMatchObject({ openNow: true, whatsapp: '0500000000', approveTakeaway: true });
  });

  it('السعرات ومسببات الحساسية تُحفظ مع الصنف', async () => {
    const it0 = (await rpc('get_menu')).items.find((x: any) => x.name === 'لاتيه');
    await rpc('staff_save_item', { ...it0, allergens: ['حليب'], sizes: [{ label: 'عادي', price: 7, kcal: 150, caffeine: 80 }] });
    const got = (await rpc('get_menu')).items.find((x: any) => x.name === 'لاتيه');
    expect([got.allergens, got.sizes[0].kcal]).toEqual([['حليب'], 150]);
  });
});
