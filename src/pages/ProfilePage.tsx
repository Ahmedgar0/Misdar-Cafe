import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Head, Icon, Loading } from '../components/ui';
import { api } from '../lib/api';
import { MONTHS } from '../lib/format';
import { errorText } from '../lib/pricing';
import { useApp } from '../state';

const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function ProfilePage() {
  const { menu, session, profile, refreshMe } = useApp();
  const [name, setName] = useState('');
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const known = profile?.name;
  useEffect(() => { if (known != null) setName(known); }, [known]);
  if (!menu) return null;
  const gift = menu.settings.birthdayGift;
  if (!session) return (
    <div className="screen"><Head title="الملف الشخصي" back="/more" />
      <div className="dashed"><span>{gift ? 'سجّل دخولك ثم أضف يوم ميلادك، ولك كوب هدية كل سنة.' : 'سجّل دخولك لتضيف اسمك.'}</span><Link to="/login?next=/profile" className="btn btn-olive">تسجيل الدخول</Link></div></div>
  );
  if (!profile) return <Loading />;
  const saved = profile.birthMonth != null;
  const half = !saved && (day === '') !== (month === '');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      await api.saveProfile(session.token, { name, birthMonth: saved || !month ? null : Number(month), birthDay: saved || !day ? null : Number(day) });
      await refreshMe();
      setError('');
      setMsg('حُفظت بياناتك.');
    } catch (err) { setError(errorText(err)); }
    setBusy(false);
  };
  return (
    <form className="screen profile" onSubmit={submit}>
      <Head title="الملف الشخصي" back="/more" />
      <div className="card stack" style={{ gap: 16 }}>
        <div className="row"><span className="mute">رقم الجوال</span><b dir="ltr" className="num">{session.phone}</b></div>
        <div className="field"><label htmlFor="pf-name">الاسم</label><input id="pf-name" className="input" maxLength={40} autoComplete="given-name" value={name} onChange={(e) => { setName(e.target.value); setMsg(''); }} /></div>
        {saved ? (
          <div className="row"><span className="mute">يوم الميلاد</span><b>{profile.birthDay} {MONTHS[profile.birthMonth! - 1]}</b></div>
        ) : (
          <fieldset className="birth">
            <legend>يوم الميلاد (اختياري، دون السنة)</legend>
            <select className="input num" aria-label="اليوم" value={day} onChange={(e) => setDay(e.target.value)}><option value="">اليوم</option>{Array.from({ length: month ? DAYS_IN[Number(month) - 1] : 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>
            <select className="input" aria-label="الشهر" value={month} onChange={(e) => { setMonth(e.target.value); if (e.target.value && Number(day) > DAYS_IN[Number(e.target.value) - 1]) setDay(''); }}><option value="">الشهر</option>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
          </fieldset>
        )}
        {saved ? <span className="small mute">لتصحيح التاريخ، اطلب ذلك من المقهى.</span> : day && month ? <span className="small mute">تأكد من التاريخ: لا يمكنك تغييره بعد الحفظ.</span> : null}
      </div>
      {gift ? (
        <div className="card-sage" style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
          <span style={{ flexShrink: 0 }}><Icon name="cup" size={28} /></span>
          <span><b>كوب هدية كل سنة</b><br /><span className="small">يُضاف إلى بطاقتك يوم ميلادك ويبقى حتى تستخدمه. الشرط: أن تسجّل التاريخ قبله بأسبوع، وأن يكون لك طلب مدفوع سابق.</span></span>
        </div>
      ) : null}
      {error ? <div className="error" role="alert">{error}</div> : null}
      {msg ? <div className="notice" role="status">{msg}</div> : null}
      <button type="submit" className="btn btn-ink btn-block" disabled={busy || half || (name.trim() === profile.name && !(day && month))}>{busy ? 'جارٍ الحفظ' : half ? 'اختر اليوم والشهر معاً' : 'حفظ'}</button>
    </form>
  );
}
