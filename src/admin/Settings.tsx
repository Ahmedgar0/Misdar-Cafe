import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BannerCard, bannerLive } from '../components/Banner';
import { useSiteImage } from '../components/CafeCard';
import { Logo } from '../components/Logo';
import { shrinkImage } from '../lib/image';
import { api } from '../lib/api';
import { DAYS } from '../lib/format';
import type { Banner, DayHours, Hours, Settings } from '../lib/types';
import { useApp } from '../state';
import { ErrorBox, Page, ok, rpc, useAction, useStaff } from './shared';

export function SettingsPage() {
  const { menu, reloadMenu } = useApp();
  const { can } = useStaff();
  const owner = can('owner');
  const [s, setS] = useState<Settings | null>(menu?.settings ?? null);
  const [msg, setMsg] = useState('');
  const act = useAction();
  useEffect(() => { if (menu && !s) setS(menu.settings); }, [menu, s]);
  if (!menu || !s) return null;

  const set = (p: Partial<Settings>) => { setS({ ...s, ...p }); setMsg(''); };
  const num = (k: keyof Settings) => (e: { target: { value: string } }) => set({ [k]: Number(e.target.value) } as Partial<Settings>);
  const hours: Hours = s.hours.days.length === 7 ? s.hours : { enabled: s.hours.enabled, days: DAYS.map(() => ({ open: '16:00', close: '01:00', closed: false })) };
  const setDay = (i: number, p: Partial<DayHours>) => set({ hours: { ...hours, days: hours.days.map((d, j) => (j === i ? { ...d, ...p } : d)) } });
  const save = () => {
    if (hours.enabled && hours.days.some((d) => !d.closed && (!d.open || !d.close))) { act.setError('أكمل وقت الفتح والإغلاق لكل يوم، أو علّمه مغلقاً.'); return; }
    if (!(s.stampsForFree >= 1) || !(s.pointsPerRiyalDiscount >= 1) || s.stampMin < 0 || s.pointsPerRiyal < 0) { act.setError('تحقق من القيم: يجب أن تكون أرقاماً موجبة.'); return; }
    void act.run(async () => {
      await rpc('staff_save_settings', { p: s });
      await rpc('staff_save_service', { p: { tableCount: s.tableCount, payFirst: s.payFirst, approveFirst: s.approveFirst, approveTakeaway: s.approveTakeaway, ordersPaused: s.ordersPaused, hours, whatsapp: s.whatsapp, mapUrl: s.mapUrl, email: s.email } });
      await rpc('staff_save_extras', { p: { birthdayGift: s.birthdayGift, storePolicy: s.storePolicy } });
      await reloadMenu();
      setMsg('حُفظت الإعدادات.');
    });
  };
  const free = menu.items.filter((i) => i.freeCupEligible).map((i) => i.name);
  const addr = (k: keyof Settings['address']) => (e: { target: { value: string } }) => set({ address: { ...s.address, [k]: e.target.value } });

  return (
    <Page title="الإعدادات" actions={<button type="button" className="btn btn-olive" disabled={act.busy} onClick={save}>حفظ الإعدادات</button>}>
      <ErrorBox text={act.error} />
      {msg ? <div className="notice" role="status">{msg}</div> : null}
      <div className="grid-2">
        <div className="panel">
          <h2>خدمة الطاولات</h2>
          <div className="field"><label htmlFor="sv-count">عدد الطاولات</label><input id="sv-count" className="input num" style={{ maxWidth: 120 }} type="number" min={1} max={200} value={s.tableCount} onChange={num('tableCount')} /></div>
          <label className="row" style={{ justifyContent: 'flex-start', gap: 8 }}><input type="checkbox" checked={s.approveFirst} onChange={(e) => set({ approveFirst: e.target.checked })} /> أول طلب من كل طاولة ينتظر قبول الكاشير</label>
          <label className="row" style={{ justifyContent: 'flex-start', gap: 8 }}><input type="checkbox" checked={s.payFirst} onChange={(e) => set({ payFirst: e.target.checked })} /> <b>الدفع أولاً (ليالي المباريات والازدحام)</b></label>
          <span className="small mute">{s.payFirst ? 'طلبات الطاولات الجديدة لا تصل للباريستا قبل التحصيل. الحسابات المفتوحة الآن تكمل كما هي.' : 'المعتاد: يطلب الزبون أولاً ويدفع مرة واحدة عند المغادرة.'}</span>
        </div>
        <PinPanel />
        <BannerPanel />
        <div className={'panel' + (s.ordersPaused ? ' warn' : '')}>
          <h2>الطلب من الموقع وأوقات العمل</h2>
          <label className="row" style={{ justifyContent: 'flex-start', gap: 8 }}><input type="checkbox" checked={s.ordersPaused} onChange={(e) => set({ ordersPaused: e.target.checked })} /> <b>إيقاف استقبال الطلبات الجديدة مؤقتاً</b></label>
          <label className="row" style={{ justifyContent: 'flex-start', gap: 8 }}><input type="checkbox" checked={s.approveTakeaway} onChange={(e) => set({ approveTakeaway: e.target.checked })} /> الطلب السفري من الموقع ينتظر قبول الكاشير</label>
          <label className="row" style={{ justifyContent: 'flex-start', gap: 8 }}><input type="checkbox" checked={hours.enabled} onChange={(e) => set({ hours: { ...hours, enabled: e.target.checked } })} /> إظهار أوقات العمل، وإيقاف الطلب خارجها</label>
          {hours.enabled ? (
            <div className="stack">
              {hours.days.map((d, i) => (
                <div key={i} className="row" style={{ gap: 8 }}>
                  <span style={{ minWidth: 62 }}>{DAYS[i]}</span>
                  <input className="input num" type="time" aria-label={'فتح ' + DAYS[i]} disabled={d.closed} value={d.open} onChange={(e) => setDay(i, { open: e.target.value })} />
                  <input className="input num" type="time" aria-label={'إغلاق ' + DAYS[i]} disabled={d.closed} value={d.close} onChange={(e) => setDay(i, { close: e.target.value })} />
                  <label className="small row" style={{ gap: 4, flexShrink: 0 }}><input type="checkbox" checked={d.closed} onChange={(e) => setDay(i, { closed: e.target.checked })} /> مغلق</label>
                </div>
              ))}
              <button type="button" className="pill-btn" style={{ alignSelf: 'flex-start' }} onClick={() => set({ hours: { ...hours, days: hours.days.map(() => ({ ...hours.days[0] })) } })}>طبّق وقت الأحد على كل الأيام</button>
              <span className="small mute">إغلاق بعد منتصف الليل: اكتبه كما هو، مثل 1:00 ص. الحسابات المفتوحة تكمل طلباتها بعد وقت الإغلاق.</span>
            </div>
          ) : null}
        </div>
        <div className="panel">
          <h2>التواصل والموقع</h2>
          <span className="small mute">تظهر في بطاقة المقهى بالرئيسية وصفحة «أوقات العمل والتواصل». الهاتف والعنوان من «بيانات المنشأة».</span>
          <CafePhoto />
          <div className="field"><label htmlFor="ct-wa">رقم واتساب</label><input id="ct-wa" className="input num" dir="ltr" type="tel" placeholder="05XXXXXXXX" value={s.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} /></div>
          <div className="field"><label htmlFor="ct-map">رابط الموقع في خرائط Google</label><input id="ct-map" className="input" dir="ltr" type="url" placeholder="https://maps.app.goo.gl/..." value={s.mapUrl} onChange={(e) => set({ mapUrl: e.target.value })} /></div>
          <div className="field"><label htmlFor="ct-mail">البريد الإلكتروني (اختياري)</label><input id="ct-mail" className="input" dir="ltr" type="email" value={s.email} onChange={(e) => set({ email: e.target.value })} /></div>
        </div>
        <div className="panel">
          <h2>هدية الميلاد وسياسة المتجر</h2>
          <label className="row" style={{ justifyContent: 'flex-start', gap: 8 }}><input type="checkbox" checked={s.birthdayGift} onChange={(e) => set({ birthdayGift: e.target.checked })} /> <b>كوب هدية في يوم ميلاد العميل</b></label>
          <span className="small mute">مرة في السنة، لمن سجّل تاريخه قبل أسبوع وله طلب مدفوع سابق. إيقافها يخفيها من الموقع.</span>
          <div className="field"><label htmlFor="sv-policy">سياسة استبدال منتجات المتجر (تظهر في «الشروط والأحكام»)</label><textarea id="sv-policy" className="input" rows={4} maxLength={1500} placeholder="مثال: الاستبدال خلال 7 أيام بالفاتورة، ولا يُستبدل كيس البن بعد فتحه." value={s.storePolicy} onChange={(e) => set({ storePolicy: e.target.value })} /></div>
        </div>
        <div className="panel">
          <h2>بيانات المنشأة</h2>
          {!owner ? <span className="small mute">يعدّلها المالك فقط.</span> : null}
          <fieldset disabled={!owner} className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 12 }}>
            <div className="field"><label htmlFor="st-name">الاسم التجاري (يظهر للعملاء)</label><input id="st-name" className="input" value={s.storeName} onChange={(e) => set({ storeName: e.target.value })} /></div>
            <div className="field"><label htmlFor="st-legal">الاسم النظامي كما في السجل</label><input id="st-legal" className="input" value={s.legalName} onChange={(e) => set({ legalName: e.target.value })} /></div>
            <div className="row" style={{ gap: 8 }}>
              <div className="field grow"><label htmlFor="st-cr">رقم السجل التجاري</label><input id="st-cr" className="input num" dir="ltr" value={s.crNumber} onChange={(e) => set({ crNumber: e.target.value })} /></div>
              <div className="field grow"><label htmlFor="st-phone">الهاتف</label><input id="st-phone" className="input num" dir="ltr" value={s.phone} onChange={(e) => set({ phone: e.target.value })} /></div>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <div className="field grow"><label htmlFor="ad-street">الشارع</label><input id="ad-street" className="input" value={s.address.street} onChange={addr('street')} /></div>
              <div className="field" style={{ maxWidth: 110 }}><label htmlFor="ad-bld">رقم المبنى</label><input id="ad-bld" className="input num" dir="ltr" value={s.address.building} onChange={addr('building')} /></div>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <div className="field grow"><label htmlFor="ad-dist">الحي</label><input id="ad-dist" className="input" value={s.address.district} onChange={addr('district')} /></div>
              <div className="field grow"><label htmlFor="ad-city">المدينة</label><input id="ad-city" className="input" value={s.address.city} onChange={addr('city')} /></div>
              <div className="field" style={{ maxWidth: 110 }}><label htmlFor="ad-postal">الرمز البريدي</label><input id="ad-postal" className="input num" dir="ltr" value={s.address.postal} onChange={addr('postal')} /></div>
            </div>
          </fieldset>
        </div>

        <div className="panel">
          <h2>ضريبة القيمة المضافة</h2>
          <fieldset disabled={!owner} className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 12 }}>
            <label className="row" style={{ justifyContent: 'flex-start', gap: 8 }}>
              <input type="checkbox" checked={s.vatEnabled} onChange={(e) => set({ vatEnabled: e.target.checked })} />
              <b>المنشأة مسجّلة في ضريبة القيمة المضافة</b>
            </label>
            <span className="small mute">
              {s.vatEnabled
                ? 'الفواتير الجديدة تصدر «فاتورة ضريبية مبسطة» بالرقم الضريبي، والأسعار في القائمة شاملة الضريبة. فعّل الربط مع الهيئة من صفحته.'
                : 'غير مسجّلة: تصدر «فاتورة» بلا ضريبة ولا رقم ضريبي. فعّل هذا الخيار يوم تسجيلك في الهيئة.'}
            </span>
            <div className="row" style={{ gap: 8 }}>
              <div className="field grow"><label htmlFor="vat-no">الرقم الضريبي (15 رقماً)</label><input id="vat-no" className="input num" dir="ltr" maxLength={15} value={s.vatNumber} onChange={(e) => set({ vatNumber: e.target.value.replace(/\D/g, '') })} /></div>
              <div className="field" style={{ maxWidth: 110 }}><label htmlFor="vat-rate">النسبة %</label><input id="vat-rate" className="input num" type="number" min={0} max={100} value={s.vatRate} onChange={num('vatRate')} /></div>
            </div>
            <div className="field"><label htmlFor="inv-prefix">بادئة رقم الفاتورة</label><input id="inv-prefix" className="input num" dir="ltr" style={{ maxWidth: 140 }} value={s.invoicePrefix} onChange={(e) => set({ invoicePrefix: e.target.value.replace(/[^A-Za-z0-9-]/g, '').slice(0, 8) })} /></div>
          </fieldset>
        </div>

        <div className="panel">
          <h2>قواعد المكافآت</h2>
          <div className="field"><label htmlFor="s-min">الحد الأدنى للطلب المؤهل للختم (ر.س)</label><input id="s-min" className="input num" type="number" min={0} step="0.5" value={s.stampMin} onChange={num('stampMin')} /></div>
          <div className="field"><label htmlFor="s-n">عدد الأختام قبل الكوب المجاني</label><input id="s-n" className="input num" type="number" min={1} value={s.stampsForFree} onChange={num('stampsForFree')} /></div>
          <div className="field"><label htmlFor="s-earn">النقاط المكتسبة لكل ريال مدفوع</label><input id="s-earn" className="input num" type="number" min={0} step="0.5" value={s.pointsPerRiyal} onChange={num('pointsPerRiyal')} /></div>
          <div className="field"><label htmlFor="s-redeem">عدد النقاط التي تخصم ريالاً واحداً</label><input id="s-redeem" className="input num" type="number" min={1} value={s.pointsPerRiyalDiscount} onChange={num('pointsPerRiyalDiscount')} /></div>
          <span className="small" style={{ color: 'var(--sage-ink)' }}>الكوب المجاني: {free.length ? free.join('، ') : 'لا صنف مشمول بعد'}. غيّر الأصناف المشمولة من صفحة القائمة.</span>
        </div>

        <div className="panel">
          <h2>الإيصال</h2>
          <div className="field"><label htmlFor="r-foot">نص أسفل الإيصال</label><textarea id="r-foot" className="input" rows={3} value={s.receiptFooter} onChange={(e) => set({ receiptFooter: e.target.value })} /></div>
          <span className="small mute">الطباعة على طابعة حرارية 80 مم. لطباعة بلا نافذة تأكيد على جهاز الكاشير شغّل Chrome بخيار ‎--kiosk-printing‎ (التفاصيل في دليل التشغيل).</span>
        </div>
      </div>
      {owner ? <LoginPanel /> : null}
      <TableCodes count={s.tableCount} />
    </Page>
  );
}

