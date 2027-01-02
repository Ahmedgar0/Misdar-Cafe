-- بن 249: قائمة يناير 2027. بيانات لا بنية، ويمكن تشغيله أكثر من مرة دون تكرار.
-- السعر 5 مؤقت للأصناف الجديدة، ولا يمس سعر صنف موجود.

create or replace function pg_temp.cat(p_old text[], p_name text, p_sort int) returns uuid language plpgsql as $$
declare v uuid;
begin
  select id into v from categories where name = any (p_old || p_name) order by (name = p_name) desc, sort limit 1;
  if v is null then
    insert into categories (name, sort, visible) values (p_name, p_sort, true) returning id into v;
  else
    update categories set name = p_name, sort = p_sort, visible = true where id = v;
  end if;
  return v;
end $$;

create or replace function pg_temp.grp(p_name text, p_options text[]) returns uuid language plpgsql as $$
declare v uuid;
begin
  select id into v from option_groups where name = p_name limit 1;
  if v is null then
    insert into option_groups (name, options) values (p_name,
      (select jsonb_agg(jsonb_build_object('label', o, 'price', 0) order by n) from unnest(p_options) with ordinality x(o, n))) returning id into v;
  end if;
  return v;
end $$;

create or replace function pg_temp.item(p_cat uuid, p_sort int, p_old text[], p_name text, p_desc text, p_groups uuid[], p_hot boolean, p_cold boolean,
  p_sizes jsonb default '[{"label":"عادي","price":5}]') returns void language plpgsql as $$
declare v uuid;
begin
  select id into v from items where name = any (p_old || p_name) order by (name = p_name) desc, sort limit 1;
  if v is null then
    insert into items (category_id, name, description, sizes, hot, cold, group_ids, sort)
    values (p_cat, p_name, p_desc, p_sizes, p_hot, p_cold, p_groups, p_sort);
  else
    update items set category_id = p_cat, sort = p_sort, name = p_name, group_ids = p_groups,
      description = case when p_desc = '' then description else p_desc end where id = v;
  end if;
end $$;

-- المكرر الموقوف، بموافقة المالك
delete from items where name in ('شاي احمر', 'شاي حليب') and category_id in (select id from categories where name = 'أصناف موقوفة');

do $$
declare
  sudani uuid := pg_temp.cat(array['قهوة سودانية', 'القهوة السودانية والشاي'], 'القهوة السودانية', 0);
  tea uuid := pg_temp.cat(array[]::text[], 'الشاي', 1);
  spec uuid := pg_temp.cat(array['قهوة مختصة', 'القهوة'], 'القهوة المختصة', 2);
  cold uuid := pg_temp.cat(array[]::text[], 'مشروبات سودانية باردة', 3);
  juice uuid := pg_temp.cat(array['مشروبات وعصائر'], 'العصائر والميلك شيك', 4);
  basta uuid := pg_temp.cat(array['باسطة'], 'الباسطة', 5);
  sweet uuid := pg_temp.cat(array['حلا', 'الحلويات'], 'الحلا', 6);
  madeeda uuid := pg_temp.cat(array['مديدة'], 'المديدة', 7);
  sugar uuid := (select id from option_groups where name = 'السكر' limit 1);
  mint uuid := pg_temp.grp('النعناع', array['سادة', 'بالنعناع']);
  extra uuid := pg_temp.grp('الإضافة', array['بدون إضافة', 'زنجبيل', 'حلبة']);
  qishta uuid := pg_temp.grp('القشطة', array['سادة', 'بالقشطة']);
  shake uuid := pg_temp.grp('نكهة الميلك شيك', array['موز', 'فراولة', 'مانجو', 'أفوكادو']);
  luq uuid := pg_temp.grp('نكهة اللقيمات', array['سادة', 'بستاشيو', 'نوتيلا', 'كراميل', 'مكس']);
  serve uuid := pg_temp.grp('التقديم', array['سادة', 'مع آيس كريم']);
  bowl jsonb := '[{"label":"عادي","price":5},{"label":"كبير","price":7}]';
