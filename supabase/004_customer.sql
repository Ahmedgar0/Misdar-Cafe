-- بن 249: الترحيل الرابع. تجربة العميل: قبول السفري، إلغاء العميل، أوقات العمل، بيانات التواصل، ومسببات الحساسية.
-- يُشغَّل بعد 003_open_tabs.sql، ويمكن تشغيله أكثر من مرة دون ضرر.
-- السعرات والكافيين والملح ودقائق المشي تُحفظ مع كل حجم داخل items.sizes ولا تحتاج أعمدة.

alter table settings add column if not exists approve_takeaway boolean not null default true;
alter table settings add column if not exists orders_paused boolean not null default false;
alter table settings add column if not exists hours jsonb not null default '{"enabled": false, "days": []}'::jsonb;
alter table settings add column if not exists whatsapp text not null default '';
alter table settings add column if not exists map_url text not null default '';
alter table settings add column if not exists email text not null default '';
alter table items add column if not exists allergens text[] not null default '{}';
alter table orders add column if not exists accepted_at timestamptz;
alter table orders add column if not exists cancel_reason text not null default '';
alter table orders add column if not exists customer_cancelled boolean not null default false;
create index if not exists orders_customer_idx on orders (customer_id) where customer_id is not null;

-- ═════════════ أوقات العمل ═════════════

-- days: سبعة أيام تبدأ بالأحد، {open, close, closed}. إغلاق أبكر من الفتح يعني بعد منتصف الليل
create or replace function store_open(p_at timestamptz) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare h jsonb; v_local timestamp := p_at at time zone 'Asia/Riyadh'; v_day int := extract(dow from v_local)::int; v_time time := v_local::time;
  d jsonb; y jsonb; v_paused boolean;
begin
  select hours, orders_paused into h, v_paused from settings where id = 1;
  if v_paused then return false; end if;
  if not coalesce((h->>'enabled')::boolean, false) or jsonb_array_length(coalesce(h->'days', '[]'::jsonb)) <> 7 then return true; end if;
  d := h->'days'->v_day;
  y := h->'days'->((v_day + 6) % 7);
  if not coalesce((d->>'closed')::boolean, false) and v_time >= (d->>'open')::time
    and ((d->>'close')::time <= (d->>'open')::time or v_time < (d->>'close')::time) then return true; end if;
  return not coalesce((y->>'closed')::boolean, false) and (y->>'close')::time <= (y->>'open')::time and v_time < (y->>'close')::time;
end $$;

create or replace function check_open() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if (select orders_paused from settings where id = 1) then raise exception 'ORDERS_PAUSED'; end if;
  if not store_open(now()) then raise exception 'STORE_CLOSED'; end if;
end $$;

-- ═════════════ العميل ═════════════

create or replace function order_json(o orders) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', o.id, 'number', o.number, 'status', o.status, 'paymentStatus', o.payment_status,
    'payMethod', o.pay_method, 'serviceType', o.service_type, 'table', o.table_no,
    'later', o.arrive_later, 'pickup', o.pickup, 'lines', o.lines, 'freeCup', o.free_cup,
    'subtotal', o.subtotal, 'discount', o.discount, 'manualDiscount', o.manual_discount,
    'discountReason', o.discount_reason, 'total', o.total,
    'pointsUsed', o.points_used, 'pointsEarned', o.points_earned, 'qualifies', o.qualifies,
    'loyaltySettled', o.loyalty_settled, 'channel', o.channel, 'kind', o.kind,
    'tabId', o.tab_id, 'tabToken', (select t.token from tabs t where t.id = o.tab_id), 'tabName', (select tab_name(t) from tabs t where t.id = o.tab_id),
    'customerPhone', (select phone from customers c where c.id = o.customer_id),
    'createdBy', staff_name(o.created_by),
    'invoiceId', (select i.id from invoices i where i.order_id = o.id and i.kind = 'invoice'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('method', p.method, 'kind', p.kind, 'amount', p.amount) order by p.id)
                          from payments p where p.order_id = o.id), '[]'::jsonb),
    'acceptedAt', o.accepted_at, 'cancelReason', o.cancel_reason, 'customerCancelled', o.customer_cancelled,
    -- سجل العميل يساعد الكاشير على قبول طلب من خارج المقهى
    'customerVisits', (select count(*) from orders x where x.customer_id = o.customer_id and x.payment_status = 'paid' and x.kind <> 'round'),
    'customerDropped', (select count(*) from orders x where x.customer_id = o.customer_id and x.status = 'cancelled' and x.accepted_at is not null and not x.customer_cancelled),
    'createdAt', o.created_at
  );