/** شرائح الرئيسية: أصناف جديدة أو عروض، تُحفظ وحدها دون بقية الإعدادات */
function BannerPanel() {
  const { menu, reloadMenu } = useApp();
  const [list, setList] = useState<Banner[]>(() => menu!.settings.banners);
  const [open, setOpen] = useState(0);
  const [saved, setSaved] = useState(false);
  const act = useAction();
  if (!menu) return null;
  const put = (l: Banner[]) => { setList(l); setSaved(false); };
  const set = (k: number, p: Partial<Banner>) => put(list.map((b, i) => (i === k ? { ...b, ...p } : b)));
  const move = (k: number, to: number) => { const l = [...list]; const [b] = l.splice(k, 1); l.splice(to, 0, b); put(l); setOpen(to); };
  const save = () => void act.run(async () => { await rpc('staff_save_banners', { p: list }); await reloadMenu(); setSaved(true); });
  return (
    <div className="panel">
      <h2>شرائح الرئيسية</h2>
      <span className="small mute">يسحبها العميل تحت طريقة الطلب. الأولى تظهر أولاً، والحد الأعلى ست.</span>
      {list.map((b, k) => (
        <div key={k} className="slide-edit">
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="slide-name" aria-expanded={open === k} onClick={() => setOpen(open === k ? -1 : k)}><b>{k + 1}. {b.title || 'شريحة جديدة'}</b>
              <span className="small mute">{!b.enabled ? 'مخفية' : !b.title ? '' : bannerLive(menu, b) ? 'ظاهرة' : 'لا تظهر الآن: انتهى تاريخها، أو صنفها مخفي أو نفد'}</span></button>
            <button type="button" className="pill-btn" disabled={k === 0} aria-label={'تقديم الشريحة ' + (k + 1)} onClick={() => move(k, k - 1)}>أعلى</button>
            <button type="button" className="pill-btn" disabled={k === list.length - 1} aria-label={'تأخير الشريحة ' + (k + 1)} onClick={() => move(k, k + 1)}>أسفل</button>
          </div>
          {open === k ? <div className="stack" style={{ gap: 12 }}>
            <label className="row" style={{ justifyContent: 'flex-start', gap: 8 }}><input type="checkbox" checked={b.enabled} onChange={(e) => set(k, { enabled: e.target.checked })} /> <b>إظهارها للعملاء</b></label>
            <div className="field"><label htmlFor={'bn-title' + k}>العنوان</label><input id={'bn-title' + k} className="input" maxLength={60} placeholder="مثال: وصل البن الجديد" value={b.title ?? ''} onChange={(e) => set(k, { title: e.target.value })} /></div>
            <div className="field"><label htmlFor={'bn-text' + k}>سطر توضيحي (اختياري)</label><input id={'bn-text' + k} className="input" maxLength={120} value={b.text ?? ''} onChange={(e) => set(k, { text: e.target.value })} /></div>
            <div className="row" style={{ gap: 8 }}>
              <div className="field grow"><label htmlFor={'bn-to' + k}>تفتح</label>
                <select id={'bn-to' + k} className="input" value={b.target ?? 'menu'} onChange={(e) => set(k, { target: e.target.value })}>
                  <option value="menu">القائمة</option><option value="store">المتجر</option><option value="rewards">المكافآت</option><option value="profile">الملف الشخصي (يوم الميلاد)</option>
                  <optgroup label="صنف محدد">{menu.items.map((i) => <option key={i.id} value={'item:' + i.id}>{i.name}</option>)}</optgroup>
                </select></div>
              <div className="field grow"><label htmlFor={'bn-until' + k}>آخر يوم (اختياري)</label><input id={'bn-until' + k} className="input num" type="date" value={b.until ?? ''} onChange={(e) => set(k, { until: e.target.value })} /></div>
            </div>
            {b.title ? <div className="shop" style={{ minHeight: 0, borderRadius: 32, width: '100%', maxWidth: 380, margin: 0, pointerEvents: 'none' }} aria-hidden="true"><BannerCard menu={menu} banner={b} tone={['latte', 'sage', 'honey', 'rose'][k % 4]} /></div> : null}
            <button type="button" className="pill-btn" style={{ alignSelf: 'flex-start' }} onClick={() => put(list.filter((_, i) => i !== k))}>حذف الشريحة</button>
          </div> : null}
        </div>
      ))}
      <ErrorBox text={act.error} />
      <div className="row" style={{ justifyContent: 'flex-start', gap: 8 }}>
        <button type="button" className="btn btn-plain" disabled={list.length >= 6} onClick={() => { put([...list, { enabled: true, title: '', text: '', target: 'menu', until: '' }]); setOpen(list.length); }}>أضف شريحة</button>
        <button type="button" className="btn btn-line" disabled={act.busy} onClick={save}>حفظ الشرائح</button>
      </div>
      {saved ? <span className="small" role="status">حُفظت الشرائح.</span> : null}
    </div>
  );
}

