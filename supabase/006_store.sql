-- بن 249: الترحيل السادس. المتجر (بن وأوانٍ)، وملاحظات العملاء، وإعلان الرئيسية.
-- يُشغَّل بعد 005_menu.sql، ويمكن تشغيله أكثر من مرة دون ضرر.

-- القسم إما من قائمة المقهى أو من المتجر. منتجات المتجر تُطلب من السلة نفسها وتُستلم من المقهى
alter table categories add column if not exists kind text not null default 'menu';
do $$ begin
  alter table categories add constraint categories_kind_check check (kind in ('menu', 'store'));
exception when duplicate_object then null; end $$;
alter table settings add column if not exists banner jsonb not null default '{"enabled": false}'::jsonb;

create table if not exists feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  customer_id uuid references customers(id) on delete set null,
  phone text not null default '',
  table_no int,
  rating int check (rating between 1 and 5),
  body text not null default '',
  handled_at timestamptz,
  handled_by uuid
);
alter table feedback enable row level security;
create index if not exists feedback_open_idx on feedback (created_at desc) where handled_at is null;

create or replace function submit_feedback(p jsonb, p_token uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_cust uuid; v_body text := trim(coalesce(p->>'body', '')); v_rating int := nullif(p->>'rating', '')::int; v_phone text := trim(coalesce(p->>'phone', ''));
begin
  if p_token is not null then select customer_id into v_cust from sessions where token = p_token; end if;
  if v_rating is null and v_body = '' then raise exception 'FEEDBACK_EMPTY'; end if;
  if v_rating is not null and v_rating not between 1 and 5 then raise exception 'FEEDBACK_EMPTY'; end if;
  if v_phone <> '' and v_phone !~ '^05[0-9]{8}$' then raise exception 'BAD_PHONE'; end if;
  -- حد عام يمنع إغراق اللوحة، وحد لكل عميل مسجل
  perform pg_advisory_xact_lock(24906);
  if (select count(*) from feedback where created_at > now() - interval '10 minutes') >= 30
    or (v_cust is not null and (select count(*) from feedback where customer_id = v_cust and created_at > now() - interval '1 hour') >= 5) then
    raise exception 'TOO_MANY';
  end if;
  insert into feedback (customer_id, phone, table_no, rating, body)
  values (v_cust, coalesce('+966' || nullif(substr(v_phone, 2), ''), (select phone from customers where id = v_cust), ''), nullif(p->>'table', '')::int, v_rating, left(v_body, 1000));
end $$;

create or replace function staff_feedback(p_all boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_role(array['owner','manager']);
  return jsonb_build_object(
    'average', (select round(avg(rating), 1) from feedback where rating is not null and created_at > now() - interval '30 days'),
    'count', (select count(*) from feedback where rating is not null and created_at > now() - interval '30 days'),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'createdAt', created_at, 'phone', phone, 'table', table_no, 'rating', rating,
        'body', body, 'handledAt', handled_at, 'handledBy', staff_name(handled_by)) order by created_at desc)
      from (select * from feedback where p_all or handled_at is null order by created_at desc limit 200) f), '[]'::jsonb));
end $$;

create or replace function staff_feedback_done(p_id uuid, p_done boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_role(array['owner','manager']);
begin
  update feedback set handled_at = case when p_done then now() end, handled_by = case when p_done then v_uid end where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
end $$;

-- target: item:<رقم الصنف> أو menu أو store. until: آخر يوم للعرض بتوقيت الرياض، أو فارغ
create or replace function staff_save_banner(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_title text := left(trim(coalesce(p->>'title', '')), 60); v_target text := coalesce(p->>'target', 'menu');
begin
  perform require_role(array['owner','manager']);
  if coalesce((p->>'enabled')::boolean, false) and v_title = '' then raise exception 'BANNER_TITLE'; end if;
  if v_target !~ '^(menu|store|item:[0-9a-f-]{36})$' then raise exception 'BANNER_TARGET'; end if;
  update settings set banner = jsonb_build_object('enabled', coalesce((p->>'enabled')::boolean, false), 'title', v_title,
    'text', left(trim(coalesce(p->>'text', '')), 120), 'target', v_target, 'until', coalesce(nullif(p->>'until', '')::date::text, '')) where id = 1;
end $$;

create or replace function staff_save_category(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role(array['owner','manager']);
  insert into categories (id, name, sort, visible, kind)
  values ((p->>'id')::uuid, p->>'name', coalesce((p->>'sort')::int, 0), coalesce((p->>'visible')::boolean, true), coalesce(p->>'kind', 'menu'))
  on conflict (id) do update set name = excluded.name, sort = excluded.sort, visible = excluded.visible,
    kind = case when p ? 'kind' then excluded.kind else categories.kind end;
end $$;

create or replace function staff_alerts() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_role text := staff_role(); v_money boolean; v_day timestamptz; v_year numeric;
begin
  if v_role is null then raise exception 'NOT_STAFF'; end if;
  v_money := v_role in ('owner', 'manager');
  v_day := ((now() at time zone 'Asia/Riyadh')::date::timestamp) at time zone 'Asia/Riyadh';
  if v_money then
    select coalesce(sum(case when kind = 'credit_note' then -total else total end), 0) into v_year from invoices where issued_at > now() - interval '12 months';
  end if;
  return jsonb_build_object(
    'pending', (select count(*) from tabs where status = 'pending'),
    'bills', (select count(*) from tabs where status = 'open' and bill_requested_at is not null),
    'calls', (select count(*) from waiter_calls where resolved_at is null),
    'newOrders', (select count(*) from orders where (status = 'new' and kind <> 'bill') or (status = 'held' and kind = 'order')),
    'lastOrder', (select max(created_at) from orders where kind <> 'bill' and status in ('held', 'new')),
    'openTabs', (select count(*) from tabs where status in ('pending', 'open')),
    'openTotal', case when v_role <> 'barista' then (select coalesce(sum(tab_total(id)), 0) from tabs where status in ('pending', 'open')) end,
    'unpaidOrders', (select count(*) from orders where kind = 'order' and payment_status = 'unpaid' and pay_method = 'cashier'
      and status in ('waiting_arrival', 'new', 'preparing', 'ready', 'done')),
    'uncollected', case when v_money then (select jsonb_build_object('count', count(*), 'total', coalesce(sum(amount), 0))
      from audit_log where action = 'uncollected' and at >= v_day) end,
    'voids', case when v_money then (select jsonb_build_object('count', count(*), 'total', coalesce(sum(amount), 0))
      from audit_log where action in ('void', 'cancel') and at >= v_day) end,
    'feedback', case when v_money then (select count(*) from feedback where handled_at is null) end,
    'salesYear', v_year);
end $$;

create or replace function get_menu() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'sort', sort, 'visible', visible, 'kind', kind) order by sort)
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
                   'whatsapp', whatsapp, 'mapUrl', map_url, 'email', email, 'banner', banner)
                 from settings where id = 1)
  );
$$;

do $$
declare f text;
begin
  foreach f in array array['staff_feedback(boolean)', 'staff_feedback_done(uuid,boolean)', 'staff_save_banner(jsonb)', 'staff_save_category(jsonb)', 'staff_alerts()'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['get_menu()', 'submit_feedback(jsonb,uuid)'] loop
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
end $$;
