-- بن 249: الترحيل الخامس. القائمة المصوّرة: صور الأصناف، والأصناف المميزة، وحالة الطاولة للجوال الثاني.
-- يُشغَّل بعد 004_customer.sql، ويمكن تشغيله أكثر من مرة دون ضرر.

alter table items add column if not exists image_rev int not null default 0;

-- أول تشغيل فقط: الأصناف المميزة، وأوصاف أولية لما لا وصف له. يعدلها المالك من لوحة التحكم
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'items' and column_name = 'featured') then
    alter table items add column featured boolean not null default false;
    update items set featured = true where name in ('قهوة سودانية', 'شاي مقنن', 'لقيمات');
    update items i set description = d.text from (values
      ('قهوة سودانية', 'قهوة الجبنة السودانية بالزنجبيل.'),
      ('شاي أحمر', 'خفيف، وتختار سكره.'),
      ('شاي مقنن', 'بالحليب، على الطريقة السودانية.'),
      ('شاي بالحليب', 'شاي أحمر مع الحليب.'),
      ('إسبريسو', 'قهوة مركّزة في كوب صغير.'),
      ('قهوة اليوم', 'تتغيّر كل يوم، ساخنة أو باردة.'),
      ('كابتشينو', 'إسبريسو مع حليب ورغوة كثيفة.'),
      ('لاتيه', 'إسبريسو مع الحليب ورغوة خفيفة.'),
      ('سبانيش لاتيه', 'لاتيه محلّى بالحليب المكثف.'),
      ('أمريكانو', 'إسبريسو مخفف بالماء.'),
      ('ماتشا', 'شاي أخضر ياباني مطحون.'),
      ('لقيمات', 'كرات عجين مقلية، مقرمشة من الخارج وطرية من الداخل.')
    ) d(name, text) where i.name = d.name and trim(i.description) in ('', 'جبنة');
  end if;
end $$;

-- الصورة محفوظة خارج جدول الأصناف كي لا تثقل تحميل القائمة. لا سياسات: لا يصلها إلا الدوال أدناه
create table if not exists item_images (
  item_id uuid primary key references items(id) on delete cascade,
  mime text not null,
  data text not null,
  updated_at timestamptz not null default now()
);
alter table item_images enable row level security;

create or replace function get_item_image(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('mime', mime, 'data', data) from item_images where item_id = p_id;
$$;

-- p_data: صورة مصغّرة بترميز base64، أو فارغة لحذف الصورة
create or replace function staff_set_item_image(p_id uuid, p_mime text, p_data text) returns int
language plpgsql security definer set search_path = public as $$
declare v_rev int;
begin
  perform require_role(array['owner','manager']);
  if not exists (select 1 from items where id = p_id) then raise exception 'NOT_FOUND'; end if;
  if coalesce(p_data, '') = '' then
    delete from item_images where item_id = p_id;
    update items set image_rev = 0 where id = p_id;
    return 0;
  end if;
  if p_mime not in ('image/webp', 'image/jpeg') or length(p_data) > 600000 or p_data !~ '^[A-Za-z0-9+/]+=*$' then raise exception 'BAD_IMAGE'; end if;
  insert into item_images (item_id, mime, data) values (p_id, p_mime, p_data)
    on conflict (item_id) do update set mime = excluded.mime, data = excluded.data, updated_at = now();
  -- رقم جديد دائماً، فلا يعرض المتصفح صورة قديمة محفوظة
  update items set image_rev = greatest(image_rev + 1, extract(epoch from clock_timestamp())::int) where id = p_id returning image_rev into v_rev;
  return v_rev;
end $$;

-- هل للطاولة حساب مفتوح؟ يعرف الجوال الثاني ذلك دون أن يرى محتواه
create or replace function table_state(p_table int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if p_table is null or p_table < 1 or p_table > (select table_count from settings where id = 1) then raise exception 'BAD_TABLE'; end if;
  return jsonb_build_object('open', exists (select 1 from tabs where table_no = p_table and status in ('pending', 'open')));
end $$;

create or replace function get_menu() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'sort', sort, 'visible', visible) order by sort)
                            from categories), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'multi', multi, 'coldOnly', cold_only,
                          'defaultIndex', default_index, 'options', options) order by name) from option_groups), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'categoryId', category_id, 'name', name,
                          'description', description, 'sizes', sizes, 'hot', hot, 'cold', cold, 'groupIds', to_jsonb(group_ids),
                          'noteTitle', note_title, 'allergens', to_jsonb(allergens), 'available', available, 'freeCupEligible', free_cup_eligible, 'image', image_rev, 'featured', featured, 'sort', sort)
                          order by sort) from items), '[]'::jsonb),
    'settings', (select jsonb_build_object('stampMin', stamp_min, 'stampsForFree', stamps_for_free,
                   'pointsPerRiyal', points_per_riyal, 'pointsPerRiyalDiscount', points_per_riyal_discount,
                   'deliveryEnabled', delivery_enabled, 'storeName', store_name, 'legalName', legal_name,
                   'crNumber', cr_number, 'vatNumber', vat_number, 'vatEnabled', vat_enabled, 'vatRate', vat_rate,
                   'address', address, 'phone', phone, 'receiptFooter', receipt_footer, 'invoicePrefix', invoice_prefix,
                   'tableCount', table_count, 'payFirst', pay_first, 'approveFirst', approve_first,
                   'approveTakeaway', approve_takeaway, 'ordersPaused', orders_paused, 'hours', hours, 'openNow', store_open(now()),
                   'whatsapp', whatsapp, 'mapUrl', map_url, 'email', email)
                 from settings where id = 1)
  );
$$;

create or replace function staff_save_item(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role(array['owner','manager']);
  insert into items (id, category_id, name, description, sizes, hot, cold, group_ids, note_title, available, free_cup_eligible, sort, allergens, featured)
  values ((p->>'id')::uuid, (p->>'categoryId')::uuid, p->>'name', coalesce(p->>'description', ''), coalesce(p->'sizes', '[]'::jsonb),
    coalesce((p->>'hot')::boolean, true), coalesce((p->>'cold')::boolean, false),
    coalesce((select array_agg(value::uuid) from jsonb_array_elements_text(p->'groupIds')), '{}'),
    coalesce(p->>'noteTitle', ''), coalesce((p->>'available')::boolean, true),
    coalesce((p->>'freeCupEligible')::boolean, false), coalesce((p->>'sort')::int, 0),
    coalesce((select array_agg(value) from jsonb_array_elements_text(coalesce(p->'allergens', '[]'::jsonb))), '{}'),
    coalesce((p->>'featured')::boolean, false))
  on conflict (id) do update set category_id = excluded.category_id, name = excluded.name, description = excluded.description,
    sizes = excluded.sizes, hot = excluded.hot, cold = excluded.cold, group_ids = excluded.group_ids,
    note_title = excluded.note_title, available = excluded.available, free_cup_eligible = excluded.free_cup_eligible,
    sort = excluded.sort, allergens = excluded.allergens, featured = excluded.featured;
end $$;

do $$
declare f text;
begin
  foreach f in array array['staff_set_item_image(uuid,text,text)', 'staff_save_item(jsonb)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['get_menu()', 'get_item_image(uuid)', 'table_state(int)'] loop
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
end $$;
