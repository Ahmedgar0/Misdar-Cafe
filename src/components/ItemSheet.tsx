import { useMemo, useState } from 'react';
import { nutritionText, sar, onSale } from '../lib/format';
import { groupApplies } from '../lib/pricing';
import type { Item, Temp } from '../lib/types';
import { useApp } from '../state';
import { ItemArt } from './ItemArt';
import { Icon, Sheet } from './ui';

/** أوصاف جاهزة لحقل «صف قهوتك»، يضغطها العميل بدل الكتابة */
const QUICK_NOTES = ['زنجبيل زيادة', 'بدون زنجبيل', 'تحميص غامق', 'سكر على جنب'];

/** «سكر خفيف» داخل مجموعة «السكر» يكفي فيها «خفيف» */
const short = (label: string, group: string) => label.replace(new RegExp('(^|\\s)' + group.replace(/^ال/, '') + '(?=\\s|$)'), '').trim() || label;

export function ItemSheet({ item, initialTemp, initialSize, onClose }: { item: Item; initialTemp: Temp | null; initialSize?: number; onClose: () => void }) {
  const { menu, addLines } = useApp();
  const isStore = menu?.categories.find((c) => c.id === item.categoryId)?.kind === 'store';
  const both = item.hot && item.cold;
  const firstPriced = Math.max(0, item.sizes.findIndex(onSale));
  const [sizeIndex, setSizeIndex] = useState(initialSize ?? firstPriced);
  const [temp, setTemp] = useState<Temp | null>(both ? initialTemp : null);
  const [sel, setSel] = useState<Record<string, number[]>>({});
  const [note, setNote] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [writing, setWriting] = useState(false);
  const quickNotes = /قهوت/.test(item.noteTitle) ? QUICK_NOTES : [];
  const [qty, setQty] = useState(1);

  const groups = useMemo(
    () => (menu?.groups ?? []).filter((g) => groupApplies(item, g, temp) && g.options.length > 0),
    [menu, item, temp],
  );
  // المجموعات ذات الاختيار الواحد تبدأ بخيارها الافتراضي
  const picked = (gid: string, multi: boolean, def: number): number[] => sel[gid] ?? (multi ? [] : [def]);

  const size = item.sizes[sizeIndex];
  const needTemp = both && !temp;
  const unit = (size?.price ?? 0) + groups.reduce(
    (a, g) => a + picked(g.id, g.multi, g.defaultIndex).reduce((b, i) => b + (g.options[i]?.price || 0), 0), 0);
  const disabled = needTemp || !onSale(size);
  const max = Math.min(50, size?.stock ?? 50);
  const count = Math.min(qty, Math.max(1, max));

  const toggle = (gid: string, multi: boolean, def: number, i: number) => {
    const cur = picked(gid, multi, def);
    setSel({ ...sel, [gid]: multi ? (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]) : [i] });
  };

  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = window.location.origin + (isStore ? '/store' : '/menu') + '?item=' + item.id;
    try {
      if (navigator.share) { await navigator.share({ title: item.name + ' | بن 249', url }); return; }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch { /* أغلق العميل نافذة المشاركة */ }
  };
  const add = () => {
    if (disabled) return;
    addLines([{
      itemId: item.id, sizeIndex, temp: both ? temp : null, note: item.noteTitle ? [...tags, note.trim()].filter(Boolean).join('، ') : '', qty: count,
      choices: groups
        .map((g) => ({ groupId: g.id, optionIndexes: picked(g.id, g.multi, g.defaultIndex) }))
        .filter((c) => c.optionIndexes.length > 0),
    }]);
    onClose();
  };

  return (
    <Sheet label={'تخصيص ' + item.name} onClose={onClose} tall>
      <div className="sheet-hero">
        <ItemArt item={item} eager />
        <button type="button" className="icon-btn" aria-label="إغلاق" onClick={onClose}><Icon name="close" size={18} /></button>
        <button type="button" className={'icon-btn share' + (copied ? ' done' : '')} aria-label={'مشاركة ' + item.name} onClick={() => void share()}>{copied ? <span role="status">نُسخ الرابط</span> : <Icon name="share" size={20} />}</button>
      </div>
      <div>
        <h2 style={{ fontSize: 24, fontWeight: 800 }}>{item.name}</h2>
        {item.description ? <p className="mute">{item.description}</p> : null}
      </div>

      {both ? (
        <div className="stack">
          <span className="label">كيف تفضّله؟</span>
          <div className="temp-pick">
            <button type="button" className={temp === 'hot' ? 'on' : ''} aria-pressed={temp === 'hot'} onClick={() => setTemp('hot')}>
              <Icon name="hot" size={26} /> ساخن
            </button>
            <button type="button" className={temp === 'cold' ? 'on' : ''} aria-pressed={temp === 'cold'} onClick={() => setTemp('cold')}>
              <Icon name="cold" size={26} /> بارد
            </button>
          </div>
        </div>
      ) : null}

      {item.sizes.filter((s) => s.price != null).length > 1 ? (
        <div className="stack">
          <span className="label">{item.sizes.some((s) => /(\d\s*غ|غرام|جرام|جم|كيلو|كجم)/.test(s.label)) ? 'الوزن' : isStore ? 'المقاس' : 'الحجم'}</span>
          <div className="sizes">
            {item.sizes.map((s, i) => (s.price == null ? null :
              <button key={i} type="button" disabled={!onSale(s)} className={sizeIndex === i ? 'on' : ''}
                aria-pressed={sizeIndex === i} onClick={() => setSizeIndex(i)}>
                <b>{s.label}</b><span className="num">{onSale(s) ? sar(s.price) : 'نفد'}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {nutritionText(size) || item.allergens.length ? (
        <div className="small" style={{ color: 'var(--sage-ink)' }}>
          {nutritionText(size) ? <div>{nutritionText(size)}</div> : null}
          {item.allergens.length ? <div><b>مسببات حساسية:</b> {item.allergens.join('، ')}</div> : null}
        </div>
      ) : null}

      {groups.map((g) => {
        // أسماء قصيرة بلا سعر تُعرض شريطاً واحداً، وغيرها قائمة
        const strip = !g.multi && g.options.length <= 4 && g.options.every((o) => !o.price && short(o.label, g.name).length <= 8);
        const chosen = picked(g.id, g.multi, g.defaultIndex);
        return (
          <div className="stack" key={g.id}>
            <span className="label">{g.name}{g.multi ? ' (اختر ما تشاء)' : ''}</span>
            {strip ? (
              <div className="switch" style={{ gridTemplateColumns: `repeat(${g.options.length}, minmax(0, 1fr))` }}>
                {g.options.map((o, i) => <button key={i} type="button" aria-label={o.label} aria-pressed={chosen.includes(i)} onClick={() => toggle(g.id, g.multi, g.defaultIndex, i)}>{short(o.label, g.name)}</button>)}
              </div>
            ) : (
              <div className="opts">
                {g.options.map((o, i) => (
                  <button key={i} type="button" aria-pressed={chosen.includes(i)} onClick={() => toggle(g.id, g.multi, g.defaultIndex, i)}>
                    <span>{o.label}{o.price ? <span className="mute num"> +{sar(o.price)}</span> : null}</span><span className={'mark' + (g.multi ? ' box' : '')} />
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {item.noteTitle ? (
        <div className="stack">
          <span className="label">{item.noteTitle} (اختياري)</span>
          {quickNotes.length ? (
            <div className="wrap">
              {quickNotes.map((q) => {
                const on = tags.includes(q);
                return <button key={q} type="button" className={'chip' + (on ? ' on' : '')} aria-pressed={on}
                  onClick={() => setTags(on ? tags.filter((x) => x !== q) : [...tags.filter((x) => !(x.includes('زنجبيل') && q.includes('زنجبيل'))), q])}>{q}</button>;
              })}
              {!writing ? <button type="button" className="chip" onClick={() => setWriting(true)}>اكتب ملاحظة</button> : null}
            </div>
          ) : null}
          {writing || !quickNotes.length ? (
            <textarea id="item-note" className="input" aria-label={item.noteTitle} maxLength={100} value={note} autoFocus={writing} onChange={(e) => setNote(e.target.value)}
              placeholder="اكتب كيف تحبها" />
          ) : null}
        </div>
      ) : null}

      {size?.stock != null && size.stock > 0 && size.stock <= 5 ? <span className="few">{size.stock === 1 ? 'بقيت قطعة واحدة' : 'الكمية الباقية: ' + size.stock}</span> : null}

      <div className="row sheet-foot">
        <div className="qty">
          <button type="button" aria-label="إنقاص الكمية" onClick={() => setQty(Math.max(1, count - 1))}>−</button>
          <span className="num">{count}</span>
          <button type="button" aria-label="زيادة الكمية" disabled={count >= max} onClick={() => setQty(Math.min(max, count + 1))}>+</button>
        </div>
        <button type="button" className="btn btn-olive grow sheet-add" disabled={disabled} onClick={add}>
          {needTemp ? 'اختر ساخن أو بارد' : <><span>أضف إلى السلة</span><span className="num">{sar(unit * count)}</span></>}
        </button>
      </div>
    </Sheet>
  );
}
