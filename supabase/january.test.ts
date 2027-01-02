import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { expect, it } from 'vitest';
import { pairing, quickLine } from '../src/lib/moment';
import type { Menu } from '../src/lib/types';

const sql = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

it('قائمة يناير: تُطبَّق على البيانات الحالية دون تكرار ولا تغيير سعر', async () => {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    create table auth.users (id uuid primary key, email text);`);
  for (const f of ['schema', '002_admin_pos', '003_open_tabs', '004_customer', '005_menu', '006_store', '007_ops', '008_profile']) await db.exec(sql(`./${f}.sql`));
  await db.exec(`update categories set name = 'قهوة سودانية' where name = 'القهوة السودانية والشاي'; update categories set name = 'حلا' where name = 'الحلويات';
    insert into categories (name, sort, visible) values ('مشروبات وعصائر', 4, false), ('باسطة', 5, true), ('مديدة', 99, true), ('أصناف موقوفة', 100, false);
    insert into items (category_id, name, sizes) select id, 'شاي احمر', '[{"label":"عادي","price":3}]' from categories where name = 'أصناف موقوفة';
    insert into items (category_id, name, sizes) select id, 'باسطة مشكل', '[{"label":"ربع كيلو","price":9}]' from categories where name = 'باسطة';
    insert into items (category_id, name, sizes) select id, 'صينية الجَبَنة', '[{"label":"صغيرة","price":10}]' from categories where name = 'قهوة سودانية';`);
  const before = (await db.query<{ n: string; s: unknown }>('select name n, sizes s from items')).rows;
  const read = async () => (await db.query<{ c: string; i: string[] }>(`select c.name c, array_agg(i.name order by i.sort) i from categories c join items i on i.category_id = c.id group by c.name, c.sort order by c.sort`)).rows.map((r) => [r.c, r.i.join('، ')]);
  await db.exec(sql('./menu_jan2027.sql'));
  const once = await read();
  await db.exec(sql('./menu_jan2027.sql'));
  expect(await read()).toEqual(once);
  expect(once.map((x) => x[0])).toEqual(['القهوة السودانية', 'الشاي', 'القهوة المختصة', 'مشروبات سودانية باردة', 'العصائر والميلك شيك', 'الباسطة', 'الحلا', 'المديدة']);
  expect(once[0][1]).toBe('قهوة سودانية، جَبَنة في جَبَنة');
  expect(once[7][1]).toBe('مديدة دخن، مديدة تمر، مديدة مشكّلة');
  const after = new Map((await db.query<{ n: string; s: unknown }>('select name n, sizes s from items')).rows.map((r) => [r.n, r.s]));
  for (const b of before) if (after.has(b.n)) expect(after.get(b.n)).toEqual(b.s);
  expect(after.has('شاي احمر')).toBe(false);

  const menu = (await db.query<{ m: Menu }>('select get_menu() m')).rows[0].m;
  const by = (n: string) => menu.items.find((i) => i.name === n)!;
  // ما يحتاج اختيار نكهة يفتح صفحته، وما افتراضه «سادة» يُضاف بضغطة
  expect(quickLine(menu, by('ميلك شيك'))).toBeNull();
  expect(quickLine(menu, by('بسبوسة'))).not.toBeNull();
  expect(pairing(menu, [{ itemId: by('عرديب').id }], 'noon')?.kind).toBe('sweet');
  expect(pairing(menu, [{ itemId: by('مديدة تمر').id }], 'noon')?.kind).toBe('drink');
}, 60000);