/** صورة المقهى في بطاقته بالرئيسية */
function CafePhoto() {
  const { menu, reloadMenu } = useApp();
  const src = useSiteImage(menu?.settings.photo ?? 0);
  const act = useAction();
  const send = (work: () => Promise<{ mime: string; data: string }>) => void act.run(async () => { const x = await work(); await rpc('staff_set_site_image', { p_mime: x.mime, p_data: x.data }); await reloadMenu(); });
  return (
    <div className="stack">
      <span className="label">صورة المقهى في الرئيسية (تُقص بالعرض من المنتصف)</span>
      {src ? <img src={src} alt="صورة المقهى الحالية" style={{ width: '100%', maxWidth: 320, aspectRatio: '8 / 5', borderRadius: 18, objectFit: 'cover' }} /> : null}
      <div className="row" style={{ justifyContent: 'flex-start', gap: 8 }}>
        <label className="pill-btn file-btn">{act.busy ? 'جارٍ الرفع' : src ? 'تغيير الصورة' : 'إضافة صورة'}
          <input type="file" accept="image/*" disabled={act.busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) send(() => shrinkImage(f, 1.6, 1200)); }} /></label>
        {src ? <button type="button" className="pill-btn" disabled={act.busy} onClick={() => send(async () => ({ mime: '', data: '' }))}>حذف الصورة</button> : null}
      </div>
      <ErrorBox text={act.error} />
    </div>
  );
}