$$;

create or replace function get_tab(p_tab uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t tabs;
begin
  select * into t from tabs where token = p_tab;
  if not found then raise exception 'NOT_FOUND'; end if;
  return jsonb_build_object('token', t.token, 'table', t.table_no, 'name', tab_name(t), 'status', t.status,
    'billRequested', t.bill_requested_at is not null, 'linked', t.customer_id is not null, 'closeReason', case when t.status = 'cancelled' then t.close_reason else '' end,
    'payFirst', t.status = 'pending' and (select pay_first from settings where id = 1),
    'total', case when t.order_id is not null then (select total from orders where id = t.order_id) else tab_total(t.id) end,
    'invoiceId', (select id from invoices where order_id = t.order_id and kind = 'invoice'),
    'rounds', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'lines', active_lines(o.lines),
        'total', o.total, 'createdAt', o.created_at) order by o.created_at)
      from orders o where o.tab_id = t.id and o.kind = 'round'), '[]'::jsonb));
end $$;

create or replace function place_table_order(p_table int, p_lines jsonb, p_token uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tabs; o orders; v_cust uuid;
begin
  if p_token is not null then select customer_id into v_cust from sessions where token = p_token; end if;
  -- من بدأ حسابه يكمل طلبه، والإغلاق أو الإيقاف المؤقت يمنع الحسابات الجديدة فقط
  if not exists (select 1 from tabs where table_no = p_table and status = 'open') then perform check_open(); end if;
  t := table_tab(p_table, v_cust);
  if (select count(*) from orders where tab_id = t.id and created_at > now() - interval '2 minutes') >= 5
    or (select coalesce(sum(coalesce((l->>'qty')::int, 1)), 0) from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) l) > 40 then
    raise exception 'TOO_MANY';
  end if;
  o := add_round(t, jsonb_build_object('lines', p_lines), 'dinein', 'online', case when t.status = 'pending' then 'held' else 'new' end);
  -- من يطلب من جديد لم يعد ينتظر حسابه
  update tabs set bill_requested_at = null where id = t.id;
  return get_tab(t.token);
end $$;

