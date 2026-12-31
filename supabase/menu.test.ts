// القائمة المصوّرة: الصور والأصناف المميزة وحالة الطاولة.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, expect, it } from 'vitest';

let db: PGlite;
const OWNER = '00000000-0000-0000-0000-0000000000d1', CASH = '00000000-0000-0000-0000-0000000000d2';
const as = (id: string) => db.exec(`select set_config('test.uid', '${id}', false)`);
async function rpc<T = any>(fn: string, ...args: unknown[]): Promise<T> {
  const r = await db.query<{ v: T }>(`select ${fn}(${args.map((_, i) => '$' + (i + 1)).join(', ')}) as v`, args.map((a) => (a && typeof a === 'object' ? JSON.stringify(a) : a)));
  return r.rows[0].v;
}
const item = async (name: string) => (await rpc('get_menu')).items.find((i: any) => i.name === name);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table auth.users (id uuid primary key, email text);`);
  for (const [id, m] of [[OWNER, 'o'], [CASH, 'c']]) await db.query('insert into auth.users values ($1, $2)', [id, m + '@t.test']);
  const sql = (f: string) => readFileSync(new URL(`./${f}.sql`, import.meta.url), 'utf8');
  await db.exec(sql('schema'));
  await db.query('insert into staff (user_id) values ($1)', [OWNER]);
  for (const f of ['002_admin_pos', '003_open_tabs', '004_customer', '005_menu']) await db.exec(sql(f));
  await as(OWNER);
  await rpc('staff_add_member', 'c@t.test', 'كاشير', 'cashier');
});

it('التشغيل الثاني لا يعيد ما غيّره المالك', async () => {
  const j = await item('قهوة سودانية');
  expect([j.featured, j.image, (await item('لاتيه')).featured]).toEqual([true, 0, false]);
  await rpc('staff_save_item', { ...j, featured: false, description: '' });
  await db.exec(readFileSync(new URL('./005_menu.sql', import.meta.url), 'utf8'));
  const again = await item('قهوة سودانية');
  expect([again.featured, again.description, again.sizes.length]).toEqual([false, '', j.sizes.length]);
});

it('الصورة يضيفها المالك أو المدير، ويتغير رقمها مع كل نسخة', async () => {
  const { id } = await item('لاتيه');
  await as(CASH);
  await expect(rpc('staff_set_item_image', id, 'image/webp', 'AAAA')).rejects.toThrow('FORBIDDEN');
  await as(OWNER);
  await expect(rpc('staff_set_item_image', id, 'image/svg+xml', 'AAAA')).rejects.toThrow('BAD_IMAGE');
  await expect(rpc('staff_set_item_image', id, 'image/webp', '<x>')).rejects.toThrow('BAD_IMAGE');
  const a = await rpc<number>('staff_set_item_image', id, 'image/webp', 'AAAA');
  const b = await rpc<number>('staff_set_item_image', id, 'image/webp', 'BBBB');
  expect(b).toBeGreaterThan(a);
  expect((await item('لاتيه')).image).toBe(b);
  expect(await rpc('get_item_image', id)).toEqual({ mime: 'image/webp', data: 'BBBB' });
  // حفظ الصنف لا يمس صورته
  await rpc('staff_save_item', await item('لاتيه'));
  expect((await item('لاتيه')).image).toBe(b);
  await rpc('staff_set_item_image', id, '', '');
  expect([(await item('لاتيه')).image, await rpc('get_item_image', id)]).toEqual([0, null]);
});

it('حالة الطاولة تكشف وجود حساب فقط', async () => {
  const { id } = await item('شاي مقنن');
  expect(await rpc('table_state', 5)).toEqual({ open: false });
  await rpc('place_table_order', 5, [{ itemId: id, sizeIndex: 0, temp: null, choices: [], note: '', qty: 1 }], null);
  expect(await rpc('table_state', 5)).toEqual({ open: true });
  await expect(rpc('table_state', 999)).rejects.toThrow('BAD_TABLE');
});
