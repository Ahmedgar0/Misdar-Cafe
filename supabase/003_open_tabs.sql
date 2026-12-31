-- بن 249: الترحيل الثالث. الحساب المفتوح للطاولات (اطلب ثم ادفع)، موافقة المدير، سجل العمليات، ورمز الدخول عبر SMS.
-- يُشغَّل بعد schema.sql و 002_admin_pos.sql، ويمكن تشغيله أكثر من مرة دون ضرر.
--
-- الفكرة: كل إرسال من الطاولة «جولة» (orders.kind = 'round') يحضّرها الباريستا وحدها، وتتبع حساباً (tabs).
-- عند المحاسبة تُجمع بنود الجولات في طلب واحد (kind = 'bill') تصدر عنه فاتورة واحدة وختم واحد.

-- ═════════════ الهوية والإعدادات ═════════════

alter table settings alter column store_name set default 'بن 249';
update settings set store_name = 'بن 249' where store_name = 'مسدار';
alter table settings add column if not exists table_count int not null default 12;
alter table settings add column if not exists pay_first boolean not null default false;
alter table settings add column if not exists approve_first boolean not null default true;
alter table private_settings alter column test_otp drop not null;

-- ═════════════ الجداول ═════════════

create sequence if not exists tab_number_seq start 1;
create table if not exists tabs (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default 'T-' || nextval('tab_number_seq'),  -- مستقل عن تسلسل الفواتير
  token uuid not null unique default gen_random_uuid(),                   -- يحمله جوال العميل ليرى حسابه
  table_no int,
  label text not null default '',
  status text not null default 'open' check (status in ('pending','open','paid','cancelled','uncollected')),
  customer_id uuid references customers (id),
  opened_by uuid,
  accepted_by uuid,
  opened_at timestamptz not null default now(),
  bill_requested_at timestamptz,
  closed_at timestamptz,
  closed_by uuid,
  close_reason text not null default '',
  order_id uuid references orders (id)
);
create unique index if not exists tabs_one_per_table_idx on tabs (table_no) where status in ('pending','open') and table_no is not null;
create index if not exists tabs_active_idx on tabs (status, opened_at);

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'orders' and column_name = 'stock_applied') then
    alter table orders add column stock_applied boolean not null default false;
    -- ما دُفع قبل هذا الترحيل خُصم مخزونه عند الدفع
    update orders set stock_applied = true where payment_status = 'paid';
  end if;
end $$;
alter table orders add column if not exists kind text not null default 'order';
alter table orders drop constraint if exists orders_kind_check;
alter table orders add constraint orders_kind_check check (kind in ('order','round','bill'));
alter table orders add column if not exists tab_id uuid references tabs (id);
create index if not exists orders_tab_idx on orders (tab_id) where tab_id is not null;
alter table orders drop constraint if exists orders_status_check;
alter table orders add constraint orders_status_check check (status in
  ('awaiting_payment','waiting_arrival','held','new','preparing','ready','done','cancelled','refunded'));

create table if not exists audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  user_id uuid,
  action text not null,
  tab_id uuid references tabs (id),
  order_id uuid references orders (id),
  amount numeric not null default 0,
  detail text not null default '',
  approved_by uuid
);
create index if not exists audit_log_at_idx on audit_log (at desc);

alter table staff add column if not exists pin_hash text;
create table if not exists approvals (
  token uuid primary key default gen_random_uuid(),
  manager_id uuid not null,
  requested_by uuid not null,
  expires_at timestamptz not null default now() + interval '3 minutes',
  used_at timestamptz
);
create table if not exists pin_attempts (
  id bigserial primary key,
  user_id uuid not null,
  at timestamptz not null default now()
);

create table if not exists login_codes (
  id bigserial primary key,
  phone text not null,
  code_hash text not null,
  created_at timestamptz not null default now(),
  attempts int not null default 0,
  used boolean not null default false
);
create index if not exists login_codes_phone_idx on login_codes (phone, id desc);

alter table tabs enable row level security;
alter table audit_log enable row level security;
alter table approvals enable row level security;
alter table pin_attempts enable row level security;
alter table login_codes enable row level security;
revoke all on tabs, audit_log, approvals, pin_attempts, login_codes from anon, authenticated;
drop policy if exists staff_read on tabs;
create policy staff_read on tabs for select to authenticated using (is_staff());
grant select on tabs to authenticated;
-- بصمة رمز المدير لا يقرؤها المتصفح
revoke select on staff from authenticated;
grant select (user_id, name, email, role, active, created_at) on staff to authenticated;
grant all on tabs, audit_log, approvals, pin_attempts, login_codes to service_role;
grant usage, select on all sequences in schema public to service_role;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table tabs; exception when duplicate_object then null; end;
  end if;
end $$;

-- ═════════════ أدوات داخلية ═════════════

create or replace function tab_name(t tabs) returns text
language sql immutable as $$
  select case when t.table_no is not null then 'طاولة ' || t.table_no else coalesce(nullif(t.label, ''), t.number) end;
$$;

create or replace function active_lines(p_lines jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_agg(l order by n), '[]'::jsonb) from jsonb_array_elements(p_lines) with ordinality x(l, n)
  where not coalesce((l->>'voided')::boolean, false);
$$;

create or replace function lines_total(p_lines jsonb) returns numeric
language sql immutable as $$
  select coalesce(sum((l->>'unitPrice')::numeric * (l->>'qty')::int), 0) from jsonb_array_elements(active_lines(p_lines)) l;
$$;

create or replace function tab_total(p_tab uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(total), 0) from orders where tab_id = p_tab and kind = 'round' and status <> 'cancelled';
$$;

create or replace function write_audit(p_action text, p_tab uuid, p_order uuid, p_amount numeric, p_detail text, p_approved uuid)
returns void language sql security definer set search_path = public as $$
  insert into audit_log (user_id, action, tab_id, order_id, amount, detail, approved_by)
  values (auth.uid(), p_action, p_tab, p_order, coalesce(p_amount, 0), coalesce(p_detail, ''), p_approved);