/** رمز المدير: يوافق به على الإلغاء والخصم من جهاز الكاشير */
function PinPanel() {
  const [pin, setPin] = useState('');
  const [saved, setSaved] = useState(false);
  const act = useAction();
  return (
    <div className="panel">
      <h2>رمز الموافقة الخاص بك</h2>
      <p className="small mute">تُدخله على جهاز الكاشير لتوافق على إلغاء صنف بعد تحضيره، أو خصم، أو إغلاق حساب دون تحصيل. من 4 إلى 6 أرقام. لا تعطه لأحد، فكل موافقة تُسجَّل باسمك.</p>
      <div className="row" style={{ justifyContent: 'flex-start', gap: 8 }}>
        <input className="input num" style={{ maxWidth: 160 }} dir="ltr" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} aria-label="رمز الموافقة" placeholder="••••"
          value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, '')); setSaved(false); }} />
        <button type="button" className="btn btn-line" disabled={act.busy || pin.length < 4} onClick={() => void act.run(() => ok(rpc('staff_set_pin', { p_pin: pin }))).then((r) => { if (r) { setPin(''); setSaved(true); } })}>حفظ الرمز</button>
      </div>
      {saved ? <span className="small" role="status">حُفظ الرمز.</span> : null}
      <ErrorBox text={act.error} />
    </div>
  );
}

