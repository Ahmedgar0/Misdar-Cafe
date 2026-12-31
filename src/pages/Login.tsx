import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { errorText } from '../lib/pricing';
import { useApp } from '../state';

export function Login() {
  const { session, setSession } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') || '/';
  const [mode, setMode] = useState<'test' | 'sms' | null>(null);
  const [sent, setSent] = useState(false);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { api.loginMode().then(setMode).catch((e) => setError(errorText(e))); }, []);

  const askCode = mode === 'test' || sent;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (!askCode) {
        await api.sendCode(phone);
        setSent(true);
      } else {
        setSession(await api.login(phone, code));
        nav(next.startsWith('/') && !next.startsWith('//') ? next : '/', { replace: true });
        return;
      }
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  };

  if (session) {
    return (
      <div className="screen">
        <h1 className="title">حسابي</h1>
        <div className="card row">
          <span>رقم الجوال<br /><b dir="ltr" className="ltr num">{session.phone}</b></span>
          <button type="button" className="btn btn-plain" onClick={() => setSession(null)}>تسجيل الخروج</button>
        </div>
      </div>
    );
  }

  return (
    <form className="screen" onSubmit={submit}>
      <h1 className="title">تسجيل الدخول</h1>
      <p className="mute">رقم جوالك هو حسابك. به تُحفظ أختامك ونقاطك وطلباتك.</p>
      <div className="field">
        <label htmlFor="phone">رقم الجوال</label>
        <input id="phone" dir="ltr" className="input ltr num" type="tel" inputMode="tel" autoComplete="tel" placeholder="05XXXXXXXX" required
          value={phone} readOnly={sent} onChange={(e) => setPhone(e.target.value)} />
      </div>
      {askCode ? (
        <div className="field">
          <label htmlFor="code">رمز التحقق</label>
          <input id="code" dir="ltr" className="input ltr num" type="text" inputMode="numeric" autoComplete="one-time-code" required autoFocus={sent}
            value={code} onChange={(e) => setCode(e.target.value)} />
          {mode === 'test' ? <span className="small mute">مرحلة الاختبار: الرمز 1234.</span>
            : <button type="button" className="btn-text" style={{ alignSelf: 'flex-start' }} onClick={() => { setSent(false); setCode(''); setError(''); }}>تغيير الرقم أو إعادة الإرسال</button>}
        </div>
      ) : null}
      {error ? <div className="error" role="alert">{error}</div> : null}
      <button type="submit" className="btn btn-ink btn-block" disabled={busy || !mode}>{busy ? 'لحظة' : askCode ? 'دخول' : 'أرسل رمز التحقق'}</button>
    </form>
  );
}
