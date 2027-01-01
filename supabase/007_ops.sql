-- بن 249: الترحيل السابع. كميات منتجات المتجر، وتنبيه «طلبك جاهز».
-- يُشغَّل بعد 006_store.sql، ويمكن تشغيله أكثر من مرة دون ضرر.

-- كمية كل وزن أو مقاس. ما ليس له صف هنا فكميته غير محدودة
create table if not exists item_stock (
  item_id uuid not null references items(id) on delete cascade,
  size_index int not null,
  qty int not null check (qty >= 0),
  primary key (item_id, size_index)
);
alter table item_stock enable row level security;

create or replace function sizes_with_stock(i items) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg((z.v - 'stock') || case when s.qty is null then '{}'::jsonb else jsonb_build_object('stock', s.qty) end order by z.n), '[]'::jsonb)
  from jsonb_array_elements(i.sizes) with ordinality z(v, n)
  left join item_stock s on s.item_id = i.id and s.size_index = z.n - 1;
$$;

-- ينقل الفرق بين بنود قديمة وجديدة: ما زاد يُحجز، وما نقص يعود
create or replace function move_item_stock(p_old jsonb, p_new jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r record; v_name text;
begin
  for r in
    select item, size, sum(n)::int as n from (
      select nullif(l->>'itemId', '')::uuid as item, (l->>'sizeIndex')::int as size, (l->>'qty')::int as n from jsonb_array_elements(p_new) l
      union all
      select nullif(l->>'itemId', '')::uuid, (l->>'sizeIndex')::int, -(l->>'qty')::int from jsonb_array_elements(p_old) l
    ) x where item is not null group by 1, 2 having sum(n) <> 0 order by 1, 2
  loop
    update item_stock set qty = qty - r.n where item_id = r.item and size_index = r.size and qty >= r.n;
    if not found and r.n > 0 and exists (select 1 from item_stock where item_id = r.item and size_index = r.size) then
      raise exception 'STOCK_SHORT';
    end if;
  end loop;
end $$;

-- الطلب يحجز كميته لحظة إرساله، وإلغاؤه يعيدها. فاتورة الطاولة لا تحجز لأن جولاتها حجزت
create or replace function held_lines(p_kind text, p_status text, p_lines jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when p_kind = 'bill' or p_status = 'cancelled' then '[]'::jsonb else active_lines(p_lines) end;
$$;
create or replace function orders_item_stock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform move_item_stock(case when tg_op = 'UPDATE' then held_lines(old.kind, old.status, old.lines) else '[]'::jsonb end,
    held_lines(new.kind, new.status, new.lines));
  return null;
end $$;
drop trigger if exists orders_item_stock_ins on orders;
create trigger orders_item_stock_ins after insert on orders for each row execute function orders_item_stock();
drop trigger if exists orders_item_stock_upd on orders;
create trigger orders_item_stock_upd after update of status, lines, kind on orders for each row
  when (old.status is distinct from new.status or old.lines is distinct from new.lines or old.kind is distinct from new.kind)
  execute function orders_item_stock();

create or replace function apply_stock(p_order uuid, p_sign int, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare o orders; v jsonb;
begin
  select * into o from orders where id = p_order;
  v := active_lines(o.lines);
  if o.free_cup is not null then
    v := v || coalesce((select jsonb_build_object('itemId', id, 'sizeIndex', coalesce((o.free_cup->>'sizeIndex')::int, 0), 'qty', 1)
      from items where name = o.free_cup->>'name' limit 1), '[]'::jsonb);
  end if;
  perform lines_stock(p_order, v, p_sign, p_kind);
  -- استرجاع مدفوع أُعيد إلى المخزون: تعود كميته إلى المتجر
  if p_kind = 'refund' then perform move_item_stock(active_lines(o.lines), '[]'::jsonb); end if;
end $$;

-- rows بترتيب الأحجام الجديد: {qty, was, from}. was وfrom ما رآه المدير حين فتح الصنف،
-- فيُطبَّق الفرق على الكمية الحالية ولا يضيع بيع جرى أثناء التعديل. qty فارغة تعني كمية غير محدودة
create or replace function staff_set_stock(p_item uuid, p_rows jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v jsonb := '{}'::jsonb; r record; v_now int;
begin
  perform require_role(array['owner','manager']);
  perform 1 from item_stock where item_id = p_item for update;
  for r in select x, (n - 1)::int as i from jsonb_array_elements(p_rows) with ordinality t(x, n) loop
    continue when nullif(r.x->>'qty', '') is null;
    select qty into v_now from item_stock where item_id = p_item and size_index = nullif(r.x->>'from', '')::int;
    v := v || jsonb_build_object(r.i::text, greatest(0, case
      when v_now is null or nullif(r.x->>'was', '') is null then (r.x->>'qty')::int
      else v_now + (r.x->>'qty')::int - (r.x->>'was')::int end));
  end loop;
  delete from item_stock where item_id = p_item;
  insert into item_stock (item_id, size_index, qty) select p_item, key::int, value::int from jsonb_each_text(v);
end $$;

create or replace function get_menu() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'sort', sort, 'visible', visible, 'kind', kind) order by sort)
                            from categories), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'multi', multi, 'coldOnly', cold_only,
                          'defaultIndex', default_index, 'options', options) order by name) from option_groups), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'categoryId', category_id, 'name', name,
                          'description', description, 'sizes', sizes_with_stock(items), 'hot', hot, 'cold', cold, 'groupIds', to_jsonb(group_ids),
                          'noteTitle', note_title, 'allergens', to_jsonb(allergens), 'available', available, 'freeCupEligible', free_cup_eligible, 'image', image_rev, 'featured', featured, 'sort', sort)
                          order by sort) from items), '[]'::jsonb),
    'settings', (select jsonb_build_object('stampMin', stamp_min, 'stampsForFree', stamps_for_free,
                   'pointsPerRiyal', points_per_riyal, 'pointsPerRiyalDiscount', points_per_riyal_discount,
                   'deliveryEnabled', delivery_enabled, 'storeName', store_name, 'legalName', legal_name,
                   'crNumber', cr_number, 'vatNumber', vat_number, 'vatEnabled', vat_enabled, 'vatRate', vat_rate,
                   'address', address, 'phone', phone, 'receiptFooter', receipt_footer, 'invoicePrefix', invoice_prefix,
                   'tableCount', table_count, 'payFirst', pay_first, 'approveFirst', approve_first,
                   'approveTakeaway', approve_takeaway, 'ordersPaused', orders_paused, 'hours', hours, 'openNow', store_open(now()),
                   'whatsapp', whatsapp, 'mapUrl', map_url, 'email', email, 'banner', banner)
                 from settings where id = 1)
  );
$$;

-- ═════════════ تنبيه «طلبك جاهز» ═════════════
-- جدولان لا يصل إليهما إلا الخادم. مفتاح الإرسال يولّده الخادم بنفسه أول مرة

create table if not exists push_keys (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_jwk jsonb not null
);
create table if not exists push_subs (
  order_id uuid not null references orders(id) on delete cascade,
  endpoint text not null,
  created_at timestamptz not null default now(),
  primary key (order_id, endpoint)
);
alter table push_keys enable row level security;
alter table push_subs enable row level security;

revoke all on item_stock, push_keys, push_subs from public, anon, authenticated;
grant select, insert, update, delete on push_keys, push_subs to service_role;

do $$
declare f text;
begin
  foreach f in array array['sizes_with_stock(items)', 'move_item_stock(jsonb,jsonb)', 'held_lines(text,text,jsonb)', 'orders_item_stock()', 'apply_stock(uuid,int,text)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  revoke execute on function staff_set_stock(uuid, jsonb) from public, anon;
  grant execute on function staff_set_stock(uuid, jsonb) to authenticated;
  grant execute on function get_menu() to anon, authenticated, service_role;
end $$;