create or replace function place_order(p_token uuid, p_input jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := session_customer(p_token); v_order orders;
begin
  perform check_open();
  if (select count(*) from orders where customer_id = v_id and kind = 'order' and payment_status = 'unpaid'
      and status in ('awaiting_payment', 'waiting_arrival', 'held', 'new', 'preparing', 'ready') and created_at > now() - interval '12 hours') >= 3 then
    raise exception 'ACTIVE_LIMIT';
  end if;
  -- الطلب من الطاولة يدخل في حسابها المفتوح عبر place_table_order
  if p_input->'service'->>'type' = 'dinein' and coalesce(p_input->>'payMethod', 'cashier') = 'cashier' then
    if nullif(p_input->'service'->>'table', '') is not null then raise exception 'USE_TAB'; end if;
    -- المكافآت لمن سيدفع لاحقاً تُستخدم عند المحاسبة
    p_input := p_input || '{"usePoints": false, "freeCup": null}'::jsonb;
  end if;
  v_order := create_order(v_id, p_input, 'online');
  -- السفري والدفع عند الكاشير: يقبله الكاشير فيبدأ التحضير دون انتظار الوصول
  if v_order.status = 'waiting_arrival' and v_order.service_type = 'takeaway' and v_order.pickup <> 'arrive' then
    update orders set status = case when (select approve_takeaway from settings where id = 1) then 'held' else 'new' end
      where id = v_order.id returning * into v_order;
  end if;
  if v_order.total = 0 then
    perform pay_order(v_order.id, null);
    select * into v_order from orders where id = v_order.id;
  end if;
  return order_json(v_order);
end $$;

-- إلغاء العميل طلبه قبل بدء تحضيره. تعود نقاطه وكوبه المجاني
create or replace function cancel_my_order(p_token uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := session_customer(p_token); o orders; s settings;
begin
  select * into o from orders where id = p_id and customer_id = v_id and kind = 'order' for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.status = 'cancelled' then return order_json(o); end if;
  if o.payment_status = 'paid' then raise exception 'PAID_CANCEL'; end if;
  if o.status not in ('awaiting_payment', 'waiting_arrival', 'held', 'new') then raise exception 'STARTED'; end if;
  if not o.loyalty_settled and (o.points_used > 0 or o.free_cup is not null) then
    select * into s from settings where id = 1;
    update customers set points = points + o.points_used,
      stamps = case when o.free_cup is not null then s.stamps_for_free else stamps end where id = v_id;
    insert into loyalty_ledger (customer_id, order_id, kind, points, stamps)
    values (v_id, o.id, 'refund', o.points_used, case when o.free_cup is not null then s.stamps_for_free else 0 end);
  end if;
  update orders set status = 'cancelled', customer_cancelled = true, updated_at = now() where id = o.id returning * into o;
  perform write_audit('guest_cancel', null, o.id, o.total, o.number || ' · ألغاه العميل', null);
  return order_json(o);
end $$;

create or replace function cancel_my_round(p_tab uuid, p_round uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tabs; o orders;
begin
  select * into t from tabs where token = p_tab for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if t.status not in ('pending', 'open') then raise exception 'TAB_CLOSED'; end if;
  select * into o from orders where id = p_round and tab_id = t.id and kind = 'round' for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.status = 'cancelled' then return get_tab(p_tab); end if;
  if o.payment_status = 'paid' then raise exception 'PAID_CANCEL'; end if;
  -- ما أضافه الكاشير بنفسه يلغيه الكاشير
  if o.channel <> 'online' or o.status not in ('held', 'new') then raise exception 'STARTED'; end if;
  update orders set status = 'cancelled', customer_cancelled = true, updated_at = now() where id = o.id;
  perform write_audit('guest_cancel', t.id, o.id, o.total, o.number || ' · ألغاه العميل', null);
  perform close_empty_tab(t.id);
  return get_tab(p_tab);
end $$;

-- ═════════════ الموظفون ═════════════

create or replace function staff_order_accept(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_role(array['owner','manager','cashier']); o orders;
begin
  select * into o from orders where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.kind <> 'order' or o.status <> 'held' then raise exception 'CLOSED'; end if;
  update orders set status = 'new', accepted_at = now(), updated_at = now() where id = o.id;
  perform write_audit('accept', null, o.id, o.total, o.number, null);
end $$;

create or replace function staff_order_reject(p_id uuid, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_role(array['owner','manager','cashier']); o orders;
begin
  select * into o from orders where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.kind <> 'order' or o.status <> 'held' then raise exception 'CLOSED'; end if;
  update orders set cancel_reason = left(trim(coalesce(p_reason, '')), 120) where id = o.id;
  perform staff_cancel_order(o.id, p_reason);
end $$;

drop function if exists staff_tab_reject(uuid);
create or replace function staff_tab_reject(p_tab uuid, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_role(array['owner','manager','cashier']); t tabs;
begin
  select * into t from tabs where id = p_tab for update;
  if not found or t.status <> 'pending' then raise exception 'TAB_CLOSED'; end if;
  perform write_audit('reject', t.id, null, tab_total(t.id), tab_name(t) || case when trim(coalesce(p_reason, '')) <> '' then ' · ' || trim(p_reason) else '' end, null);
  update orders set status = 'cancelled', updated_at = now() where tab_id = t.id and status = 'held';
  update tabs set status = 'cancelled', closed_at = now(), closed_by = v_uid, close_reason = left(trim(coalesce(p_reason, '')), 120) where id = t.id;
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
    'salesYear', v_year);
end $$;

-- ═════════════ القائمة والإعدادات ═════════════

create or replace function get_menu() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'sort', sort, 'visible', visible) order by sort)
                            from categories), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'multi', multi, 'coldOnly', cold_only,
                          'defaultIndex', default_index, 'options', options) order by name) from option_groups), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'categoryId', category_id, 'name', name,
                          'description', description, 'sizes', sizes, 'hot', hot, 'cold', cold, 'groupIds', to_jsonb(group_ids),
                          'noteTitle', note_title, 'allergens', to_jsonb(allergens), 'available', available, 'freeCupEligible', free_cup_eligible, 'sort', sort)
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
  insert into items (id, category_id, name, description, sizes, hot, cold, group_ids, note_title, available, free_cup_eligible, sort, allergens)
  values ((p->>'id')::uuid, (p->>'categoryId')::uuid, p->>'name', coalesce(p->>'description', ''), coalesce(p->'sizes', '[]'::jsonb),
    coalesce((p->>'hot')::boolean, true), coalesce((p->>'cold')::boolean, false),
    coalesce((select array_agg(value::uuid) from jsonb_array_elements_text(p->'groupIds')), '{}'),
    coalesce(p->>'noteTitle', ''), coalesce((p->>'available')::boolean, true),
    coalesce((p->>'freeCupEligible')::boolean, false), coalesce((p->>'sort')::int, 0),
    coalesce((select array_agg(value) from jsonb_array_elements_text(coalesce(p->'allergens', '[]'::jsonb))), '{}'))
  on conflict (id) do update set category_id = excluded.category_id, name = excluded.name, description = excluded.description,
    sizes = excluded.sizes, hot = excluded.hot, cold = excluded.cold, group_ids = excluded.group_ids,
    note_title = excluded.note_title, available = excluded.available, free_cup_eligible = excluded.free_cup_eligible,
    sort = excluded.sort, allergens = excluded.allergens;
