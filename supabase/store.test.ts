// المتجر وملاحظات العملاء وإعلان الرئيسية.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, expect, it } from 'vitest';

let db: PGlite;
const OWNER = '00000000-0000-0000-0000-0000000000e1', CASH = '00000000-0000-0000-0000-0000000000e2';
const CAT = '20000000-0000-4000-8000-000000000001', BAG = '20000000-0000-4000-8000-000000000002';
const as = (id: string) => db.exec(`select set_config('test.uid', '${id}', false)`);
async function rpc<T = any>(fn: string, ...args: unknown[]): Promise<T> {
  const r = await db.query<{ v: T }>(`select ${fn}(${args.map((_, i) => '$' + (i + 1)).join(', ')}) as v`, args.map((a) => (a && typeof a === 'object' ? JSON.stringify(a) : a)));
  return r.rows[0].v;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table auth.users (id uuid primary key, email text);`);
  for (const [id, m] of [[OWNER, 'o'], [CASH, 'c']]) await db.query('insert into auth.users values ($1, $2)', [id, m + '@t.test']);
  const sql = (f: string) => readFileSync(new URL(`./${f}.sql`, import.meta.url), 'utf8');
  await db.exec(sql('schema'));
  await db.query('insert into staff (user_id) values ($1)', [OWNER]);
  for (const f of ['002_admin_pos', '003_open_tabs', '004_customer', '005_menu', '006_store', '006_store']) await db.exec(sql(f));
  await as(OWNER);
  await rpc('staff_add_member', 'c@t.test', 'كاشير', 'cashier');
});

it('قسم المتجر ومنتجه بأوزانه يُطلب سفرياً ويُحسب بسعر وزنه', async () => {
  await rpc('staff_save_category', { id: CAT, name: 'البن', sort: 9, visible: true, kind: 'store' });
  await rpc('staff_save_item', { id: BAG, categoryId: CAT, name: 'بن سوداني', sizes: [{ label: '250 غ', price: 30 }, { label: '1 كجم', price: 110 }], hot: false, cold: false, groupIds: [], sort: 90 });
  const m = await rpc('get_menu');
  expect(m.categories.find((c: any) => c.id === CAT).kind).toBe('store');
  expect(m.categories.filter((c: any) => c.kind === 'menu').length).toBe(3);
  // تعديل من نسخة لوحة قديمة لا يعيد القسم إلى القائمة
  await rpc('staff_save_category', { id: CAT, name: 'البن المختص', sort: 9, visible: true });
  expect((await rpc('get_menu')).categories.find((c: any) => c.id === CAT)).toMatchObject({ name: 'البن المختص', kind: 'store' });
  const { token } = await rpc('login_with_phone', '0500000091', '1234');
  const o = await rpc('place_order', token, { lines: [{ itemId: BAG, sizeIndex: 1, temp: null, choices: [], note: '', qty: 2 }], service: { type: 'takeaway', pickup: 'now' }, payMethod: 'cashier' });
  expect([o.total, o.lines[0].sizeLabel]).toEqual([220, '1 كجم']);
});

it('الملاحظات يكتبها أي عميل ولا يقرؤها إلا المالك والمدير', async () => {
  await expect(rpc('submit_feedback', { body: '  ' }, null)).rejects.toThrow('FEEDBACK_EMPTY');
  await expect(rpc('submit_feedback', { body: 'x', phone: '123' }, null)).rejects.toThrow('BAD_PHONE');
  await rpc('submit_feedback', { rating: 5, body: 'الجبنة ممتازة', table: 3, phone: '0500000099' }, null);
  const { token } = await rpc('login_with_phone', '0500000092', '1234');
  await rpc('submit_feedback', { rating: 2 }, token);
  const f = await rpc('staff_feedback', false);
  expect([Number(f.average), f.items.length, f.items[0].phone, f.items[1].table, f.items[1].phone]).toEqual([3.5, 2, '+966500000092', 3, '+966500000099']);
  expect((await rpc('staff_alerts')).feedback).toBe(2);
  await rpc('staff_feedback_done', f.items[0].id, true);
  expect([(await rpc('staff_feedback', false)).items.length, (await rpc('staff_feedback', true)).items.length]).toEqual([1, 2]);
  for (let i = 0; i < 4; i++) await rpc('submit_feedback', { rating: 3 }, token);
  await expect(rpc('submit_feedback', { rating: 3 }, token)).rejects.toThrow('TOO_MANY');
  await as(CASH);
  await expect(rpc('staff_feedback', false)).rejects.toThrow('FORBIDDEN');
  expect((await rpc('staff_alerts')).feedback).toBeNull();
  await as(OWNER);
});

it('الإعلان يحتاج عنواناً ووجهة صحيحة', async () => {
  expect((await rpc('get_menu')).settings.banner).toEqual({ enabled: false });
  await expect(rpc('staff_save_banner', { enabled: true, title: '' })).rejects.toThrow('BANNER_TITLE');
  await expect(rpc('staff_save_banner', { enabled: true, title: 'x', target: 'https://bad' })).rejects.toThrow('BANNER_TARGET');
  await rpc('staff_save_banner', { enabled: true, title: 'وصل البن الجديد', text: '', target: 'item:' + BAG, until: '2027-02-01' });
  expect((await rpc('get_menu')).settings.banner).toMatchObject({ enabled: true, title: 'وصل البن الجديد', until: '2027-02-01' });
});
