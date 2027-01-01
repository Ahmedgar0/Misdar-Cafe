-- بن 249: الترحيل الثامن. شرائح الرئيسية، والملف الشخصي وهدية يوم الميلاد، وصورة المقهى، وسياسة المتجر.
-- يُشغَّل بعد 007_ops.sql، ويمكن تشغيله أكثر من مرة دون ضرر.

alter table settings add column if not exists banners jsonb not null default '[]'::jsonb;
alter table settings add column if not exists birthday_gift boolean not null default true;
alter table settings add column if not exists store_policy text not null default '';
alter table settings add column if not exists photo_rev int not null default 0;
-- الإعلان الواحد السابق يصير الشريحة الأولى
update settings set banners = jsonb_build_array(banner) where banners = '[]'::jsonb and coalesce(banner->>'title', '') <> '';

-- اليوم والشهر فقط، دون سنة الميلاد
alter table customers add column if not exists name text not null default '';
alter table customers add column if not exists birth_month int check (birth_month between 1 and 12);
alter table customers add column if not exists birth_day int check (birth_day between 1 and 31);
alter table customers add column if not exists birthday_set_on date;
alter table customers add column if not exists birthday_gift_on date;
-- أختام تنتظر خلف كوب جاهز، فلا تضيع حين تُصفَّر البطاقة
alter table customers add column if not exists held_stamps int not null default 0 check (held_stamps >= 0);
alter table customers add column if not exists prev_stamps int not null default 0;

alter table loyalty_ledger drop constraint if exists loyalty_ledger_kind_check;
alter table loyalty_ledger add constraint loyalty_ledger_kind_check check (kind in
  ('earn','redeem','free_cup','refund','adjust','reverse','birthday'));

-- قفزة إلى بطاقة مكتملة (إعادة كوب أو تعديل يدوي) تحفظ ما كان فيها، وتصفيرها بعد الكوب يعيده
create or replace function customers_hold_stamps() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_need int := (select stamps_for_free from settings where id = 1);
begin
  new.prev_stamps := old.stamps;
  if new.stamps >= v_need and new.stamps - old.stamps > 1 and old.stamps > 0 and new.held_stamps = old.held_stamps then
    new.held_stamps := old.held_stamps + old.stamps;
  elsif new.stamps = 0 and old.stamps >= v_need and old.held_stamps > 0 then
    new.stamps := least(v_need, old.held_stamps);
    new.held_stamps := old.held_stamps - new.stamps;
  end if;
  return new;
end $$;
drop trigger if exists customers_hold_stamps_upd on customers;
create trigger customers_hold_stamps_upd before update of stamps on customers for each row
  when (old.stamps is distinct from new.stamps) execute function customers_hold_stamps();

-- من بقي له ختم واحد: إعادة الكوب تبدو كختم عادي، فنميزها بحركتها ونحفظ أختامه
create or replace function ledger_hold_stamps() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_need int := (select stamps_for_free from settings where id = 1);
begin
  if new.kind in ('refund', 'reverse') and new.stamps > 1 then
    update customers set held_stamps = held_stamps + prev_stamps, prev_stamps = 0
      where id = new.customer_id and stamps = v_need and prev_stamps = v_need - 1;
  end if;
  return null;
end $$;
drop trigger if exists ledger_hold_stamps_ins on loyalty_ledger;
create trigger ledger_hold_stamps_ins after insert on loyalty_ledger for each row execute function ledger_hold_stamps();

