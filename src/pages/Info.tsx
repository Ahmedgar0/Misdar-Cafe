import { Link } from 'react-router-dom';
import { DAYS, dayText, riyadhDay } from '../lib/format';
import { useApp } from '../state';

/** 05XXXXXXXX إلى صيغة wa.me الدولية */
const intl = (p: string) => p.replace(/\D/g, '').replace(/^00/, '').replace(/^0/, '966');

export function Info() {
  const { menu } = useApp();
  if (!menu) return null;
  const s = menu.settings;
  const a = s.address;
  const place = [a.street, a.building, a.district, a.city].filter(Boolean).join('، ');
  const today = riyadhDay();
  return (
    <div className="screen">
      <h1 className="title">أوقات العمل والتواصل</h1>
      {s.hours.enabled ? (
        <div className="card">
          <div className="row" style={{ paddingBottom: 8 }}><h2 className="section-title">أوقات العمل</h2><span className="tag">{s.openNow ? 'مفتوح الآن' : s.ordersPaused ? 'الطلب متوقف مؤقتاً' : 'مغلق الآن'}</span></div>
          {DAYS.map((d, i) => (
            <div key={d} className="row" style={{ padding: '6px 0', fontWeight: i === today ? 700 : 400 }}><span>{d}</span><span className="num">{dayText(s.hours.days[i])}</span></div>
          ))}
        </div>
      ) : null}
      <div className="card stack" style={{ gap: 12 }}>
        <h2 className="section-title">الموقع والتواصل</h2>
        <span>{place}</span>
        {s.mapUrl ? <a className="btn btn-olive" href={s.mapUrl} target="_blank" rel="noreferrer">افتح الموقع على الخريطة</a> : null}
        {s.whatsapp ? <a className="btn btn-line" href={'https://wa.me/' + intl(s.whatsapp)} target="_blank" rel="noreferrer">واتساب</a> : null}
        {s.phone ? <a className="btn btn-line" href={'tel:+' + intl(s.phone)}>اتصال <span dir="ltr">{s.phone}</span></a> : null}
        {s.email ? <a className="btn btn-line" href={'mailto:' + s.email}><span dir="ltr">{s.email}</span></a> : null}
      </div>
      {s.legalName || s.crNumber || s.vatEnabled ? (
        <div className="card stack">
          <h2 className="section-title">بيانات المنشأة</h2>
          {s.legalName ? <div className="row"><span className="mute">الاسم في السجل</span><span>{s.legalName}</span></div> : null}
          {s.crNumber ? <div className="row"><span className="mute">السجل التجاري</span><span dir="ltr">{s.crNumber}</span></div> : null}
          {s.vatEnabled ? <div className="row"><span className="mute">الرقم الضريبي</span><span dir="ltr">{s.vatNumber}</span></div> : null}
        </div>
      ) : null}
      <Link to="/privacy" className="btn-text">سياسة الخصوصية</Link>
    </div>
  );
}

export function Privacy() {
  const { menu } = useApp();
  if (!menu) return null;
  const s = menu.settings;
  const contact = [s.phone, s.whatsapp && s.whatsapp !== s.phone ? 'واتساب ' + s.whatsapp : '', s.email].filter(Boolean).join('، ');
  return (
    <div className="screen" style={{ gap: 14 }}>
      <h1 className="title">سياسة الخصوصية</h1>
      <p>توضح هذه الصفحة ما يحفظه موقع {s.storeName} عنك ولماذا.</p>
      <h2 className="section-title">ما نحفظه</h2>
      <p>إن طلبت من طاولتك دون تسجيل دخول، نحفظ الطلب ورقم الطاولة فقط. وإن سجّلت دخولك، نحفظ رقم جوالك وطلباتك وأختامك ونقاطك. وإن أرسلت ملاحظة، نحفظ نصها وتقييمك ورقمك إن كتبته.</p>
      <h2 className="section-title">لماذا نحفظه</h2>
      <p>لتحضير طلبك ومتابعته، واحتساب مكافآتك، وإصدار فواتيرك، والاحتفاظ بالسجلات المالية التي يطلبها النظام.</p>
      <h2 className="section-title">من يطّلع عليه</h2>
      <p>موظفو المقهى بقدر عملهم، ومزودو التقنية الذين يستضيفون الموقع وقاعدة البيانات أو يرسلون رمز الدخول. لا نبيع بياناتك ولا نستخدمها في إعلانات جهات أخرى.</p>
      <h2 className="section-title">على جهازك</h2>
      <p>يحفظ متصفحك سلتك وجلسة دخولك وحساب طاولتك ليعمل الموقع. لا نستخدم ملفات تتبع إعلانية.</p>
      <h2 className="section-title">حقوقك</h2>
      <p>يحق لك طلب نسخة من بياناتك أو تصحيحها أو حذفها، ما لم يلزمنا النظام بالاحتفاظ بها كالفواتير. {contact ? 'تواصل معنا: ' + contact + '.' : 'اطلب ذلك من الكاشير في المقهى.'}</p>
    </div>
  );
}