end $$;

create or replace function staff_save_service(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_map text := trim(coalesce(p->>'mapUrl', ''));
begin
  perform require_role(array['owner','manager']);
  if v_map <> '' and v_map !~* '^https://' then raise exception 'MAP_URL'; end if;
  if p ? 'hours' and jsonb_array_length(p->'hours'->'days') <> 7 then raise exception 'HOURS'; end if;
  update settings set
    table_count = greatest(1, least(200, coalesce((p->>'tableCount')::int, table_count))),
    pay_first = coalesce((p->>'payFirst')::boolean, pay_first),
    approve_first = coalesce((p->>'approveFirst')::boolean, approve_first),
    approve_takeaway = coalesce((p->>'approveTakeaway')::boolean, approve_takeaway),
    orders_paused = coalesce((p->>'ordersPaused')::boolean, orders_paused),
    hours = coalesce(p->'hours', hours),
    whatsapp = coalesce(trim(p->>'whatsapp'), whatsapp),
    map_url = case when p ? 'mapUrl' then v_map else map_url end,
    email = coalesce(trim(p->>'email'), email)
  where id = 1;
end $$;

-- ═════════════ صلاحيات التنفيذ ═════════════

do $$
declare f text;
begin
  foreach f in array array['order_json(orders)', 'store_open(timestamptz)', 'check_open()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['staff_order_accept(uuid)', 'staff_order_reject(uuid,text)', 'staff_tab_reject(uuid,text)', 'staff_alerts()',
    'staff_save_item(jsonb)', 'staff_save_service(jsonb)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['get_menu()', 'get_tab(uuid)', 'place_table_order(int,jsonb,uuid)', 'place_order(uuid,jsonb)',
    'cancel_my_order(uuid,uuid)', 'cancel_my_round(uuid,uuid)'] loop
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end $$;
