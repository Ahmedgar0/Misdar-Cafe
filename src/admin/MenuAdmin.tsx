import { useState } from 'react';
import { useItemImage } from '../components/ItemArt';
import { Icon } from '../components/ui';
import { shrinkImage } from '../lib/image';
import { newId } from '../lib/api';
import { onSale } from '../lib/format';
import type { Category, Item, OptionGroup, Size } from '../lib/types';
import { useApp } from '../state';
import { Page, rpc } from './shared';
import { errorText } from '../lib/pricing';

export function MenuAdmin() {
  const [tab, setTab] = useState<'items' | 'cats' | 'groups'>('items');
  return (
    <Page title="القائمة والمتجر" actions={
      <div className="seg" style={{ gridTemplateColumns: 'repeat(3, auto)' }}>
        <button type="button" className={tab === 'items' ? 'on' : ''} onClick={() => setTab('items')}>الأصناف</button>
        <button type="button" className={tab === 'cats' ? 'on' : ''} onClick={() => setTab('cats')}>الأقسام</button>
        <button type="button" className={tab === 'groups' ? 'on' : ''} onClick={() => setTab('groups')}>الخيارات</button>
      </div>
    }>
      {tab === 'items' ? <ItemsTab /> : null}
      {tab === 'cats' ? <CatsTab /> : null}
      {tab === 'groups' ? <GroupsTab /> : null}
    </Page>
  );
}

/* ───────────── الأصناف ───────────── */

type Fact = 'kcal' | 'walk' | 'caffeine' | 'salt';
const FACTS: [Fact, string][] = [['kcal', 'سعرات'], ['walk', 'دقائق المشي'], ['caffeine', 'كافيين (ملجم)'], ['salt', 'ملح (غرام)']];
const ALLERGENS = ['حليب', 'قمح (جلوتين)', 'بيض', 'مكسرات', 'فول سوداني', 'صويا', 'سمسم', 'خردل', 'كرفس', 'ترمس', 'أسماك', 'قشريات', 'رخويات', 'كبريتيت'];
interface SizeDraft extends Record<Fact, string> { label: string; price: string; stock: string; /** ما كان عليه الحجم حين فُتح الصنف */ was: string; from: number | null }
const str = (n: number | null | undefined) => (n == null ? '' : String(n));
const blankSize = (label: string): SizeDraft => ({ label, price: '', stock: '', was: '', from: null, kcal: '', walk: '', caffeine: '', salt: '' });
interface ItemDraft extends Omit<Item, 'sizes'> { sizes: SizeDraft[] }

