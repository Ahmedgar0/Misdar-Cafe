import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Head } from '../components/ui';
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
        const s = await api.login(phone, code);
        nav(next.startsWith('/') && !next.startsWith('//') ? next : '/', { replace: true });
        setSession(s);
        return;
      }
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  };

  if (session) return <Navigate to={next.startsWith('/') && !next.startsWith('//') && next !== '/' ? next : '/more'} replace />;

  return (
    <form className="screen" onSubmit={submit}>
      <Head title="تسجيل الدخول" back="/more" />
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
      <p className="small mute">بدخولك توافق على <Link to="/privacy" style={{ color: 'var(--olive)' }}>سياسة الخصوصية</Link>.</p>
      {error ? <div className="error" role="alert">{error}</div> : null}
      <button type="submit" className="btn btn-ink btn-block" disabled={busy || !mode}>{busy ? 'لحظة' : askCode ? 'دخول' : 'أرسل رمز التحقق'}</button>
    </form>
  );
}