begin
  perform pg_temp.item(sudani, 0, '{}', 'قهوة سودانية', '', array[sugar], true, false);
  perform pg_temp.item(sudani, 1, array['صينية الجَبَنة'], 'جَبَنة في جَبَنة', 'جَبَنة سودانية بفناجينها، ومعها فشار وبخور.', array[sugar], true, false,
    '[{"label":"صغيرة","price":10},{"label":"متوسطة","price":15},{"label":"كبيرة","price":20}]');

  perform pg_temp.item(tea, 0, '{}', 'شاي مقنن', 'شاي بالحليب المدخّن، على الطريقة السودانية.', array[sugar], true, false);
  perform pg_temp.item(tea, 1, '{}', 'شاي بالحليب', 'شاي أحمر مع الحليب، سادة أو بالزنجبيل أو الحلبة.', array[sugar, extra], true, false);
  perform pg_temp.item(tea, 2, '{}', 'شاي أحمر', 'سادة أو بالنعناع.', array[mint, sugar], true, false);
  perform pg_temp.item(tea, 3, '{}', 'شاي أخضر', '', array[sugar], true, false);
  perform pg_temp.item(tea, 4, '{}', 'يانسون', '', array[sugar], true, false);
  perform pg_temp.item(tea, 5, '{}', 'كركدي ساخن', '', array[sugar], true, false);

  perform pg_temp.item(cold, 0, '{}', 'كركدي بارد', 'منقوع زهرة الكركدي، يُقدَّم بارداً.', '{}', false, true);
  perform pg_temp.item(cold, 1, '{}', 'تبلدي', 'من ثمار شجرة التبلدي، ويُعرف بالقنقليز.', '{}', false, true);
  perform pg_temp.item(cold, 2, '{}', 'عرديب', 'تمر هندي على الطريقة السودانية.', '{}', false, true);

  perform pg_temp.item(juice, 0, '{}', 'ليمون', 'سادة أو بالنعناع.', array[mint], false, true);
  perform pg_temp.item(juice, 1, '{}', 'برتقال', '', '{}', false, true);
  perform pg_temp.item(juice, 2, '{}', 'مانجو', '', '{}', false, true);
  perform pg_temp.item(juice, 3, '{}', 'أفوكادو', '', '{}', false, true);
  perform pg_temp.item(juice, 4, '{}', 'ميلك شيك', 'موز أو فراولة أو مانجو أو أفوكادو.', array[shake], false, true);

  perform pg_temp.item(basta, 0, array['باسطة مشكل'], 'باسطة مشكّلة', '', '{}', false, false,
    '[{"label":"ربع كيلو","price":9},{"label":"نصف كيلو","price":15},{"label":"كيلو","price":30}]');
  perform pg_temp.item(basta, 1, '{}', 'كنافة', '', '{}', false, false);
  perform pg_temp.item(basta, 2, '{}', 'بسبوسة', 'سادة أو بالقشطة.', array[qishta], false, false);
  perform pg_temp.item(basta, 3, '{}', 'أصابع', 'رقائق ملفوفة على شكل أصابع.', '{}', false, false);
  perform pg_temp.item(basta, 4, '{}', 'كعب الغزال', 'لفائف رقائق محشوة بالسميد.', '{}', false, false);

  perform pg_temp.item(sweet, 0, '{}', 'لقيمات', '', array[luq], false, false);
  perform pg_temp.item(sweet, 1, '{}', 'كوكيز', 'سادة أو مع آيس كريم.', array[serve], false, false);
  perform pg_temp.item(sweet, 2, '{}', 'كيك', '', '{}', false, false);
  perform pg_temp.item(sweet, 3, '{}', 'كريم كراميل', '', '{}', false, false);

  perform pg_temp.item(madeeda, 0, array['مديدة'], 'مديدة دخن', 'حلا سوداني دافئ من الدخن.', '{}', true, false, bowl);
  perform pg_temp.item(madeeda, 1, '{}', 'مديدة تمر', 'حلا سوداني دافئ من التمر.', '{}', true, false, bowl);
  perform pg_temp.item(madeeda, 2, '{}', 'مديدة مشكّلة', 'دخن وتمر في طبق واحد.', '{}', true, false, bowl);
end $$;