/** دخول العملاء: رمز الاختبار الثابت أو رسالة SMS حقيقية */
function LoginPanel() {
  const [mode, setMode] = useState<'test' | 'sms' | null>(null);
  const act = useAction();
  useEffect(() => { api.loginMode().then(setMode).catch(() => {}); }, []);
  const change = (test: boolean) => void act.run(async () => {
    if (!test) {
      const r = await api.staff.fn<{ configured: boolean }>('send-code', { check: true });
      if (!r.configured) { act.setError(''); throw new Error('SMS_SETUP'); }
    }
    await rpc('staff_set_login_mode', { p_test: test });
    setMode(test ? 'test' : 'sms');
  });
  return (
    <div className={'panel' + (mode === 'test' ? ' warn' : '')}>
      <h2>دخول العملاء</h2>
      <p className="small">{mode === 'test'
        ? 'وضع الاختبار: الرمز 1234 يفتح حساب أي رقم. حوّله إلى SMS قبل الافتتاح، بعد إضافة TAQNYAT_TOKEN و TAQNYAT_SENDER في Cloudflare.'
        : 'يصل العميل رمز برسالة SMS عند كل تسجيل دخول.'}</p>
      <ErrorBox text={act.error} />
      <button type="button" className="btn btn-line" style={{ alignSelf: 'flex-start' }} disabled={act.busy || !mode} onClick={() => change(mode === 'sms')}>{mode === 'test' ? 'التحويل إلى رسائل SMS' : 'العودة لوضع الاختبار'}</button>
    </div>
  );
}