function ItemsTab() {
  const { menu, reloadMenu } = useApp();
  const [draft, setDraft] = useState<ItemDraft | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!menu) return null;
  const catName = (id: string) => menu.categories.find((c) => c.id === id)?.name ?? '';

  const blank = (): ItemDraft => ({
    id: newId(), categoryId: menu.categories[0]?.id ?? '', name: '', description: '', hot: true, cold: false, groupIds: [],
    noteTitle: '', available: true, freeCupEligible: false, sort: menu.items.reduce((m, i) => Math.max(m, i.sort), -1) + 1,
    allergens: [], image: 0, featured: false, sizes: [blankSize('عادي')],
  });
  const edit = (it: Item) => {
    setDraft({ ...it, sizes: it.sizes.map((s, i) => ({ label: s.label, price: str(s.price), stock: str(s.stock), was: str(s.stock), from: i, kcal: str(s.kcal), walk: str(s.walk), caffeine: str(s.caffeine), salt: str(s.salt) })) });
    setIsNew(false);
    setConfirmDelete(false);
    setError('');
  };
  // منتج المتجر لا ساخن ولا بارد
  const inStore = menu.categories.find((c) => c.id === draft?.categoryId)?.kind === 'store';
  const patch = (p: Partial<ItemDraft>) => setDraft((d) => (d ? { ...d, ...p } : d));
  const setSize = (i: number, p: Partial<SizeDraft>) => patch({ sizes: draft!.sizes.map((s, j) => (j === i ? { ...s, ...p } : s)) });

  const run = async (fn: () => Promise<unknown>, close = true) => {
    try {
      await fn();
      await reloadMenu();
      if (close) setDraft(null);
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  };
  const save = () => {
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) { setError('اكتب اسم الصنف.'); return; }
    if (!draft.categoryId) { setError('أضف قسماً أولاً من تبويب الأقسام.'); return; }
    const sizes: Size[] = draft.sizes.filter((s) => s.label.trim()).map((s) => ({
      label: s.label.trim(), price: s.price === '' ? null : Number(s.price),
      ...Object.fromEntries(FACTS.filter(([k]) => s[k] !== '').map(([k]) => [k, Number(s[k])])),
    }));
    if (sizes.length === 0) { setError('أضف حجماً واحداً على الأقل.'); return; }
    const kept = draft.sizes.filter((s) => s.label.trim());
    const counted = draft.sizes.some((s) => s.was !== '' || s.stock !== '');
    void run(async () => {
      await rpc('staff_save_item', { p: { ...draft, ...(inStore ? { hot: false, cold: false, freeCupEligible: false } : {}), name, description: draft.description.trim(), noteTitle: draft.noteTitle.trim(), sizes } });
      if (counted) await rpc('staff_set_stock', { p_item: draft.id, p_rows: kept.map((s) => ({ qty: inStore ? s.stock : '', was: s.was, from: s.from })) });
    });
  };

  return (
    <div className="split">
      <div className="main">
        <div className="row">
          <h2 className="section-title">الأصناف <span className="mute small num">({menu.items.length})</span></h2>
          <button type="button" className="btn btn-ink" onClick={() => { setDraft(blank()); setIsNew(true); setError(''); }}>صنف جديد</button>
        </div>
        <div className="table-box">
          <div className="table">
            <div className="tr head"><span>الصنف</span><span>القسم</span><span>التقديم</span><span>الأحجام والأسعار</span><span>الحالة</span><span /></div>
            {menu.items.map((it) => (
              <div key={it.id} className={'tr' + (draft?.id === it.id ? ' editing' : '')}>
                <b>{it.name}</b>
                <span className="small">{catName(it.categoryId)}</span>
                <span className="small">{it.hot && it.cold ? 'ساخن وبارد' : it.hot ? 'ساخن' : it.cold ? 'بارد' : 'بلا'}</span>
                <span className="small num">{it.sizes.map((s) => s.label + ' ' + (s.price == null ? 'بلا سعر' : s.price) + (s.stock != null ? ` (باقٍ ${s.stock})` : '')).join(' · ')}</span>
                {!menu.categories.find((c) => c.id === it.categoryId)?.visible
                  ? <span className="state-off" title="أظهر القسم من «الأقسام»، أو انقل الصنف إلى قسم ظاهر">مخفي مع قسمه</span>
                  : <button type="button" className={'pill-btn' + (it.available && it.sizes.some((s) => s.price != null) ? ' on' : '')} aria-pressed={it.available}
                    onClick={() => run(() => rpc('staff_set_item_available', { p_id: it.id, p_available: !it.available }), false)}>{!it.available ? 'نفد' : it.sizes.every((s) => s.price == null) ? 'بلا سعر' : it.sizes.some(onSale) ? 'متاح' : 'نفدت الكمية'}</button>}
                <button type="button" className="pill-btn" onClick={() => edit(it)}>تعديل</button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {draft ? (
        <div className="side form-card">
          <b style={{ fontSize: 18 }}>{isNew ? 'صنف جديد' : 'تعديل الصنف'}</b>
          <div className="field"><label htmlFor="it-name">اسم الصنف</label>
            <input id="it-name" className="input" value={draft.name} onChange={(e) => patch({ name: e.target.value })} /></div>
          <div className="field"><label htmlFor="it-desc">وصف قصير (اختياري)</label>
            <input id="it-desc" className="input" value={draft.description} onChange={(e) => patch({ description: e.target.value })} /></div>
          {isNew ? <span className="small">احفظ الصنف أولاً، ثم افتحه لإضافة صورته.</span>
            : <PhotoField key={draft.id} id={draft.id} rev={menu.items.find((i) => i.id === draft.id)?.image ?? 0} onChange={reloadMenu} />}
          <div className="field"><label htmlFor="it-cat">القسم</label>
            <select id="it-cat" className="input" value={draft.categoryId} onChange={(e) => patch({ categoryId: e.target.value })}>
              {(['menu', 'store'] as const).map((k) => <optgroup key={k} label={k === 'menu' ? 'القائمة' : 'المتجر'}>{menu.categories.filter((c) => c.kind === k).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
            </select></div>
          {inStore ? null : <div className="stack"><span className="label">التقديم</span>
            <div className="wrap">
              <button type="button" className={'pill-btn' + (draft.hot ? ' on' : '')} aria-pressed={draft.hot} onClick={() => patch({ hot: !draft.hot })}>ساخن</button>
              <button type="button" className={'pill-btn' + (draft.cold ? ' on' : '')} aria-pressed={draft.cold} onClick={() => patch({ cold: !draft.cold })}>بارد</button>
            </div></div>}
          <div className="stack"><span className="label">{inStore ? 'الأوزان أو المقاسات وأسعارها (ر.س)، مثل: 250 غ، 500 غ، 1 كجم' : 'الأحجام والأسعار (ر.س). اترك السعر فارغاً لحجم لم يُسعَّر بعد'}</span>
            {draft.sizes.map((s, i) => (
              <div className="row" key={i} style={{ gap: 8 }}>
                <input className="input grow" aria-label="اسم الحجم" value={s.label} onChange={(e) => setSize(i, { label: e.target.value })} />
                <input className="input num" aria-label="السعر" style={{ width: 84 }} type="number" min={0} step="0.5" value={s.price} onChange={(e) => setSize(i, { price: e.target.value })} />
                {inStore ? <input className="input num" aria-label="الكمية المتوفرة" placeholder="الكمية" style={{ width: 84 }} type="number" min={0} step={1} value={s.stock} onChange={(e) => setSize(i, { stock: e.target.value.replace(/\D/g, '') })} /> : null}
                <button type="button" className="icon-btn bare" aria-label="حذف الحجم" onClick={() => patch({ sizes: draft.sizes.filter((_, j) => j !== i) })}><Icon name="close" size={18} /></button>
              </div>
            ))}
            <button type="button" className="pill-btn" style={{ alignSelf: 'flex-start', borderStyle: 'dashed' }} onClick={() => patch({ sizes: [...draft.sizes, blankSize('')] })}>{inStore ? 'أضف وزناً' : 'أضف حجماً'}</button>
          </div>
          {inStore ? <span className="small">الكمية هي العدد المتوفر عندك. تنقص مع كل طلب، ويتوقف البيع عند الصفر. اتركها فارغة إن كانت غير محدودة.</span> : null}
          <details>
            <summary style={{ cursor: 'pointer', fontWeight: 600, minHeight: 44, display: 'flex', alignItems: 'center' }}>السعرات والكافيين ومسببات الحساسية</summary>
            <div className="stack" style={{ gap: 12 }}>
              <span className="small">لكل كوب أو حصة، من وصفتك الفعلية. ما تتركه فارغاً لا يظهر للعميل.</span>
              {draft.sizes.map((s, i) => (
                <div key={i} className="stack" style={{ gap: 6 }}>
                  <b className="small">{s.label || 'حجم بلا اسم'}</b>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                    {FACTS.map(([k, label]) => (
                      <label key={k} className="small">{label}<input className="input num" type="number" min={0} step={k === 'salt' ? '0.1' : '1'} value={s[k]} onChange={(e) => setSize(i, { [k]: e.target.value })} /></label>
                    ))}
                  </div>
                </div>
              ))}
              <span className="label">مسببات الحساسية</span>
              <div className="wrap">
                {ALLERGENS.map((a) => {
                  const on = draft.allergens.includes(a);
                  return <button key={a} type="button" className={'pill-btn' + (on ? ' on' : '')} aria-pressed={on} onClick={() => patch({ allergens: on ? draft.allergens.filter((x) => x !== a) : [...draft.allergens, a] })}>{a}</button>;
                })}
              </div>
            </div>
          </details>
          <div className="stack"><span className="label">خيارات الصنف</span>
            <div className="wrap">
              {menu.groups.map((g) => {
                const on = draft.groupIds.includes(g.id);
                return <button key={g.id} type="button" className={'pill-btn' + (on ? ' on' : '')} aria-pressed={on}
                  onClick={() => patch({ groupIds: on ? draft.groupIds.filter((x) => x !== g.id) : [...draft.groupIds, g.id] })}>{g.name}</button>;
              })}
              {menu.groups.length === 0 ? <span className="small">لا مجموعات بعد. أضفها من تبويب الخيارات.</span> : null}
            </div></div>
          <div className="field"><label htmlFor="it-note">حقل نصي يكتبه العميل (اتركه فارغاً لإخفائه)</label>
            <input id="it-note" className="input" placeholder="مثال: صف قهوتك" value={draft.noteTitle} onChange={(e) => patch({ noteTitle: e.target.value })} /></div>
          {inStore ? null : <button type="button" className={'pill-btn' + (draft.freeCupEligible ? ' on' : '')} aria-pressed={draft.freeCupEligible} style={{ alignSelf: 'flex-start' }}
            onClick={() => patch({ freeCupEligible: !draft.freeCupEligible })}>{draft.freeCupEligible ? 'مشمول بالكوب المجاني' : 'غير مشمول بالكوب المجاني'}</button>}
          <button type="button" className={'pill-btn' + (draft.featured ? ' on' : '')} aria-pressed={draft.featured} style={{ alignSelf: 'flex-start' }}
            onClick={() => patch({ featured: !draft.featured })}>{draft.featured ? 'يظهر في «ابدأ من هنا»' : 'لا يظهر في «ابدأ من هنا»'}</button>
          {error ? <div className="error" role="alert">{error}</div> : null}
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn-olive grow" onClick={save}>حفظ الصنف</button>
            <button type="button" className="btn btn-plain" onClick={() => setDraft(null)}>إلغاء</button>
          </div>
          {!isNew ? (confirmDelete
            ? <button type="button" className="pill-btn" onClick={() => run(() => rpc('staff_delete_item', { p_id: draft.id }))}>تأكيد حذف الصنف نهائياً</button>
            : <button type="button" className="pill-btn" onClick={() => setConfirmDelete(true)}>حذف الصنف</button>) : null}
        </div>
      ) : null}
    </div>
  );
}

/** صورة الصنف: تُصغَّر في المتصفح قبل الرفع، وتُحفظ فوراً دون انتظار «حفظ الصنف» */
function PhotoField({ id, rev, onChange }: { id: string; rev: number; onChange: () => Promise<void> }) {
  const src = useItemImage(id, rev);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (work: () => Promise<{ mime: string; data: string }>) => {
    setBusy(true);
    try {
      const x = await work();
      await rpc('staff_set_item_image', { p_id: id, p_mime: x.mime, p_data: x.data });
      await onChange();
      setError('');
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  return (
    <div className="stack">
      <span className="label">صورة الصنف (تُقص مربعة من المنتصف)</span>
      <div className="row" style={{ justifyContent: 'flex-start' }}>
        {src ? <img src={src} alt="صورة الصنف الحالية" style={{ width: 88, height: 88, borderRadius: 18, objectFit: 'cover' }} /> : null}
        <label className="pill-btn file-btn">{busy ? 'جارٍ الرفع' : src ? 'تغيير الصورة' : 'إضافة صورة'}
          <input type="file" accept="image/*" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void send(() => shrinkImage(f)); }} /></label>
        {src ? <button type="button" className="pill-btn" disabled={busy} onClick={() => void send(async () => ({ mime: '', data: '' }))}>حذف الصورة</button> : null}
      </div>
      {error ? <div className="error" role="alert">{error}</div> : null}
    </div>
  );
}

/* ───────────── الأقسام ───────────── */

function CatsTab() {
  const { menu, reloadMenu } = useApp();
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  if (!menu) return null;
  const run = async (fn: () => Promise<unknown>) => {
    try { await fn(); await reloadMenu(); setError(''); } catch (e) { setError(errorText(e)); }
  };
  const cats = [...menu.categories].sort((a, b) => a.sort - b.sort);
  const move = (c: Category, dir: -1 | 1) => {
    const i = cats.findIndex((x) => x.id === c.id), other = cats[i + dir];
    if (!other) return;
    void run(async () => {
      await rpc('staff_save_category', { p: { ...c, sort: other.sort } });
      await rpc('staff_save_category', { p: { ...other, sort: c.sort } });
    });
  };
  return (
    <div className="stack" style={{ maxWidth: 820, gap: 12 }}>
      <div className="row">
        <h2 className="section-title grow">الأقسام</h2>
        <button type="button" className="btn btn-line"
          onClick={() => run(() => rpc('staff_save_category', { p: { id: newId(), name: 'قسم متجر جديد', kind: 'store', visible: true, sort: cats.reduce((m, c) => Math.max(m, c.sort), -1) + 1 } }))}>قسم للمتجر</button>
        <button type="button" className="btn btn-ink"
          onClick={() => run(() => rpc('staff_save_category', { p: { id: newId(), name: 'قسم جديد', kind: 'menu', visible: true, sort: cats.reduce((m, c) => Math.max(m, c.sort), -1) + 1 } }))}>قسم جديد</button>
      </div>
      {error ? <div className="error" role="alert">{error}</div> : null}
      {cats.map((c, i) => {
        const count = menu.items.filter((it) => it.categoryId === c.id).length;
        const name = names[c.id] ?? c.name;
        const empty = c.visible && count === 0;
        const save = () => { if (name.trim() && name.trim() !== c.name) void run(() => rpc('staff_save_category', { p: { ...c, name: name.trim() } })); };
        return (
          <div key={c.id} className="card row" style={{ flexWrap: 'wrap', padding: '12px 14px' }}>
            <input className="input" aria-label="اسم القسم" style={{ flex: '1 1 220px' }} value={name}
              onChange={(e) => setNames({ ...names, [c.id]: e.target.value })} onBlur={save}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
            <span className="small mute num" style={{ minWidth: 64 }}>{count} صنف</span>
            {empty ? <span className="state-off" style={{ order: 9, flexBasis: '100%' }}>{c.kind === 'store' ? 'فارغ: يظهر للعملاء بعبارة «قريباً» حتى تضيف منتجاته' : 'لا يظهر للعملاء الآن: القسم فارغ. أضف إليه صنفاً، أو أخفِه أو احذفه'}</span> : null}
            <select className="input" aria-label={'مكان ' + c.name} style={{ flex: '0 0 120px' }} value={c.kind} onChange={(e) => run(() => rpc('staff_save_category', { p: { ...c, kind: e.target.value } }))}><option value="menu">القائمة</option><option value="store">المتجر</option></select>
            <button type="button" className="pill-btn" disabled={i === 0} onClick={() => move(c, -1)}>أعلى</button>
            <button type="button" className="pill-btn" disabled={i === cats.length - 1} onClick={() => move(c, 1)}>أسفل</button>
            <button type="button" className={'pill-btn' + (c.visible && !(empty && c.kind === 'menu') ? ' on' : '')} aria-pressed={c.visible} onClick={() => run(() => rpc('staff_save_category', { p: { ...c, visible: !c.visible } }))}>{!c.visible ? 'مخفي' : empty ? (c.kind === 'store' ? 'قريباً' : 'فارغ') : 'ظاهر'}</button>
            <button type="button" className="pill-btn" disabled={count > 0} onClick={() => run(() => rpc('staff_delete_category', { p_id: c.id }))}>حذف</button>
          </div>
        );
      })}
      <span className="small mute">الاسم يُحفظ عند الخروج من الحقل. القسم الذي يحتوي أصنافاً لا يُحذف: انقل أصنافه أولاً أو أخفِه. ولإخفاء صفحة المتجر كلها أخفِ أقسامه.</span>
    </div>
  );
}

/* ───────────── خيارات الأصناف ───────────── */

interface GroupDraft extends Omit<OptionGroup, 'options'> { options: { label: string; price: string }[] }
const toDraft = (g: OptionGroup): GroupDraft => ({ ...g, options: g.options.map((o) => ({ label: o.label, price: o.price ? String(o.price) : '' })) });

function GroupsTab() {
  const { menu, reloadMenu } = useApp();
  const [error, setError] = useState('');
  if (!menu) return null;
  const run = async (fn: () => Promise<unknown>) => {
    try { await fn(); await reloadMenu(); setError(''); } catch (e) { setError(errorText(e)); }
  };
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row">
        <h2 className="section-title">خيارات الأصناف</h2>
        <button type="button" className="btn btn-ink"
          onClick={() => run(() => rpc('staff_save_group', { p: { id: newId(), name: 'مجموعة جديدة', multi: false, coldOnly: false, defaultIndex: 0, options: [] } }))}>مجموعة خيارات جديدة</button>
      </div>
      {error ? <div className="error" role="alert">{error}</div> : null}
      <div className="cards">
        {menu.groups.map((g) => <GroupCard key={g.id} group={g} run={run} />)}
      </div>
      <span className="small mute">اربط كل مجموعة بالأصناف من نموذج تعديل الصنف في تبويب الأصناف.</span>
    </div>
  );
}

function GroupCard({ group, run }: { group: OptionGroup; run: (fn: () => Promise<void>) => Promise<void> }) {
  const [d, setD] = useState<GroupDraft>(() => toDraft(group));
  const [dirty, setDirty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const patch = (p: Partial<GroupDraft>) => { setD({ ...d, ...p }); setDirty(true); };
  const setOpt = (i: number, p: Partial<{ label: string; price: string }>) => patch({ options: d.options.map((o, j) => (j === i ? { ...o, ...p } : o)) });
  const save = () => {
    const options = d.options.filter((o) => o.label.trim()).map((o) => ({ label: o.label.trim(), price: Number(o.price) || 0 }));
    const next: OptionGroup = { ...d, name: d.name.trim() || group.name, options, defaultIndex: Math.min(d.defaultIndex, Math.max(0, options.length - 1)) };
    void run(() => rpc('staff_save_group', { p: next })).then(() => { setD(toDraft(next)); setDirty(false); });
  };
  return (
    <div className="card stack" style={{ gap: 10, padding: 18 }}>
      <input className="input" aria-label="اسم المجموعة" style={{ fontWeight: 600, fontSize: 15 }} value={d.name} onChange={(e) => patch({ name: e.target.value })} />
      <div className="wrap">
        <button type="button" className="pill-btn on" onClick={() => patch({ multi: !d.multi })}>{d.multi ? 'اختيار متعدد' : 'اختيار واحد'}</button>
        <button type="button" className={'pill-btn' + (d.coldOnly ? ' on' : '')} aria-pressed={d.coldOnly} onClick={() => patch({ coldOnly: !d.coldOnly })}>{d.coldOnly ? 'يظهر مع البارد فقط' : 'يظهر دائماً'}</button>
      </div>
      <span className="label">الخيار، وسعره الإضافي إن وجد (ر.س){d.multi ? '' : '. اختر الخيار المحدد مسبقاً'}</span>
      {d.options.map((o, i) => (
        <div className="row" key={i} style={{ gap: 8 }}>
          {!d.multi ? (
            <input type="radio" name={'def-' + d.id} aria-label={'افتراضي: ' + (o.label || 'خيار')} checked={d.defaultIndex === i} onChange={() => patch({ defaultIndex: i })} style={{ width: 20, height: 20, accentColor: '#4A5230' }} />
          ) : null}
          <input className="input grow" aria-label="اسم الخيار" value={o.label} onChange={(e) => setOpt(i, { label: e.target.value })} />
          <input className="input num" aria-label="السعر الإضافي" style={{ width: 76 }} type="number" min={0} step="0.5" placeholder="0" value={o.price} onChange={(e) => setOpt(i, { price: e.target.value })} />
          <button type="button" className="icon-btn bare" aria-label="حذف الخيار" onClick={() => patch({ options: d.options.filter((_, j) => j !== i) })}><Icon name="close" size={18} /></button>
        </div>
      ))}
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="pill-btn" style={{ borderStyle: 'dashed' }} onClick={() => patch({ options: [...d.options, { label: '', price: '' }] })}>أضف خياراً</button>
        <span className="wrap">
          {confirmDelete
            ? <button type="button" className="pill-btn" onClick={() => run(() => rpc('staff_delete_group', { p_id: group.id }))}>تأكيد الحذف</button>
            : <button type="button" className="pill-btn" onClick={() => setConfirmDelete(true)}>حذف المجموعة</button>}
          <button type="button" className="pill-btn on" disabled={!dirty} onClick={save}>حفظ</button>
        </span>
      </div>
    </div>
  );
}

