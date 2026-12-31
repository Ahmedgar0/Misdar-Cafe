// الحساب المفتوح: يوم عمل كامل بحالاته، على قاعدة البيانات نفسها.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

let db: PGlite;
const ids: Record<string, string> = {};
const U = { owner: '00000000-0000-0000-0000-0000000000b1', manager: '00000000-0000-0000-0000-0000000000b2', cashier: '00000000-0000-0000-0000-0000000000b3', barista: '00000000-0000-0000-0000-0000000000b4' };
const as = (u: keyof typeof U | null) => db.exec(`select set_config('test.uid', '${u ? U[u] : ''}', false)`);
async function rpc<T = any>(fn: string, ...args: unknown[]): Promise<T> {
  const r = await db.query<{ v: T }>(`select ${fn}(${args.map((_, i) => '$' + (i + 1)).join(', ')}) as v`, args.map((a) => (a && typeof a === 'object' ? JSON.stringify(a) : a)));
  return r.rows[0].v;
}
const one = async <T = any>(sql: string, args: unknown[] = []): Promise<T> => (await db.query<T>(sql, args)).rows[0];
const line = (name: string, sizeIndex = 0, extra = {}) => ({ itemId: ids[name], sizeIndex, temp: null, choices: [], note: '', qty: 1, ...extra });
const lines = (...l: object[]) => JSON.stringify(l);
const tabOf = async (table: number) => (await rpc<any[]>('staff_tabs')).find((t) => t.table === table);
const stock = async () => Number((await one(`select stock from ingredients where name = 'حليب'`)).stock);
const login = async (p: string) => (await rpc('login_with_phone', p, '1234')).token as string;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table auth.users (id uuid primary key, email text);`);
  for (const [k, v] of Object.entries(U)) await db.query('insert into auth.users values ($1, $2)', [v, k + '@t.test']);
  await db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  await db.query('insert into staff (user_id) values ($1)', [U.owner]);
  for (const f of ['002_admin_pos', '003_open_tabs']) await db.exec(readFileSync(new URL(`./${f}.sql`, import.meta.url), 'utf8'));
  for (const r of (await db.query<any>('select id, name from items')).rows) ids[r.name] = r.id;
  await as('owner');
  for (const r of ['manager', 'cashier', 'barista']) await rpc('staff_add_member', r + '@t.test', r, r);
  await db.exec(`insert into ingredients (name, unit, stock) values ('حليب', 'مل', 10000);
    insert into recipes (item_id, ingredient_id, qty) select i.id, g.id, 200 from items i, ingredients g where i.name = 'لاتيه';`);
  await as('cashier');
  await rpc('staff_open_shift', 100);
});

describe('الحساب المفتوح', () => {
  it('الاسم الجديد يصل للإعدادات', async () => {
    expect((await rpc('get_menu')).settings).toMatchObject({ storeName: 'بن 249', tableCount: 12, payFirst: false, approveFirst: true });
  });

  it('ثلاث جولات من QR دون تسجيل دخول: حساب واحد، فاتورة واحدة، ختم واحد', async () => {
    await as(null);
    const a = await rpc('place_table_order', 4, lines(line('شاي أحمر')));
    expect([a.status, a.rounds[0].status, a.total]).toEqual(['pending', 'held', 3]);
    await expect(rpc('request_bill', a.token)).rejects.toThrow('TAB_CLOSED');
    await as('barista');
    await expect(rpc('staff_set_order_status', a.rounds[0].id, 'preparing')).rejects.toThrow('HELD');
    await as('cashier');
    let t = await tabOf(4);
    expect((await rpc('staff_tab_accept', t.id)).rounds[0].status).toBe('new');
    await as(null);
    const b = await rpc('place_table_order', 4, lines(line('شاي أحمر')));
    expect([b.token, b.rounds[1].status]).toEqual([a.token, 'new']);
    await rpc('place_table_order', 4, lines(line('إسبريسو')));
    const c = await rpc('link_tab', a.token, await login('0500000011'));
    expect([c.linked, c.total]).toEqual([true, 10]);
    expect((await rpc('request_bill', a.token)).billRequested).toBe(true);
    // الباريستا يسلّم قبل الدفع
    await as('barista');
    for (const r of c.rounds) for (const st of ['preparing', 'ready', 'done']) await rpc('staff_set_order_status', r.id, st);
    await as('cashier');
    t = await tabOf(4);
    await expect(rpc('staff_mark_paid', t.rounds[0].id, 'cash')).rejects.toThrow('USE_TAB');
    await expect(rpc('staff_tab_settle', { tabId: t.id, expected: 6 })).rejects.toThrow('TOTAL_CHANGED');
    const s = await rpc('staff_tab_settle', { tabId: t.id, expected: 10, tendered: 50 });
    expect([s.change, s.order.total, s.order.channel]).toEqual([40, 10, 'table']);
    expect(await one(`select stamps, points from customers where phone = '+966500000011'`)).toEqual({ stamps: 1, points: 10 });
    expect(Number((await one('select count(*) n from invoices')).n)).toBe(1);
    const closed = await rpc('get_tab', a.token);
    expect([closed.status, closed.invoiceId]).toEqual(['paid', s.invoiceId]);
    expect(await tabOf(4)).toBeUndefined();
    await expect(rpc('staff_tab_settle', { tabId: t.id, expected: 10 })).rejects.toThrow('TAB_CLOSED');
  });

  it('المخزون عند التحضير لا عند الدفع، والهدر لا يعود', async () => {
    await as('cashier');
    const before = await stock();
    let t = await rpc('staff_tab_send', { table: 5, lines: [line('لاتيه', 0, { qty: 3 })] });
    expect([t.status, t.openedBy, await stock()]).toEqual(['open', 'cashier', before]);
    const r = t.rounds[0].id;
    // قبل التحضير: حذف مباشر دون موافقة
    await rpc('staff_void_line', r, 0, 1);
    await rpc('staff_set_order_status', r, 'preparing');
    expect(await stock()).toBe(before - 400);
    await expect(rpc('staff_void_line', r, 0, 1, '')).rejects.toThrow('REASON');
    await expect(rpc('staff_void_line', r, 0, 1, 'برد')).rejects.toThrow('APPROVAL');
    await expect(rpc('staff_set_order_status', r, 'cancelled')).rejects.toThrow('REASON');
    await as('manager');
    await expect(rpc('staff_set_pin', '12')).rejects.toThrow('PIN_FORMAT');
    await rpc('staff_set_pin', '4821');
    await as('cashier');
    expect(await rpc('staff_check_pin', '0000')).toEqual({ error: 'PIN_WRONG' });
    const ok = await rpc('staff_check_pin', '4821');
    await rpc('staff_void_line', r, 0, 1, 'انسكب', true, ok.token);
    expect(await stock()).toBe(before - 400);
    await expect(rpc('staff_void_line', r, 0, 1, 'مرة ثانية', true, ok.token)).rejects.toThrow('APPROVAL');
    t = await tabOf(5);
    expect([t.total, t.rounds[0].lines.filter((l: any) => l.voided).length]).toEqual([7, 2]);
    const s = await rpc('staff_tab_settle', { tabId: t.id, expected: 7, payments: [{ method: 'card', amount: 7 }] });
    expect(s.order.payments).toEqual([{ method: 'card', kind: 'sale', amount: 7 }]);
    expect(await stock()).toBe(before - 400);
    const waste = await one(`select sum(qty) q from stock_moves where kind = 'waste'`);
    expect(Number(waste.q)).toBe(-200);
    // الاسترجاع لا يعيد ما شُرب
    await as('manager');
    await rpc('staff_open_shift', 0);
    await rpc('staff_refund', s.order.id, 'شكوى', 'card');
    expect(await stock()).toBe(before - 400);
    await rpc('staff_close_shift', 0, '');
  });

  it('إلغاء كل البنود يغلق الحساب، ورمز المدير يُقفل بعد 5 محاولات', async () => {
    await as('cashier');
    const t = await rpc('staff_tab_send', { table: 6, lines: [line('كوكيز')] });
    await rpc('staff_void_line', t.rounds[0].id, 0, null);
    expect(await tabOf(6)).toBeUndefined();
    for (let i = 0; i < 5; i++) await rpc('staff_check_pin', '1111');
    expect(await rpc('staff_check_pin', '4821')).toEqual({ error: 'PIN_LOCKED' });
    await db.exec('delete from pin_attempts');
  });

  it('حساب بالاسم، النقل، والطاولة المشغولة', async () => {
    await as('cashier');
    await expect(rpc('staff_tab_send', { lines: [line('كوكيز')] })).rejects.toThrow('TAB_NAME');
    const t = await rpc('staff_tab_send', { label: 'أبو محمد', lines: [line('كوكيز')] });
    const busy = await rpc('staff_tab_send', { table: 7, lines: [line('كوكيز')] });
    await expect(rpc('staff_tab_move', t.id, 7)).rejects.toThrow('TABLE_BUSY');
    await expect(rpc('staff_tab_move', t.id, 377)).rejects.toThrow('TABLE_UNKNOWN');
    const m = await rpc('staff_tab_move', t.id, 8);
    expect([m.name, m.rounds[0].table]).toEqual(['طاولة 8', 8]);
    await rpc('staff_tab_settle', { tabId: t.id, expected: 5 });
    await rpc('staff_tab_settle', { tabId: busy.id, expected: 5 });
  });

  it('الكوب المجاني من طلبات الحساب، والعميل يدفع فرق الحجم', async () => {
    await as('cashier');
    await db.exec(`insert into customers (phone, stamps, points) values ('+966500000012', 3, 40)`);
    const t = await rpc('staff_tab_send', { table: 9, lines: [line('قهوة سودانية', 1, { qty: 2 }), line('كوكيز')] });
    const r = t.rounds[0].id;
    await expect(rpc('staff_tab_settle', { tabId: t.id, expected: 19, customerPhone: '0500000012', free: { orderId: r, line: 1 } })).rejects.toThrow('FREE_ITEM');
    await expect(rpc('staff_tab_settle', { tabId: t.id, expected: 19, free: { orderId: r, line: 0 } })).rejects.toThrow('FREE_NOT_READY');
    const s = await rpc('staff_tab_settle', { tabId: t.id, expected: 19, customerPhone: '0500000012', free: { orderId: r, line: 0 }, usePoints: true });
    // 7 + فرق 2 + 5 − خصم 2 بأربعين نقطة
    expect([s.order.subtotal, s.order.discount, s.order.total]).toEqual([14, 2, 12]);
    expect(await one(`select stamps, points from customers where phone = '+966500000012'`)).toEqual({ stamps: 0, points: 12 });
  });

  it('خصم الكاشير يحتاج موافقة', async () => {
    await as('cashier');
    const t = await rpc('staff_tab_send', { table: 9, lines: [line('لاتيه')] });
    await expect(rpc('staff_tab_settle', { tabId: t.id, expected: 7, manualDiscount: { amount: 2, reason: 'ضيف' } })).rejects.toThrow('APPROVAL');
    const ok = await rpc('staff_check_pin', '4821');
    const s = await rpc('staff_tab_settle', { tabId: t.id, expected: 7, manualDiscount: { amount: 2, reason: 'ضيف', approval: ok.token } });
    expect(s.order.total).toBe(5);
  });

  it('الدفع أولاً: لا تحضير قبل التحصيل', async () => {
    await as('manager');
    await rpc('staff_save_service', { payFirst: true });
    await as(null);
    const g = await rpc('place_table_order', 2, lines(line('كوكيز')));
    expect([g.status, g.payFirst]).toEqual(['pending', true]);
    await as('cashier');
    const t = await tabOf(2);
    await expect(rpc('staff_tab_accept', t.id)).rejects.toThrow('PAY_FIRST');
    await rpc('staff_tab_settle', { tabId: t.id, expected: 5 });
    expect((await rpc('get_tab', g.token)).rounds[0].status).toBe('new');
    await as('manager');
    await rpc('staff_save_service', { payFirst: false });
  });

  it('الحماية: طاولة غير موجودة، الإغراق، الرفض، ونداء النادل', async () => {
    await as(null);
    await expect(rpc('place_table_order', 377, lines(line('كوكيز')))).rejects.toThrow('TABLE_UNKNOWN');
    await expect(rpc('call_waiter', 377)).rejects.toThrow('TABLE_UNKNOWN');
    await expect(rpc('place_table_order', 3, lines(line('كوكيز', 0, { qty: 41 })))).rejects.toThrow('TOO_MANY');
    for (let i = 0; i < 5; i++) await rpc('place_table_order', 3, lines(line('كوكيز')));
    await expect(rpc('place_table_order', 3, lines(line('كوكيز')))).rejects.toThrow('TOO_MANY');
    await as('cashier');
    await rpc('staff_tab_reject', (await tabOf(3)).id);
    expect(await tabOf(3)).toBeUndefined();
  });

  it('طلب مسبق «عند الوصول» يدخل في حساب الطاولة', async () => {
    const tk = await login('0500000013');
    const o = await rpc('place_order', tk, { lines: [line('لاتيه')], service: { type: 'dinein', table: null, later: true }, payMethod: 'cashier' });
    expect(o.status).toBe('waiting_arrival');
    const seated = await rpc('mark_arrived', tk, o.id, 10);
    expect([seated.kind, seated.status]).toEqual(['round', 'held']);
    expect((await rpc('get_tab', seated.tabToken)).linked).toBe(true);
    await expect(rpc('place_order', tk, { lines: [line('لاتيه')], service: { type: 'dinein', table: 1 }, payMethod: 'cashier' })).rejects.toThrow('USE_TAB');
  });

  it('المغادرة دون دفع وإغلاق الوردية والسجل', async () => {
    await as('cashier');
    const t = await tabOf(10);
    await rpc('staff_tab_accept', t.id);
    await expect(rpc('staff_close_shift', 0, '')).rejects.toThrow('OPEN_TABS');
    await expect(rpc('staff_tab_writeoff', t.id, 'غادر')).rejects.toThrow('APPROVAL');
    await as('owner');
    await rpc('staff_tab_writeoff', t.id, 'غادر');
    const al = await rpc('staff_alerts');
    expect([al.uncollected, al.openTabs]).toEqual([{ count: 1, total: 7 }, 0]);
    expect(Number(al.salesYear)).toBeGreaterThan(0);
    await rpc('staff_tab_send', { table: 1, lines: [line('كوكيز')] });
    await as('cashier');
    const sh = await rpc('staff_close_shift', 0, '', true);
    // 100 + 10 + 5 + 5 + 12 + 5 + 5 نقداً
    expect(Number(sh.expectedCash)).toBe(142);
    await as('owner');
    const today = (await one(`select ((now() at time zone 'Asia/Riyadh')::date)::text d`)).d;
    const log = await rpc<any[]>('staff_audit', today, today);
    expect([...new Set(log.map((x) => x.action))].sort()).toEqual(['cancel', 'discount', 'handover', 'move', 'refund', 'reject', 'uncollected', 'void']);
    expect(log.find((x) => x.action === 'void')).toMatchObject({ by: 'cashier', approvedBy: 'manager', amount: 7 });
    const rep = await rpc('staff_report', today, today);
    expect(rep.byChannel).toHaveLength(1);
    await as('cashier');
    await expect(rpc('staff_audit', today, today)).rejects.toThrow('FORBIDDEN');
  });

  it('رمز SMS: يُرسل مرة، يُستخدم مرة، ويُقفل بعد 5 محاولات', async () => {
    await as('owner');
    await rpc('staff_set_login_mode', false);
    expect(await rpc('login_mode')).toBe('sms');
    expect(await rpc('login_with_phone', '0500000020', '1234')).toEqual({ error: 'CODE_EXPIRED' });
    const c = await rpc('issue_login_code', '0500000020');
    expect(c.code).toMatch(/^\d{6}$/);
    await expect(rpc('issue_login_code', '0500000020')).rejects.toThrow('CODE_WAIT');
    expect(await rpc('login_with_phone', '0500000020', 'x')).toEqual({ error: 'BAD_CODE' });
    expect((await rpc('login_with_phone', '0500000020', c.code)).token).toBeTruthy();
    expect(await rpc('login_with_phone', '0500000020', c.code)).toEqual({ error: 'CODE_EXPIRED' });
    const d = await rpc('issue_login_code', '0500000021');
    for (let i = 0; i < 5; i++) await rpc('login_with_phone', '0500000021', 'x');
    expect(await rpc('login_with_phone', '0500000021', d.code)).toEqual({ error: 'CODE_EXPIRED' });
  });

  it('المتصفح لا يصل للدوال الداخلية ولا لبصمة الرمز', async () => {
    await db.exec('set role anon');
    try {
      for (const q of [`select issue_login_code('0500000001')`, `select consume_stock(gen_random_uuid())`, 'select * from tabs', 'select staff_tabs()'])
        await expect(db.query(q)).rejects.toThrow(/permission denied/);
      await expect(db.query(`select get_tab(gen_random_uuid())`)).rejects.toThrow('NOT_FOUND');
      await db.exec('reset role; set role authenticated');
      for (const q of ['select pin_hash from staff', 'select * from approvals', 'select * from login_codes'])
        await expect(db.query(q)).rejects.toThrow(/permission denied/);
    } finally { await db.exec('reset role'); }
  });
});