function TableCodes({ count: tables }: { count: number }) {
  const [qrs, setQrs] = useState<{ n: number; src: string }[]>([]);
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    let alive = true;
    const count = Math.max(0, Math.min(200, tables || 0));
    Promise.all(Array.from({ length: count }, (_, i) =>
      QRCode.toDataURL(window.location.origin + '/t/' + (i + 1), { margin: 1, width: 320, color: { dark: '#11120F', light: '#FFFFFF' } })
        .then((src) => ({ n: i + 1, src })))).then((list) => { if (alive) setQrs(list); }).catch(() => {});
    return () => { alive = false; };
  }, [tables]);
  useEffect(() => {
    if (!printing) return;
    const style = document.createElement('style');
    style.textContent = '@page { size: A4; margin: 12mm; }';
    document.head.appendChild(style);
    document.body.classList.add('printing');
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    const t = window.setTimeout(() => window.print(), 50);
    return () => { window.clearTimeout(t); window.removeEventListener('afterprint', done); document.body.classList.remove('printing'); style.remove(); };
  }, [printing]);
  const grid = (
    <div className="qr-grid">
      {qrs.map((q) => (
        <div className="qr" key={q.n}>
          <img src={q.src} alt={'رمز QR لطاولة ' + q.n} />
          <b>طاولة {q.n}</b>
          <span style={{ color: 'var(--olive)' }}><Logo height={44} /></span>
        </div>
      ))}
    </div>
  );
  const root = document.getElementById('print-root');
  return (
    <div className="panel">
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <h2>رموز الطاولات</h2>
        <span className="row">
          <button type="button" className="btn btn-ink" onClick={() => setPrinting(true)}>طباعة</button>
        </span>
      </div>
      <p className="small mute">مسح الرمز يحدد رقم الطاولة ويجعل الطلب محلياً تلقائياً. اطبعها بعد ربط النطاق النهائي، لأن الرابط جزء من الرمز: <span dir="ltr" className="ltr">{window.location.origin}/t/1</span></p>
      {grid}
      {printing && root ? createPortal(grid, root) : null}
    </div>
  );
}
