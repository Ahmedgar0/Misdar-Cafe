import { Link } from 'react-router-dom';
import { Head } from '../components/ui';
import { DAYS, dayText, riyadhDay, sar, storeShown } from '../lib/format';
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
      <Head title="أوقات العمل والتواصل" back="/more" />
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
      <div className="two"><Link to="/terms" className="btn-text">الشروط والأحكام</Link><Link to="/privacy" className="btn-text">سياسة الخصوصية</Link></div>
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
      <Head title="سياسة الخصوصية" back="/more" />
      <p>توضح هذه الصفحة ما يحفظه موقع {s.storeName} عنك ولماذا.</p>
      <h2 className="section-title">ما نحفظه</h2>
      <p>إن طلبت من طاولتك دون تسجيل دخول، نحفظ الطلب ورقم الطاولة فقط. وإن سجّلت دخولك، نحفظ رقم جوالك وطلباتك وأختامك ونقاطك، واسمك ويوم ميلادك وشهره إن أضفتهما. وإن أرسلت ملاحظة، نحفظ نصها وتقييمك ورقمك إن كتبته.</p>
      <h2 className="section-title">لماذا نحفظه</h2>
      <p>لتحضير طلبك ومتابعته، واحتساب مكافآتك وهدية يوم ميلادك، وإصدار فواتيرك، والاحتفاظ بالسجلات المالية التي يطلبها النظام.</p>
      <h2 className="section-title">من يطّلع عليه</h2>
      <p>موظفو المقهى بقدر عملهم، ومزودو التقنية الذين يستضيفون الموقع وقاعدة البيانات أو يرسلون رمز الدخول. لا نبيع بياناتك ولا نستخدمها في إعلانات جهات أخرى.</p>
      <h2 className="section-title">على جهازك</h2>
      <p>يحفظ متصفحك سلتك وجلسة دخولك وحساب طاولتك ليعمل الموقع. لا نستخدم ملفات تتبع إعلانية.</p>
      <h2 className="section-title">حقوقك</h2>
      <p>يحق لك طلب نسخة من بياناتك أو تصحيحها أو حذفها، ما لم يلزمنا النظام بالاحتفاظ بها كالفواتير. {contact ? 'تواصل معنا: ' + contact + '.' : 'اطلب ذلك من الكاشير في المقهى.'}</p>
    </div>
  );
}

export function Terms() {
  const { menu } = useApp();
  if (!menu) return null;
  const s = menu.settings;
  const contact = [s.phone, s.whatsapp && s.whatsapp !== s.phone ? 'واتساب ' + s.whatsapp : '', s.email].filter(Boolean).join('، ');
  return (
    <div className="screen" style={{ gap: 14 }}>
      <Head title="الشروط والأحكام" back="/more" />
      <p>تسري هذه الشروط على كل طلب من موقع {s.storeName}{s.legalName ? '، التابع لمنشأة ' + s.legalName : ''}{s.crNumber ? ' (سجل تجاري ' + s.crNumber + ')' : ''}.</p>
      <h2 className="section-title">الطلب والأسعار</h2>
      <p>الأسعار بالريال السعودي{s.vatEnabled ? '، وتشمل ضريبة القيمة المضافة' : ''}. يلزمك السعر الظاهر في السلة عند إرسال الطلب. وإن نفد صنف بعد طلبك، نتواصل معك لتستبدله أو تلغيه.</p>
      <h2 className="section-title">الدفع</h2>
      <p>{s.payFirst ? 'يبدأ تحضير الطلب بعد الدفع.' : 'من الطاولة: تدفع مرة واحدة قبل مغادرتك. والسفري: تدفع عند الاستلام.'} الدفع عند الكاشير، ولكل عملية فاتورة.</p>
      <h2 className="section-title">الإلغاء</h2>
      <p>تلغي طلبك من صفحته ما لم يبدأ تحضيره. وبعد بدء التحضير لا يُلغى إلا بموافقة المقهى. وإن وصلك الطلب ناقصاً أو مخالفاً لما طلبته، أخبرنا فوراً لنعيد تحضيره أو نرد قيمته.</p>
      {storeShown(menu) ? <>
        <h2 className="section-title">مشتريات المتجر</h2>
        <p>تستلمها من المقهى. المنتج المعيب أو المخالف لطلبك تعيده مع فاتورته لنستبدله أو نرد قيمته.</p>
        {s.storePolicy ? <p style={{ whiteSpace: 'pre-wrap' }}>{s.storePolicy}</p> : null}
      </> : null}
      <h2 className="section-title">المكافآت</h2>
      <p>كل طلب مدفوع يبلغ {sar(s.stampMin)} يضيف ختماً، وبعد {s.stampsForFree} أختام يكون لك كوب مجاني من الأصناف المحددة. الأختام والنقاط{s.birthdayGift ? ' وهدية يوم الميلاد' : ''} لا تُستبدل نقداً ولا تُنقل إلى حساب آخر، وتُسحب إن استُرجعت قيمة الطلب.</p>
      <h2 className="section-title">الحساسية</h2>
      <p>أصنافنا تُحضَّر في مكان واحد فيه حليب ومكسرات وقمح وسمسم. إن كانت لديك حساسية، فأخبر الكاشير قبل أن تطلب.</p>
      <h2 className="section-title">التعديل والتواصل</h2>
      <p>قد نعدّل هذه الشروط، ويسري التعديل على الطلبات اللاحقة له. وتخضع لأنظمة المملكة العربية السعودية، ولا تنقص حقوقك المقررة فيها.{contact ? ' للتواصل: ' + contact + '.' : ''}</p>
    </div>
  );
}
