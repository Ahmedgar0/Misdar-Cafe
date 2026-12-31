import { useRef, useState } from 'react';
import { Dialog, ErrorBox, rpc, useAction, useStaff } from './shared';
import { OrderError } from '../lib/pricing';

/** موافقة المدير: المالك والمدير يمرّان مباشرة، والكاشير يُدخل له المدير رمزه على الجهاز نفسه */
export function useApproval() {
  const { can } = useStaff();
  const [open, setOpen] = useState(false);
  const done = useRef<((t: string | null | undefined) => void) | null>(null);
  /** undefined = أُلغيت الموافقة */
  const ask = (): Promise<string | null | undefined> => {
    if (can('owner', 'manager')) return Promise.resolve(null);
    setOpen(true);
    return new Promise((res) => { done.current = res; });
  };
  const finish = (t: string | undefined) => { setOpen(false); done.current?.(t); done.current = null; };
  return { ask, dialog: open ? <PinDialog onClose={() => finish(undefined)} onOk={finish} /> : null };
}

function PinDialog({ onClose, onOk }: { onClose: () => void; onOk: (token: string) => void }) {
  const [pin, setPin] = useState('');
  const act = useAction();
  const go = () => void act.run(async () => {
    const r = await rpc<{ token?: string; error?: string }>('staff_check_pin', { p_pin: pin });
    if (!r.token) { setPin(''); throw new OrderError(r.error ?? 'APPROVAL'); }
    onOk(r.token);
  });
  return (
    <Dialog title="موافقة المدير" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <div className="field"><label htmlFor="mgr-pin">يُدخل المدير رمزه</label>
          <input id="mgr-pin" className="input num" dir="ltr" type="password" inputMode="numeric" autoComplete="off" autoFocus maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></div>
        <ErrorBox text={act.error} />
        <button type="submit" className="btn btn-ink btn-block" disabled={act.busy || pin.length < 4}>موافقة</button>
      </form>
    </Dialog>
  );
}

/** سبب الإلغاء بعد بدء التحضير، وهل المحضَّر هدر */
export function VoidDialog({ title, max, started, onClose, onConfirm }: {
  title: string; max: number; started: boolean; onClose: () => void;
  onConfirm: (v: { qty: number; reason: string; waste: boolean; approval: string | null }) => Promise<unknown>;
}) {
  const [qty, setQty] = useState(max);
  const [reason, setReason] = useState('');
  const [waste, setWaste] = useState(true);
  const act = useAction();
  const appr = useApproval();
  const go = async () => {
    const approval = started ? await appr.ask() : null;
    if (approval === undefined) return;
    const r = await act.run(async () => { await onConfirm({ qty, reason: reason.trim(), waste, approval }); return true; });
    if (r) onClose();
  };
  return (
    <>
      <Dialog title={title} onClose={onClose}>
        {max > 1 ? (
          <div className="row"><span>الكمية الملغاة</span>
            <div className="qty">
              <button type="button" aria-label="إنقاص" onClick={() => setQty(Math.max(1, qty - 1))}>−</button><span className="num">{qty}</span>
              <button type="button" aria-label="زيادة" onClick={() => setQty(Math.min(max, qty + 1))}>+</button>
            </div></div>
        ) : null}
        {started ? (
          <>
            <p className="mute">بدأ التحضير، فيلزم السبب وموافقة المدير، ويُسجَّل الإلغاء في سجل العمليات.</p>
            <div className="field"><label htmlFor="void-reason">السبب</label>
              <input id="void-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثال: طلب خاطئ" /></div>
            <label className="row" style={{ justifyContent: 'flex-start', gap: 8 }}><input type="checkbox" checked={waste} onChange={(e) => setWaste(e.target.checked)} /> استُهلكت المكونات (يُسجَّل هدراً)</label>
          </>
        ) : <p className="mute">لم يبدأ التحضير بعد، فيُلغى مباشرة.</p>}
        <ErrorBox text={act.error} />
        <button type="button" className="btn btn-ink btn-block" disabled={act.busy || (started && !reason.trim())} onClick={() => void go()}>تأكيد الإلغاء</button>
      </Dialog>
      {appr.dialog}
    </>
  );
}
