import { useState } from 'react';
import { api } from '../lib/api';
import { errorText } from '../lib/pricing';

/** للطاولة حساب مفتوح لم يبدأه هذا الجوال: ينضم إلى مجموعته، أو يُنادى الكاشير ليغلقه */
export function JoinPanel({ table, onJoin, onBrowse }: { table: number; onJoin: () => void; onBrowse: () => void }) {
  const [step, setStep] = useState<'ask' | 'called'>('ask');
  const [error, setError] = useState('');
  const notUs = async () => {
    try { await api.callWaiter(table); setStep('called'); setError(''); } catch (e) { setError(errorText(e)); }
  };
  if (step === 'called') return (
    <div className="card stack" role="status">
      <h2 style={{ fontSize: 20, fontWeight: 700 }}>نادينا النادل</h2>
      <p>يغلق الحساب السابق، ثم ترسل طلبك. تصفّح القائمة واختر الآن.</p>
      <button type="button" className="btn btn-ink btn-block" onClick={onBrowse}>تصفّح القائمة</button>
    </div>
  );
  return (
    <div className="card stack" style={{ gap: 12 }}>
      <h2 style={{ fontSize: 20, fontWeight: 700 }}>لطاولة {table} حساب مفتوح</h2>
      <p>هل أنت مع من بدأ الطلب على هذه الطاولة؟</p>
      {error ? <div className="error" role="alert">{error}</div> : null}
      <button type="button" className="btn btn-ink btn-block" onClick={onJoin}>نعم، أضف طلبي إلى حسابهم</button>
      <button type="button" className="btn btn-line btn-block" onClick={() => void notUs()}>لا، وصلنا للتو</button>
    </div>
  );
}