$$;

create or replace function check_table(p_table int) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if p_table is null then raise exception 'TABLE_REQUIRED'; end if;
  if p_table < 1 or p_table > (select table_count from settings where id = 1) then raise exception 'TABLE_UNKNOWN'; end if;
end $$;

-- المالك والمدير يوافقان بأنفسهما، والكاشير يحتاج موافقة صدرت برمز المدير على جهازه
create or replace function use_approval(p_token uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if staff_role() in ('owner', 'manager') then return auth.uid(); end if;
  update approvals set used_at = now()
    where token = p_token and requested_by = auth.uid() and used_at is null and expires_at > now()
    returning manager_id into v;
  if v is null then raise exception 'APPROVAL'; end if;
  return v;
end $$;

-- يحرّك مكونات بنود بعينها
create or replace function lines_stock(p_order uuid, p_lines jsonb, p_sign int, p_kind text, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
declare l jsonb; r record; v_item uuid; v_size int; v_qty int;
begin
  for l in select * from jsonb_array_elements(p_lines) loop
    v_item := nullif(l->>'itemId', '')::uuid; v_size := (l->>'sizeIndex')::int; v_qty := (l->>'qty')::int;
    for r in
      select rc.ingredient_id, rc.qty from recipes rc
      where rc.item_id = v_item and (rc.size_index = v_size or
        (rc.size_index is null and not exists (select 1 from recipes x where x.item_id = v_item and x.size_index = v_size)))
    loop
      update ingredients set stock = stock + p_sign * r.qty * v_qty where id = r.ingredient_id;
      insert into stock_moves (ingredient_id, kind, qty, order_id, note, created_by)
      values (r.ingredient_id, p_kind, p_sign * r.qty * v_qty, p_order, coalesce(p_note, ''), auth.uid());
    end loop;
  end loop;
end $$;

-- البنود الفعلية للطلب مع الكوب المجاني (بالحجم الأول)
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
end $$;

-- يُخصم المخزون مرة واحدة: عند بدء التحضير، أو عند الدفع إن سبقه
create or replace function consume_stock(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update orders set stock_applied = true where id = p_order and not stock_applied;
  if found then perform apply_stock(p_order, -1, 'sale'); end if;
end $$;

create or replace function orders_consume_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform consume_stock(new.id);
  return null;
end $$;
drop trigger if exists orders_consume on orders;
create trigger orders_consume after update of status on orders for each row
  when (new.status in ('preparing', 'ready', 'done') and not new.stock_applied and new.kind <> 'bill')
  execute function orders_consume_trigger();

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
    'createdAt', o.created_at
  );
$$;

create or replace function pay_order(p_order uuid, p_payment_id text) returns void
language plpgsql security definer set search_path = public as $$
declare o orders; v_status text;
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.payment_status = 'paid' then return; end if;
  v_status := o.status;
  if o.status = 'awaiting_payment' then
    v_status := case
      when o.table_no is null and (o.service_type = 'dinein' or o.pickup = 'arrive') then 'waiting_arrival'
      else 'new' end;
  end if;
  update orders set payment_status = 'paid', payment_id = coalesce(p_payment_id, payment_id),
    status = v_status, updated_at = now() where id = o.id;
  if p_payment_id is not null then perform record_payment(o.id, 'online', o.total, 'sale', p_payment_id); end if;
  perform settle_loyalty(o.id);
  perform consume_stock(o.id);
  perform issue_invoice(o.id);
end $$;

create or replace function tab_json(t tabs) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', t.id, 'number', t.number, 'token', t.token, 'table', t.table_no, 'label', t.label, 'name', tab_name(t), 'status', t.status,
    'openedAt', t.opened_at, 'openedBy', staff_name(t.opened_by), 'billRequestedAt', t.bill_requested_at,
    'customerPhone', (select phone from customers where id = t.customer_id),
    'total', tab_total(t.id),
    'rounds', coalesce((select jsonb_agg(order_json(o) order by o.created_at) from orders o where o.tab_id = t.id and o.kind = 'round'), '[]'::jsonb));
$$;

-- حساب الطاولة المفتوح، أو حساب جديد لها
create or replace function table_tab(p_table int, p_customer uuid) returns tabs
language plpgsql security definer set search_path = public as $$
declare t tabs; s settings;
begin
  perform check_table(p_table);
  perform pg_advisory_xact_lock(24900, p_table);
  select * into t from tabs where table_no = p_table and status in ('pending', 'open') for update;
  if not found then
    select * into s from settings where id = 1;
    insert into tabs (table_no, status, customer_id)
    values (p_table, case when s.approve_first or s.pay_first then 'pending' else 'open' end, p_customer) returning * into t;
  elsif t.customer_id is null and p_customer is not null then
    update tabs set customer_id = p_customer where id = t.id returning * into t;
  end if;
  return t;
end $$;

create or replace function add_round(t tabs, p_input jsonb, p_type text, p_channel text, p_status text) returns orders
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  o := create_order(null, jsonb_build_object('lines', p_input->'lines', 'payMethod', 'cashier',
    'service', jsonb_build_object('type', p_type, 'table', case when p_type = 'dinein' then t.table_no end, 'pickup', 'now')), p_channel);
  update orders set kind = 'round', tab_id = t.id, status = p_status, loyalty_settled = true where id = o.id returning * into o;
  return o;
end $$;

-- حساب لم يبق فيه بند يُغلق وحده
create or replace function close_empty_tab(p_tab uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from orders where tab_id = p_tab and kind = 'round' and status <> 'cancelled') then
    update tabs set status = 'cancelled', closed_at = now(), closed_by = auth.uid() where id = p_tab and status in ('pending', 'open');
  end if;
end $$;

-- ═════════════ العميل على الطاولة: دون تسجيل دخول ═════════════

create or replace function get_tab(p_tab uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t tabs;
begin
  select * into t from tabs where token = p_tab;
  if not found then raise exception 'NOT_FOUND'; end if;
  return jsonb_build_object('token', t.token, 'table', t.table_no, 'name', tab_name(t), 'status', t.status,
    'billRequested', t.bill_requested_at is not null, 'linked', t.customer_id is not null,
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

create or replace function request_bill(p_tab uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update tabs set bill_requested_at = coalesce(bill_requested_at, now()) where token = p_tab and status = 'open';
  if not found then raise exception 'TAB_CLOSED'; end if;
  return get_tab(p_tab);
end $$;

create or replace function link_tab(p_tab uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v uuid := session_customer(p_token);
begin
  update tabs set customer_id = v where token = p_tab and customer_id is null and status in ('pending', 'open');
  return get_tab(p_tab);
end $$;

create or replace function call_waiter(p_table int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform check_table(p_table);
  if not exists (select 1 from waiter_calls where table_no = p_table and resolved_at is null) then
    insert into waiter_calls (table_no) values (p_table);
  end if;
end $$;

create or replace function place_order(p_token uuid, p_input jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := session_customer(p_token); v_order orders;
begin
  -- الطلب من الطاولة يدخل في حسابها المفتوح عبر place_table_order
  if p_input->'service'->>'type' = 'dinein' and coalesce(p_input->>'payMethod', 'cashier') = 'cashier' then
    if nullif(p_input->'service'->>'table', '') is not null then raise exception 'USE_TAB'; end if;
    -- المكافآت لمن سيدفع لاحقاً تُستخدم عند المحاسبة
    p_input := p_input || '{"usePoints": false, "freeCup": null}'::jsonb;
  end if;
  v_order := create_order(v_id, p_input, 'online');
  if v_order.total = 0 then
    perform pay_order(v_order.id, null);
    select * into v_order from orders where id = v_order.id;
  end if;
  return order_json(v_order);
end $$;

create or replace function my_orders(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid := session_customer(p_token);
begin
  return coalesce((
    select jsonb_agg(j) from (
      select order_json(o) as j from orders o where o.customer_id = v_id and o.kind <> 'round' order by o.created_at desc limit 10
    ) t), '[]'::jsonb);
end $$;

create or replace function mark_arrived(p_token uuid, p_id uuid, p_table int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := session_customer(p_token); o orders; t tabs;
begin
  select * into o from orders where id = p_id and customer_id = v_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.status = 'waiting_arrival' then
    if o.service_type = 'dinein' then
      if p_table is null then raise exception 'TABLE_REQUIRED'; end if;
      perform check_table(p_table);
      update orders set table_no = p_table, status = 'new', updated_at = now() where id = o.id returning * into o;
      if o.payment_status = 'unpaid' then
        t := table_tab(p_table, v_id);
        update orders set kind = 'round', tab_id = t.id, customer_id = null,
          status = case when t.status = 'pending' then 'held' else 'new' end where id = o.id returning * into o;
      end if;
    else
      update orders set status = 'new', updated_at = now() where id = o.id returning * into o;
    end if;
  end if;
  return order_json(o);
end $$;

-- ═════════════ الحسابات من جهة الموظف ═════════════

create or replace function staff_tabs() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'NOT_STAFF'; end if;
  return coalesce((select jsonb_agg(tab_json(t) order by t.opened_at) from tabs t where t.status in ('pending', 'open')), '[]'::jsonb);
end $$;

-- طلب شفهي: يُرسل للتحضير ويُضاف إلى حساب الطاولة أو إلى حساب باسم العميل
create or replace function staff_tab_send(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := require_role(array['owner','manager','cashier']); t tabs; o orders;
  v_table int := nullif(p->>'table', '')::int; v_label text := left(trim(coalesce(p->>'label', '')), 40);
  v_type text := coalesce(p->>'type', 'dinein');
begin
  if nullif(p->>'tabId', '') is not null then
    select * into t from tabs where id = (p->>'tabId')::uuid for update;
    if not found or t.status not in ('pending', 'open') then raise exception 'TAB_CLOSED'; end if;
  elsif v_table is not null then
    t := table_tab(v_table, null);
  else
    if v_label = '' then raise exception 'TAB_NAME'; end if;
    insert into tabs (label, status) values (v_label, 'pending') returning * into t;
  end if;
  if t.status = 'pending' then
    if (select pay_first from settings where id = 1) and staff_role() = 'cashier' then raise exception 'PAY_FIRST'; end if;
    update orders set status = 'new', updated_at = now() where tab_id = t.id and status = 'held';
    update tabs set status = 'open', accepted_by = v_uid, opened_by = coalesce(opened_by, v_uid) where id = t.id returning * into t;
  end if;
  o := add_round(t, p, v_type, 'pos', 'new');
  update orders set created_by = v_uid where id = o.id;
  update tabs set bill_requested_at = null where id = t.id returning * into t;
  return tab_json(t);
end $$;

create or replace function staff_tab_accept(p_tab uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_role(array['owner','manager','cashier']); t tabs;
begin
  select * into t from tabs where id = p_tab for update;
  if not found or t.status not in ('pending', 'open') then raise exception 'TAB_CLOSED'; end if;
  if t.status = 'pending' then
    if (select pay_first from settings where id = 1) and staff_role() = 'cashier' then raise exception 'PAY_FIRST'; end if;
    update tabs set status = 'open', accepted_by = v_uid, opened_by = v_uid where id = t.id returning * into t;
    update orders set status = 'new', updated_at = now() where tab_id = t.id and status = 'held';
  end if;
  return tab_json(t);
end $$;

create or replace function staff_tab_reject(p_tab uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_role(array['owner','manager','cashier']); t tabs;
begin
  select * into t from tabs where id = p_tab for update;
  if not found or t.status <> 'pending' then raise exception 'TAB_CLOSED'; end if;
  perform write_audit('reject', t.id, null, tab_total(t.id), tab_name(t), null);
  update orders set status = 'cancelled', updated_at = now() where tab_id = t.id and status = 'held';
  update tabs set status = 'cancelled', closed_at = now(), closed_by = v_uid where id = t.id;
end $$;

create or replace function staff_tab_move(p_tab uuid, p_table int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_role(array['owner','manager','cashier']); t tabs; v_from text;
begin
  perform check_table(p_table);
  perform pg_advisory_xact_lock(24900, p_table);
  select * into t from tabs where id = p_tab for update;
  if not found or t.status not in ('pending', 'open') then raise exception 'TAB_CLOSED'; end if;
  if exists (select 1 from tabs where table_no = p_table and status in ('pending', 'open') and id <> t.id) then raise exception 'TABLE_BUSY'; end if;
  v_from := tab_name(t);
  update tabs set table_no = p_table where id = t.id returning * into t;
  update orders set table_no = p_table, updated_at = now() where tab_id = t.id and service_type = 'dinein';
  perform write_audit('move', t.id, null, tab_total(t.id), v_from || ' ← ' || tab_name(t), null);
  return tab_json(t);
end $$;

-- يعيد مكونات بنود ألغيت بعد خصمها. الهدر يُسجَّل حركة مستقلة ليظهر في المخزون
create or replace function void_stock(p_order uuid, p_lines jsonb, p_waste boolean, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform lines_stock(p_order, p_lines, 1, 'refund', p_reason);
  if p_waste then perform lines_stock(p_order, p_lines, -1, 'waste', p_reason); end if;
end $$;

-- إلغاء طلب أو جولة كاملة. قبل التحضير مباشر، وبعده بسبب وموافقة المدير
create or replace function staff_cancel_order(p_id uuid, p_reason text default '', p_waste boolean default true, p_approval uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare o orders; s settings; v_role text := staff_role(); v_started boolean; v_app uuid; v_reason text := trim(coalesce(p_reason, ''));
begin
  if v_role is null then raise exception 'NOT_STAFF'; end if;
  if v_role = 'barista' then raise exception 'FORBIDDEN'; end if;
  select * into o from orders where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.status in ('cancelled', 'refunded') then raise exception 'CLOSED'; end if;
  if o.payment_status = 'paid' or o.kind = 'bill' then raise exception 'PAID_REFUND'; end if;
  v_started := o.status in ('preparing', 'ready', 'done');
  if v_started then
    if v_reason = '' then raise exception 'REASON'; end if;
    v_app := use_approval(p_approval);
  end if;
  if not o.loyalty_settled and o.customer_id is not null then
    select * into s from settings where id = 1;
    update customers set points = points + o.points_used,
      stamps = case when o.free_cup is not null then s.stamps_for_free else stamps end where id = o.customer_id;
    if o.points_used > 0 or o.free_cup is not null then
      insert into loyalty_ledger (customer_id, order_id, kind, points, stamps)
      values (o.customer_id, o.id, 'refund', o.points_used, case when o.free_cup is not null then s.stamps_for_free else 0 end);
    end if;
  end if;
  if o.stock_applied then perform void_stock(o.id, active_lines(o.lines), coalesce(p_waste, true), v_reason); end if;
  update orders set status = 'cancelled', updated_at = now() where id = o.id;
  perform write_audit(case when v_started then 'void' else 'cancel' end, o.tab_id, o.id, o.total,
    o.number || case when v_reason <> '' then ' · ' || v_reason else '' end
      || case when v_started and coalesce(p_waste, true) then ' · هدر' else '' end, v_app);
  if o.tab_id is not null then perform close_empty_tab(o.tab_id); end if;
end $$;

-- إلغاء صنف من جولة، كله أو بعض كميته
create or replace function staff_void_line(p_id uuid, p_line int, p_qty int, p_reason text default '', p_waste boolean default true, p_approval uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_role(array['owner','manager','cashier']);
  o orders; l jsonb; v_qty int; v_have int; v_lines jsonb; v_void jsonb; v_started boolean; v_app uuid; v_reason text := trim(coalesce(p_reason, ''));
begin
  select * into o from orders where id = p_id for update;
  if not found or o.kind <> 'round' then raise exception 'NOT_FOUND'; end if;
  if o.payment_status = 'paid' then raise exception 'PAID_REFUND'; end if;
  if o.status = 'cancelled' then raise exception 'CLOSED'; end if;
  l := o.lines -> p_line;
  if l is null or coalesce((l->>'voided')::boolean, false) then raise exception 'NOT_FOUND'; end if;
  v_have := (l->>'qty')::int;
  v_qty := least(greatest(coalesce(p_qty, v_have), 1), v_have);
  v_started := o.status in ('preparing', 'ready', 'done');
  if v_started then
    if v_reason = '' then raise exception 'REASON'; end if;
    v_app := use_approval(p_approval);
  end if;
  v_void := l || jsonb_build_object('qty', v_qty, 'voided', true, 'voidReason', v_reason);
  v_lines := case when v_qty = v_have then jsonb_set(o.lines, array[p_line::text], v_void)
    else jsonb_set(o.lines, array[p_line::text, 'qty'], to_jsonb(v_have - v_qty)) || v_void end;
  if o.stock_applied then
    perform void_stock(o.id, jsonb_build_array(v_void), coalesce(p_waste, true), v_reason);
  end if;
  update orders set lines = v_lines, subtotal = lines_total(v_lines), total = lines_total(v_lines), updated_at = now() where id = o.id;
  if jsonb_array_length(active_lines(v_lines)) = 0 then
    update orders set status = 'cancelled' where id = o.id;
  end if;
  perform write_audit(case when v_started then 'void' else 'cancel' end, o.tab_id, o.id, (l->>'unitPrice')::numeric * v_qty,
    v_qty || '× ' || (l->>'name') || case when v_reason <> '' then ' · ' || v_reason else '' end
      || case when v_started and coalesce(p_waste, true) then ' · هدر' else '' end, v_app);
  perform close_empty_tab(o.tab_id);
end $$;

-- المحاسبة: تجمع بنود كل الجولات في فاتورة واحدة وتغلق الحساب
create or replace function staff_tab_settle(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := require_role(array['owner','manager','cashier']); t tabs; s settings; c customers; b orders; r record;
  v_lines jsonb := '[]'::jsonb; l jsonb; it items; v_free jsonb; v_unit numeric; v_base numeric; v_qty int;
  v_sub numeric; v_disc numeric := 0; v_manual numeric := 0; v_reason text := ''; v_app uuid; v_total numeric; v_used int; v_earn int;
  v_card numeric := 0; v_cash numeric; v_tendered numeric; v_change numeric := 0; v_pay jsonb; v_type text;
begin
  if current_shift_id() is null then raise exception 'NO_SHIFT'; end if;
  select * into t from tabs where id = (p->>'tabId')::uuid for update;
  if not found or t.status not in ('pending', 'open') then raise exception 'TAB_CLOSED'; end if;
  select * into s from settings where id = 1;
  -- لا يُحصَّل مبلغ تغيّر بعد أن رآه الكاشير (وصلت جولة جديدة مثلاً)
  if (p->>'expected')::numeric is distinct from tab_total(t.id) then raise exception 'TOTAL_CHANGED'; end if;

  if coalesce(p->>'customerPhone', '') <> '' then
    insert into customers (phone) values (normalize_phone(p->>'customerPhone'))
      on conflict (phone) do update set phone = excluded.phone returning id into c.id;
    select * into c from customers where id = c.id for update;
  elsif t.customer_id is not null then
    select * into c from customers where id = t.customer_id for update;
  end if;

  for r in select o.id, x.l, (x.n - 1)::int as i from orders o, jsonb_array_elements(o.lines) with ordinality x(l, n)
           where o.tab_id = t.id and o.kind = 'round' and o.status <> 'cancelled' order by o.created_at, x.n loop
    l := r.l;
    continue when coalesce((l->>'voided')::boolean, false);
    -- الكوب المجاني: وحدة واحدة من صنف مشمول طلبه العميل، بسعر الحجم الأول
    if p->'free'->>'orderId' = r.id::text and (p->'free'->>'line')::int = r.i then
      if c.id is null or c.stamps < s.stamps_for_free then raise exception 'FREE_NOT_READY'; end if;
      select * into it from items where id = (l->>'itemId')::uuid;
      if not found or not it.free_cup_eligible then raise exception 'FREE_ITEM'; end if;
      v_unit := (l->>'unitPrice')::numeric;
      v_base := coalesce((it.sizes->0->>'price')::numeric, v_unit);
      v_free := jsonb_build_object('name', l->>'name', 'temp', l->'temp', 'sizeIndex', l->'sizeIndex');
      if v_unit > v_base then
        v_lines := v_lines || (l || jsonb_build_object('itemId', null, 'name', (l->>'name') || ' (فرق الحجم والإضافات)', 'qty', 1, 'unitPrice', v_unit - v_base));
      end if;
      v_qty := (l->>'qty')::int - 1;
      continue when v_qty = 0;
      l := jsonb_set(l, '{qty}', to_jsonb(v_qty));
    end if;
    v_lines := v_lines || l;
  end loop;
  if jsonb_array_length(v_lines) = 0 and v_free is null then raise exception 'EMPTY'; end if;
  if jsonb_typeof(p->'free') = 'object' and v_free is null then raise exception 'FREE_ITEM'; end if;

  v_sub := lines_total(v_lines);
  if coalesce((p->>'usePoints')::boolean, false) and c.id is not null then
    v_disc := least(floor(c.points / s.points_per_riyal_discount), floor(v_sub));
  end if;
  if coalesce((p->'manualDiscount'->>'amount')::numeric, 0) > 0 then
    v_reason := left(trim(coalesce(p->'manualDiscount'->>'reason', '')), 120);
    if v_reason = '' then raise exception 'REASON'; end if;
    v_app := use_approval(nullif(p->'manualDiscount'->>'approval', '')::uuid);
    v_manual := least(round((p->'manualDiscount'->>'amount')::numeric, 2), v_sub - v_disc);
  end if;
  v_total := v_sub - v_disc - v_manual;
  v_used := (v_disc * s.points_per_riyal_discount)::int;
  v_earn := case when c.id is null then 0 else floor(v_total * s.points_per_riyal)::int end;
  select case when t.table_no is not null or bool_or(service_type = 'dinein') then 'dinein' else 'takeaway' end into v_type
    from orders where tab_id = t.id and kind = 'round';

  if c.id is not null then
    update customers set points = points - v_used, stamps = case when v_free is not null then 0 else stamps end where id = c.id;
  end if;
  insert into orders (number, customer_id, status, pay_method, service_type, table_no, lines, free_cup, subtotal, discount,
    manual_discount, discount_reason, total, points_used, points_earned, qualifies, channel, created_by, kind, tab_id, stock_applied)
  values ('M-' || nextval('order_number_seq'), c.id, 'done', 'cashier', v_type, t.table_no, v_lines, v_free, v_sub, v_disc,
    v_manual, v_reason, v_total, v_used, v_earn, c.id is not null and v_total >= s.stamp_min, 'table', v_uid, 'bill', t.id, true)
  returning * into b;
  if v_used > 0 then insert into loyalty_ledger (customer_id, order_id, kind, points) values (c.id, b.id, 'redeem', -v_used); end if;
  if v_free is not null then insert into loyalty_ledger (customer_id, order_id, kind, stamps) values (c.id, b.id, 'free_cup', -s.stamps_for_free); end if;
  if v_manual > 0 then perform write_audit('discount', t.id, b.id, v_manual, tab_name(t) || ' · ' || v_reason, v_app); end if;

  for v_pay in select * from jsonb_array_elements(coalesce(p->'payments', '[]'::jsonb)) loop
    if v_pay->>'method' = 'card' then v_card := v_card + coalesce((v_pay->>'amount')::numeric, 0); end if;
  end loop;
  v_card := round(least(greatest(v_card, 0), v_total), 2);
  v_cash := v_total - v_card;
  v_tendered := coalesce((p->>'tendered')::numeric, v_cash);
  if v_cash > 0 then
    if v_tendered < v_cash then raise exception 'TENDERED'; end if;
    v_change := v_tendered - v_cash;
  end if;
  perform record_payment(b.id, 'card', v_card, 'sale', null);
  perform record_payment(b.id, 'cash', v_cash, 'sale', null);
  perform pay_order(b.id, null);

  for r in select id from orders where tab_id = t.id and kind = 'round' and status <> 'cancelled' loop
    perform consume_stock(r.id);
  end loop;
  update orders set payment_status = 'paid', status = case when status = 'held' then 'new' else status end, updated_at = now()
    where tab_id = t.id and kind = 'round' and status <> 'cancelled';
  update tabs set status = 'paid', closed_at = now(), closed_by = v_uid, order_id = b.id, customer_id = c.id where id = t.id;
  if t.table_no is not null then update waiter_calls set resolved_at = now() where table_no = t.table_no and resolved_at is null; end if;
  select * into b from orders where id = b.id;
  return jsonb_build_object('order', order_json(b), 'change', v_change,
    'invoiceId', (select id from invoices where order_id = b.id and kind = 'invoice'));
end $$;

-- غادر العميل دون دفع: يُغلق الحساب بلا فاتورة ويبقى أثره في سجل العمليات
create or replace function staff_tab_writeoff(p_tab uuid, p_reason text, p_approval uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_role(array['owner','manager','cashier']); t tabs; v_app uuid;
begin
  if trim(coalesce(p_reason, '')) = '' then raise exception 'REASON'; end if;
  select * into t from tabs where id = p_tab for update;
  if not found or t.status <> 'open' then raise exception 'TAB_CLOSED'; end if;
  v_app := use_approval(p_approval);
  perform write_audit('uncollected', t.id, null, tab_total(t.id), tab_name(t) || ' · ' || trim(p_reason), v_app);
  update orders set status = 'done', updated_at = now() where tab_id = t.id and kind = 'round' and status in ('ready', 'preparing');
  update orders set status = 'cancelled', updated_at = now() where tab_id = t.id and kind = 'round' and status in ('new', 'held');
  update tabs set status = 'uncollected', closed_at = now(), closed_by = v_uid, close_reason = trim(p_reason) where id = t.id;
end $$;

-- ═════════════ الطلبات: فصل التسليم عن الدفع ═════════════

create or replace function staff_set_order_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  if staff_role() is null then raise exception 'NOT_STAFF'; end if;
  if p_status not in ('preparing', 'ready', 'done', 'cancelled', 'new') then raise exception 'STATUS'; end if;
  if p_status = 'cancelled' then perform staff_cancel_order(p_id); return; end if;
  select * into o from orders where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.kind = 'bill' or o.status in ('cancelled', 'refunded') then raise exception 'CLOSED'; end if;
  if o.status = 'held' then raise exception 'HELD'; end if;
  -- المحلي يُسلَّم قبل الدفع، والسفري يُحصَّل قبل أن يخرج
  if p_status = 'done' and o.payment_status <> 'paid' and o.kind = 'order' and o.service_type = 'takeaway' then raise exception 'UNPAID'; end if;
  update orders set status = p_status, updated_at = now() where id = o.id;
end $$;

create or replace function staff_orders() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'NOT_STAFF'; end if;
  return coalesce((
    select jsonb_agg(j) from (
      select order_json(o) as j from orders o
      where o.kind <> 'bill' and (
        o.status in ('waiting_arrival', 'held', 'new', 'preparing', 'ready')
        or o.created_at > now() - interval '18 hours'
        or (o.kind = 'order' and o.status = 'done' and o.payment_status = 'unpaid'))
      order by o.created_at desc limit 120
    ) t), '[]'::jsonb);
end $$;

create or replace function staff_find_orders(p_search text, p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_role(array['owner','manager','cashier']);
  return coalesce((
    select jsonb_agg(j) from (
      select order_json(o) as j from orders o
      left join customers c on c.id = o.customer_id
      where o.kind <> 'round' and (coalesce(p_search, '') = '' or o.number ilike '%' || p_search || '%' or c.phone like '%' || p_search || '%')
      order by o.created_at desc limit least(greatest(p_limit, 1), 200)
    ) t), '[]'::jsonb);
end $$;

create or replace function staff_mark_paid(p_id uuid, p_method text default 'cash') returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_role(array['owner','manager','cashier']); o orders;
begin
  if p_method not in ('cash', 'card') then raise exception 'PAY'; end if;
  select * into o from orders where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.kind = 'round' then raise exception 'USE_TAB'; end if;
  if o.status = 'cancelled' then raise exception 'CANCELLED'; end if;
  if o.payment_status = 'paid' then return order_json(o); end if;
  if current_shift_id() is null then raise exception 'NO_SHIFT'; end if;
  perform record_payment(o.id, p_method, o.total, 'sale', null);
  perform pay_order(o.id, null);
  select * into o from orders where id = p_id;
  return order_json(o);
end $$;

drop function if exists staff_refund(uuid, text, text);
create or replace function staff_refund(p_id uuid, p_reason text, p_method text default null, p_restock boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := require_role(array['owner','manager']); o orders; s settings; inv invoices; e loyalty_ledger;
  v_method text; v_cn uuid; v_pts int := 0; v_stamps int := 0;
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'REASON'; end if;
  select * into o from orders where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.kind = 'round' then raise exception 'USE_TAB'; end if;
  if o.payment_status <> 'paid' then raise exception 'UNPAID'; end if;
  if o.status = 'refunded' then raise exception 'CLOSED'; end if;
  select * into inv from invoices where order_id = o.id and kind = 'invoice';
  select * into s from settings where id = 1;
  v_method := coalesce(p_method, (select method from payments where order_id = o.id and kind = 'sale' order by amount desc limit 1), 'cash');
  if v_method not in ('cash', 'card', 'online') then raise exception 'PAY'; end if;
  if v_method = 'cash' and current_shift_id() is null then raise exception 'NO_SHIFT'; end if;
  perform record_payment(o.id, v_method, o.total, 'refund', null);

  if o.customer_id is not null then
    for e in select * from loyalty_ledger where order_id = o.id loop
      v_pts := v_pts - e.points; v_stamps := v_stamps - e.stamps;
    end loop;
    -- free_cup سُجّل بسالب عدد الأختام؛ عكسه يعيد البطاقة مكتملة
    update customers set points = greatest(0, points + v_pts),
      stamps = least(s.stamps_for_free, greatest(0, stamps + v_stamps)) where id = o.customer_id;
    if v_pts <> 0 or v_stamps <> 0 then
      insert into loyalty_ledger (customer_id, order_id, kind, points, stamps, note)
      values (o.customer_id, o.id, 'reverse', v_pts, v_stamps, p_reason);
    end if;
  end if;
  -- المشروب المستهلك لا يعود إلى المخزون إلا إن اختار المدير ذلك
  if p_restock then perform apply_stock(o.id, 1, 'refund'); end if;
  perform write_audit('refund', o.tab_id, o.id, o.total, p_reason, v_uid);
  update orders set status = 'refunded', updated_at = now() where id = o.id;
  if inv.id is not null then
    v_cn := issue_invoice(o.id, 'credit_note', inv.id, p_reason);
  end if;
  select * into o from orders where id = p_id;
  return jsonb_build_object('order', order_json(o), 'creditNoteId', v_cn);
end $$;

drop function if exists staff_close_shift(numeric, text);
create or replace function staff_close_shift(p_counted numeric, p_note text, p_handover boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_role(array['owner','manager','cashier']); v uuid := current_shift_id(); v_expected numeric; v_n int; v_sum numeric;
begin
  if v is null then raise exception 'NO_SHIFT'; end if;
  if p_counted is null or p_counted < 0 then raise exception 'AMOUNT'; end if;
  select count(*), coalesce(sum(x), 0) into v_n, v_sum from (
    select tab_total(id) as x from tabs where status in ('pending', 'open')
    union all
    select total from orders where kind = 'order' and payment_status = 'unpaid' and pay_method = 'cashier'
      and status in ('new', 'preparing', 'ready', 'done')) q;
  if v_n > 0 then
    if not coalesce(p_handover, false) then raise exception 'OPEN_TABS'; end if;
    perform write_audit('handover', null, null, v_sum, v_n || ' حسابات سُلّمت للوردية التالية', v_uid);
  end if;
  v_expected := (shift_json(v)->>'expectedCash')::numeric;
  update shifts set closed_at = now(), counted_cash = p_counted, expected_cash = v_expected, note = coalesce(p_note, '')
  where id = v;
  return shift_json(v);
end $$;

-- ═════════════ موافقة المدير برمزه على جهاز الكاشير ═════════════

create or replace function staff_set_pin(p_pin text) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_role(array['owner','manager']);
begin
  if p_pin !~ '^[0-9]{4,6}$' then raise exception 'PIN_FORMAT'; end if;
  update staff set pin_hash = encode(sha256(convert_to(v_uid::text || ':' || p_pin, 'UTF8')), 'hex') where user_id = v_uid;
end $$;

-- لا ترمي خطأ عند الرمز الخاطئ حتى تبقى المحاولة مسجلة، وتُقفل بعد 5 محاولات خلال 10 دقائق
create or replace function staff_check_pin(p_pin text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_role(array['owner','manager','cashier']); m staff; v uuid;
begin
  if (select count(*) from pin_attempts where user_id = v_uid and at > now() - interval '10 minutes') >= 5 then
    return jsonb_build_object('error', 'PIN_LOCKED');
  end if;
  select * into m from staff where active and role in ('owner', 'manager') and pin_hash is not null
    and pin_hash = encode(sha256(convert_to(user_id::text || ':' || coalesce(p_pin, ''), 'UTF8')), 'hex') limit 1;
  if m.user_id is null then
    insert into pin_attempts (user_id) values (v_uid);
    return jsonb_build_object('error', case when exists (select 1 from staff where active and pin_hash is not null) then 'PIN_WRONG' else 'PIN_NONE' end);
  end if;
  delete from pin_attempts where user_id = v_uid;
  insert into approvals (manager_id, requested_by) values (m.user_id, v_uid) returning token into v;
  return jsonb_build_object('token', v, 'name', staff_name(m.user_id));
end $$;

-- ═════════════ الرقابة ═════════════

create or replace function staff_audit(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_from timestamptz := p_from::timestamp at time zone 'Asia/Riyadh'; v_to timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Riyadh';
begin
  perform require_role(array['owner','manager']);
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'at', at, 'action', action, 'amount', amount, 'detail', detail,
      'by', staff_name(user_id), 'approvedBy', staff_name(approved_by), 'tab', (select tab_name(t) from tabs t where t.id = a.tab_id)) order by at desc)
    from (select * from audit_log where at >= v_from and at < v_to order by at desc limit 500) a), '[]'::jsonb);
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
    'newOrders', (select count(*) from orders where status = 'new' and kind <> 'bill'),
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

-- ═════════════ الإعدادات ═════════════

create or replace function get_menu() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'sort', sort, 'visible', visible) order by sort)
                            from categories), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'multi', multi, 'coldOnly', cold_only,
                          'defaultIndex', default_index, 'options', options) order by name) from option_groups), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'categoryId', category_id, 'name', name,
                          'description', description, 'sizes', sizes, 'hot', hot, 'cold', cold, 'groupIds', to_jsonb(group_ids),
                          'noteTitle', note_title, 'available', available, 'freeCupEligible', free_cup_eligible, 'sort', sort)
                          order by sort) from items), '[]'::jsonb),
    'settings', (select jsonb_build_object('stampMin', stamp_min, 'stampsForFree', stamps_for_free,
                   'pointsPerRiyal', points_per_riyal, 'pointsPerRiyalDiscount', points_per_riyal_discount,
                   'deliveryEnabled', delivery_enabled, 'storeName', store_name, 'legalName', legal_name,
                   'crNumber', cr_number, 'vatNumber', vat_number, 'vatEnabled', vat_enabled, 'vatRate', vat_rate,
                   'address', address, 'phone', phone, 'receiptFooter', receipt_footer, 'invoicePrefix', invoice_prefix,
                   'tableCount', table_count, 'payFirst', pay_first, 'approveFirst', approve_first)
                 from settings where id = 1)
  );
$$;

create or replace function staff_save_service(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role(array['owner','manager']);
  update settings set
    table_count = greatest(1, least(200, coalesce((p->>'tableCount')::int, table_count))),
    pay_first = coalesce((p->>'payFirst')::boolean, pay_first),
    approve_first = coalesce((p->>'approveFirst')::boolean, approve_first)
  where id = 1;
end $$;

-- ═════════════ دخول العميل برمز SMS ═════════════

create or replace function login_mode() returns text
language sql stable security definer set search_path = public as $$
  select case when test_otp is null then 'sms' else 'test' end from private_settings where id = 1;
$$;

create or replace function staff_set_login_mode(p_test boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role(array['owner']);
  update private_settings set test_otp = case when p_test then '1234' end where id = 1;
end $$;

-- للخادم فقط: يولّد الرمز، والخادم يرسله عبر مزود الرسائل
create or replace function issue_login_code(p_phone text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_phone text := normalize_phone(p_phone); v_code text;
begin
  if exists (select 1 from login_codes where phone = v_phone and created_at > now() - interval '50 seconds')
    or (select count(*) from login_codes where phone = v_phone and created_at > now() - interval '1 day') >= 6
    or (select count(*) from login_codes where created_at > now() - interval '1 hour') >= 200 then
    raise exception 'CODE_WAIT';
  end if;
  v_code := lpad((('x' || substr(encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex'), 1, 15))::bit(60)::bigint % 1000000)::text, 6, '0');
  insert into login_codes (phone, code_hash) values (v_phone, encode(sha256(convert_to(v_phone || ':' || v_code, 'UTF8')), 'hex'));
  return jsonb_build_object('phone', v_phone, 'code', v_code);
end $$;

create or replace function login_with_phone(p_phone text, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_phone text := normalize_phone(p_phone); v_id uuid; v_token uuid; v_test text; k login_codes;
begin
  select test_otp into v_test from private_settings where id = 1;
  if v_test is not null then
    if p_code is distinct from v_test then raise exception 'BAD_CODE'; end if;
  else
    select * into k from login_codes where phone = v_phone order by id desc limit 1 for update;
    -- يعيد الخطأ دون رميه حتى يبقى عدّاد المحاولات محفوظاً
    if k.id is null or k.used or k.attempts >= 5 or k.created_at < now() - interval '10 minutes' then
      return jsonb_build_object('error', 'CODE_EXPIRED');
    end if;
    if k.code_hash <> encode(sha256(convert_to(v_phone || ':' || trim(coalesce(p_code, '')), 'UTF8')), 'hex') then
      update login_codes set attempts = attempts + 1 where id = k.id;
      return jsonb_build_object('error', 'BAD_CODE');
    end if;
    update login_codes set used = true where id = k.id;
  end if;
  insert into customers (phone) values (v_phone)
    on conflict (phone) do update set phone = excluded.phone returning id into v_id;
  insert into sessions (customer_id) values (v_id) returning token into v_token;
  return jsonb_build_object('token', v_token, 'phone', v_phone);
end $$;

-- ═════════════ صلاحيات التنفيذ ═════════════

do $$
declare f text;
begin
  -- داخلية: لا تُستدعى من المتصفح
  foreach f in array array['order_json(orders)', 'tab_json(tabs)', 'tab_total(uuid)', 'write_audit(text,uuid,uuid,numeric,text,uuid)', 'check_table(int)',
    'use_approval(uuid)', 'lines_stock(uuid,jsonb,int,text,text)', 'apply_stock(uuid,int,text)', 'consume_stock(uuid)', 'orders_consume_trigger()',
    'pay_order(uuid,text)', 'table_tab(int,uuid)', 'add_round(tabs,jsonb,text,text,text)', 'close_empty_tab(uuid)',
    'void_stock(uuid,jsonb,boolean,text)', 'issue_login_code(text)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  -- الموظفون: كل دالة تتحقق من الدور بنفسها
  foreach f in array array['staff_tabs()', 'staff_tab_send(jsonb)', 'staff_tab_accept(uuid)', 'staff_tab_reject(uuid)', 'staff_tab_move(uuid,int)',
    'staff_cancel_order(uuid,text,boolean,uuid)', 'staff_void_line(uuid,int,int,text,boolean,uuid)', 'staff_tab_settle(jsonb)',
    'staff_tab_writeoff(uuid,text,uuid)', 'staff_refund(uuid,text,text,boolean)', 'staff_close_shift(numeric,text,boolean)', 'staff_set_pin(text)',
    'staff_check_pin(text)', 'staff_audit(date,date)', 'staff_alerts()', 'staff_save_service(jsonb)', 'staff_set_login_mode(boolean)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['get_tab(uuid)', 'place_table_order(int,jsonb,uuid)', 'request_bill(uuid)', 'link_tab(uuid,uuid)', 'login_mode()'] loop
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end $$;
grant execute on function issue_login_code(text) to service_role;
grant execute on function login_mode() to service_role;
