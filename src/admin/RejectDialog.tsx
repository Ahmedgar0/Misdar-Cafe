import { useState } from 'react';
import { Dialog, ErrorBox, useAction } from './shared';

/** رفض طلب لم يُقبل بعد. السبب يظهر للعميل في صفحة طلبه */
export function RejectDialog({ title, reasons, onClose, onConfirm }: { title: string; reasons: string[]; onClose: () => void; onConfirm: (reason: string) => Promise<unknown> }) {
  const [reason, setReason] = useState('');
  const act = useAction();
  return (
    <Dialog title={title} onClose={onClose}>
      <span className="label">السبب (يراه العميل)</span>
      <div className="wrap">
        {reasons.map((r) => <button key={r} type="button" className={'chip' + (reason === r ? ' on' : '')} aria-pressed={reason === r} onClick={() => setReason(reason === r ? '' : r)}>{r}</button>)}
      </div>
      <input className="input" aria-label="سبب آخر" placeholder="أو اكتب سبباً آخر" maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} />
      <ErrorBox text={act.error} />
      <button type="button" className="btn btn-ink btn-block" disabled={act.busy} onClick={() => void act.run(async () => { await onConfirm(reason.trim()); onClose(); })}>رفض الطلب</button>
    </Dialog>
  );
}