-- كوب هدية مرة في السنة: من يوم الميلاد وحتى ستة أيام بعده، لمن سجّله قبل أسبوع وله طلب مدفوع سابق
create or replace function grant_birthdays(p_customer uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare v_today date := (now() at time zone 'Asia/Riyadh')::date; s settings; c customers; n int := 0;
begin
  select * into s from settings where id = 1;
  if not s.birthday_gift then return 0; end if;
  for c in
    select x.* from customers x
    where x.birth_month is not null and (p_customer is null or x.id = p_customer)
      and x.birthday_set_on <= v_today - 7 and (x.birthday_gift_on is null or x.birthday_gift_on < v_today - 300)
      and exists (select 1 from generate_series(0, 6) d, lateral (select v_today - d as day) t
        where extract(month from t.day) = x.birth_month
          and (extract(day from t.day) = x.birth_day
            -- 29 فبراير في السنة البسيطة يُحتفل به يوم 28
            or (x.birth_month = 2 and x.birth_day = 29 and extract(day from t.day) = 28 and extract(month from t.day + 1) = 3)))
      and exists (select 1 from orders o where o.customer_id = x.id and o.payment_status = 'paid')
    for update skip locked
  loop
    if c.stamps >= s.stamps_for_free then
      update customers set held_stamps = held_stamps + s.stamps_for_free, birthday_gift_on = v_today where id = c.id;
    else
      update customers set held_stamps = held_stamps + stamps, stamps = s.stamps_for_free, birthday_gift_on = v_today where id = c.id;
    end if;
    insert into loyalty_ledger (customer_id, kind, stamps) values (c.id, 'birthday', s.stamps_for_free);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function customer_me(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := session_customer(p_token);
begin
  perform grant_birthdays(v_id);
  return jsonb_build_object(
    'loyalty', (select jsonb_build_object('stamps', stamps, 'points', points, 'held', held_stamps) from customers where id = v_id),
    'profile', (select jsonb_build_object('name', name, 'birthMonth', birth_month, 'birthDay', birth_day) from customers where id = v_id),
    'history', coalesce((
      select jsonb_agg(h) from (
        select jsonb_build_object('id', l.id::text, 'kind', l.kind, 'points', l.points, 'stamps', l.stamps,
          'orderNumber', coalesce(o.number, ''), 'createdAt', l.created_at) as h
        from loyalty_ledger l left join orders o on o.id = l.order_id
        where l.customer_id = v_id order by l.created_at desc, l.id desc limit 20
      ) t), '[]'::jsonb)
  );
end $$;

-- يوم الميلاد يُسجَّل مرة واحدة، وتصحيحه من المقهى
create or replace function save_profile(p_token uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid := session_customer(p_token); v_m int := nullif(p->>'birthMonth', '')::int; v_d int := nullif(p->>'birthDay', '')::int;
begin
  update customers set name = left(regexp_replace(trim(coalesce(p->>'name', name)), '\s+', ' ', 'g'), 40) where id = v_id;
  if v_m is null and v_d is null then return; end if;
  if v_m is null or v_d is null or v_m not between 1 and 12
    or v_d not between 1 and extract(day from make_date(2024, v_m, 1) + interval '1 month - 1 day')::int then raise exception 'BAD_BIRTHDAY'; end if;
  update customers set birth_month = v_m, birth_day = v_d, birthday_set_on = (now() at time zone 'Asia/Riyadh')::date
    where id = v_id and birth_month is null;
end $$;

create or replace function staff_clear_birthday(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role(array['owner','manager']);
  -- تاريخ آخر هدية يبقى، فلا تتكرر في السنة نفسها
  update customers set birth_month = null, birth_day = null, birthday_set_on = null where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
end $$;

create or replace function staff_customers(p_search text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_q text := trim(coalesce(p_search, '')); v_num text := regexp_replace(regexp_replace(coalesce(p_search, ''), '[^0-9]', '', 'g'), '^(966|0)', '');
begin
  perform require_role(array['owner','manager','cashier']);
  return coalesce((select jsonb_agg(j) from (
    select jsonb_build_object('id', c.id, 'phone', c.phone, 'name', c.name, 'birthMonth', c.birth_month, 'birthDay', c.birth_day,
      'stamps', c.stamps, 'points', c.points, 'createdAt', c.created_at,
      'orders', (select count(*) from orders o where o.customer_id = c.id and o.payment_status = 'paid' and o.status <> 'refunded'),
      'spent', (select coalesce(sum(total), 0) from orders o where o.customer_id = c.id and o.payment_status = 'paid' and o.status <> 'refunded'),
      'lastOrder', (select max(created_at) from orders o where o.customer_id = c.id)) as j
    from customers c
    where v_q = '' or (v_num <> '' and c.phone like '%' || v_num || '%') or position(lower(v_q) in lower(c.name)) > 0
    order by (select max(created_at) from orders o where o.customer_id = c.id) desc nulls last
    limit 100) t), '[]'::jsonb);
end $$;

-- كل شريحة: {enabled, title, text, target, until}. target: item:<رقم الصنف> أو menu أو store أو rewards أو profile
create or replace function staff_save_banners(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare b jsonb; v jsonb := '[]'::jsonb; v_title text; v_target text;
begin
  perform require_role(array['owner','manager']);
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 6 then raise exception 'BANNER_COUNT'; end if;
  for b in select x from jsonb_array_elements(p) with ordinality t(x, n) order by n loop
    v_title := left(trim(coalesce(b->>'title', '')), 60); v_target := coalesce(b->>'target', 'menu');
    if v_title = '' then raise exception 'BANNER_TITLE'; end if;
    if v_target !~ '^(menu|store|rewards|profile|item:[0-9a-f-]{36})$' then raise exception 'BANNER_TARGET'; end if;
    v := v || jsonb_build_object('enabled', coalesce((b->>'enabled')::boolean, false), 'title', v_title, 'text', left(trim(coalesce(b->>'text', '')), 120),
      'target', v_target, 'until', coalesce(nullif(b->>'until', '')::date::text, ''));
  end loop;
  update settings set banners = v, banner = '{"enabled": false}'::jsonb where id = 1;
end $$;

create or replace function staff_save_extras(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role(array['owner','manager']);
  update settings set birthday_gift = coalesce((p->>'birthdayGift')::boolean, birthday_gift),
    store_policy = left(trim(coalesce(p->>'storePolicy', store_policy)), 1500) where id = 1;
end $$;

-- صورة المقهى في الرئيسية
create table if not exists site_images (
  id text primary key check (id = 'cafe'),
  mime text not null,
  data text not null
);
alter table site_images enable row level security;
revoke all on site_images from public, anon, authenticated;

create or replace function get_site_image() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('mime', mime, 'data', data) from site_images where id = 'cafe';
$$;
create or replace function staff_set_site_image(p_mime text, p_data text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role(array['owner','manager']);
  if coalesce(p_data, '') = '' then
    delete from site_images where id = 'cafe';
    update settings set photo_rev = 0 where id = 1;
    return;
  end if;
  if p_mime not in ('image/webp', 'image/jpeg') or length(p_data) > 600000 or p_data !~ '^[A-Za-z0-9+/]+=*$' then raise exception 'BAD_IMAGE'; end if;
  insert into site_images (id, mime, data) values ('cafe', p_mime, p_data) on conflict (id) do update set mime = excluded.mime, data = excluded.data;
  update settings set photo_rev = greatest(photo_rev + 1, extract(epoch from clock_timestamp())::int) where id = 1;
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
                   'whatsapp', whatsapp, 'mapUrl', map_url, 'email', email, 'banner', banner, 'banners', banners, 'birthdayGift', birthday_gift,
                   'storePolicy', store_policy, 'photo', photo_rev)
                 from settings where id = 1)
  );
$$;

do $$
declare f text;
begin
  foreach f in array array['grant_birthdays(uuid)', 'customers_hold_stamps()', 'ledger_hold_stamps()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  grant execute on function grant_birthdays(uuid) to service_role;
  foreach f in array array['staff_clear_birthday(uuid)', 'staff_customers(text)', 'staff_save_banners(jsonb)', 'staff_save_extras(jsonb)', 'staff_set_site_image(text,text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['get_menu()', 'customer_me(uuid)', 'save_profile(uuid,jsonb)', 'get_site_image()'] loop
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
end $$;
