import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { printCheck, printInvoice } from '../components/Receipt';
import { describeOrderLine, sar } from '../lib/format';
import { computeTotals, freeCupReady, normalizePhone } from '../lib/pricing';
import type { Order, OrderLine, OrderStatus, Tab } from '../lib/types';
import { useApp } from '../state';
import { RejectDialog } from './RejectDialog';
import { VoidDialog, useApproval } from './approval';
import { CashDialog, DiscountDialog, DoneDialog, SplitDialog, loadInvoiceForPrint, type PosCustomer, type Sale } from './Pos';
import { Dialog, ErrorBox, Page, rpc, time, useAction, useData, useStaff } from './shared';

const STEP: Partial<Record<OrderStatus, string>> = { held: 'بانتظار القبول', new: 'جديد', preparing: 'قيد التحضير', ready: 'جاهز', done: 'سُلّم', cancelled: 'ملغى' };
const started = (s: OrderStatus) => s === 'preparing' || s === 'ready' || s === 'done';
const mins = (iso: string, now: number) => {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  return m < 60 ? m + ' د' : Math.floor(m / 60) + ' س ' + (m % 60) + ' د';
};

export function Tables() {
  const { menu } = useApp();
  const nav = useNavigate();
  const tabs = useData(() => rpc<Tab[]>('staff_tabs'), [], true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [settle, setSettle] = useState<Tab | null>(null);
  const [done, setDone] = useState<Sale | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 30000); return () => window.clearInterval(t); }, []);
  if (!menu) return null;
  const list = tabs.data ?? [];
  const byTable = new Map(list.filter((t) => t.table != null).map((t) => [t.table!, t]));
  const named = list.filter((t) => t.table == null);
  const cur = list.find((t) => t.id === openId) ?? null;
  const total = list.reduce((a, t) => a + t.total, 0);

  const card = (t: Tab) => (
    <button key={t.id} type="button" className={'tbl-card ' + (t.status === 'pending' ? 'pending' : t.billRequestedAt ? 'bill' : 'busy')} onClick={() => setOpenId(t.id)}>
      <b>{t.name}</b>
      <span className="num amt">{sar(t.total)}</span>
      <span className="small">{t.status === 'pending' ? (menu.settings.payFirst ? 'بانتظار الدفع' : 'طلب جديد: اقبله') : t.billRequestedAt ? 'يطلب الحساب' : 'منذ ' + mins(t.openedAt, now)}</span>
    </button>
  );

  return (
    <Page title="الطاولات" actions={<button type="button" className="btn btn-ink" onClick={() => nav('/admin/pos?send=1')}>حساب باسم عميل</button>}>
      <ErrorBox text={tabs.error} />
      {menu.settings.payFirst ? <div className="notice">وضع «الدفع أولاً» مفعّل: طلبات الطاولات لا تصل للباريستا قبل التحصيل. غيّره من الإعدادات.</div> : null}
      <div className="toolbar small">
        <span className="badge line">فارغة</span><span className="badge olive">مفتوحة</span><span className="badge warn">تحتاج قبولاً</span><span className="badge ink">تطلب الحساب</span>
        <span className="mute">{list.length ? `الحسابات المفتوحة: ${list.length} · المجموع ${sar(total)}` : 'لا حسابات مفتوحة'}</span>
      </div>
      <div className="tbl-grid">
        {Array.from({ length: menu.settings.tableCount }, (_, i) => i + 1).map((n) => {
          const t = byTable.get(n);
          return t ? card(t) : (
            <button key={n} type="button" className="tbl-card" onClick={() => nav('/admin/pos?table=' + n)}>
              <b>طاولة {n}</b><span className="small mute">فارغة · افتح حساباً</span>
            </button>
          );
        })}
      </div>
      {named.length ? <><h2 className="section-title">حسابات بالاسم</h2><div className="tbl-grid">{named.map(card)}</div></> : null}

      {cur && !settle ? <TabDialog t={cur} busyTables={new Set(byTable.keys())} onClose={() => setOpenId(null)} onChanged={() => void tabs.reload()} onSettle={() => setSettle(cur)} /> : null}
      {settle ? <SettleDialog tab={list.find((t) => t.id === settle.id) ?? settle} onClose={() => setSettle(null)} onDone={(s) => { setSettle(null); setOpenId(null); setDone(s); void tabs.reload(); }} /> : null}
      {done ? <DoneDialog sale={done} closeLabel="إغلاق" onClose={() => setDone(null)} /> : null}
    </Page>
  );
}

function TabDialog({ t, busyTables, onClose, onChanged, onSettle }: { t: Tab; busyTables: Set<number>; onClose: () => void; onChanged: () => void; onSettle: () => void }) {
  const { menu } = useApp();
  const { can } = useStaff();
  const nav = useNavigate();
  const act = useAction();
  const appr = useApproval();
  const [voiding, setVoiding] = useState<{ o: Order; i: number; l: OrderLine } | null>(null);
  const [moving, setMoving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const run = (fn: () => Promise<unknown>) => act.run(async () => { await fn(); return true; }).then((r) => { onChanged(); return r; });
  const pending = t.status === 'pending';
  const payFirst = !!menu?.settings.payFirst;

  const leave = async () => {
    const approval = await appr.ask();
    if (approval === undefined) return;
    if (await run(() => rpc('staff_tab_writeoff', { p_tab: t.id, p_reason: reason.trim(), p_approval: approval }))) onClose();
  };

  return (
    <>
      <Dialog title={t.name + ' · ' + t.number} onClose={onClose} wide>
        <span className="small mute">فُتح {time(t.openedAt)}{t.openedBy ? ' بواسطة ' + t.openedBy : ' من رمز الطاولة'}{t.customerPhone ? ' · ' : ''}{t.customerPhone ? <span dir="ltr">{t.customerPhone}</span> : null}</span>
        {pending ? (
          <div className="panel warn">
            <b>{payFirst ? 'الدفع أولاً: حصّل المبلغ ليبدأ التحضير.' : 'طلب جديد من جوال العميل. تأكد أن على الطاولة أحداً ثم اقبله.'}</b>
            <div className="row" style={{ justifyContent: 'flex-start', gap: 8 }}>
              {!payFirst || can('owner', 'manager') ? <button type="button" className="btn btn-olive" disabled={act.busy} onClick={() => void run(() => rpc('staff_tab_accept', { p_tab: t.id }))}>قبول وإرسال للتحضير</button> : null}
              <button type="button" className="btn btn-plain" disabled={act.busy} onClick={() => setRejecting(true)}>رفض</button>
            </div>
          </div>
        ) : null}
        {t.billRequestedAt ? <div className="notice">العميل طلب الحساب {time(t.billRequestedAt)}</div> : null}

        <div className="list">
          {t.rounds.map((o) => (
            <div key={o.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
              <div className="row small mute"><span><span dir="ltr">{o.number}</span> · {time(o.createdAt)} · {o.createdBy ?? 'من الجوال'}</span><span className="badge line">{STEP[o.status]}</span></div>
              {o.lines.map((l, i) => {
                const d = describeOrderLine(l);
                const off = l.voided || o.status === 'cancelled';
                return (
                  <div className="row" key={i} style={{ minHeight: 44, opacity: off ? 0.5 : 1 }}>
                    <span style={{ textDecoration: off ? 'line-through' : undefined }}><b>{d.title}</b>{d.meta ? <span className="small mute"> · {d.meta}</span> : null}{l.voidReason ? <span className="small"> · {l.voidReason}</span> : null}</span>
                    <span className="row" style={{ gap: 6 }}><span className="num">{sar(l.unitPrice * l.qty)}</span>
                      {off ? null : <button type="button" className="pill-btn" onClick={() => setVoiding({ o, i, l })}>إلغاء</button>}</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="row total"><b>المجموع</b><span className="big-num">{sar(t.total)}</span></div>
        <ErrorBox text={act.error} />

        {moving ? (
          <div className="panel"><b>انقل الحساب إلى</b><div className="wrap">
            {Array.from({ length: menu?.settings.tableCount ?? 0 }, (_, i) => i + 1).filter((n) => !busyTables.has(n)).map((n) => (
              <button key={n} type="button" className="chip" disabled={act.busy} onClick={() => void run(() => rpc('staff_tab_move', { p_tab: t.id, p_table: n })).then((r) => { if (r) setMoving(false); })}>{n}</button>
            ))}
          </div></div>
        ) : null}
        {leaving ? (
          <div className="panel bad"><b>إغلاق دون تحصيل {sar(t.total)}</b><span className="small">لا تصدر فاتورة، ويظهر المبلغ للمالك في الرئيسية وسجل العمليات.</span>
            <input className="input" aria-label="السبب" placeholder="السبب، مثال: غادر العميل" value={reason} onChange={(e) => setReason(e.target.value)} />
            <button type="button" className="btn btn-ink" disabled={act.busy || !reason.trim()} onClick={() => void leave()}>تأكيد الإغلاق دون تحصيل</button></div>
        ) : null}

        <div className="wrap">
          <button type="button" className="btn btn-ink grow" disabled={act.busy || t.total <= 0} onClick={onSettle}>محاسبة · {sar(t.total)}</button>
          {!(pending && payFirst) ? <button type="button" className="btn btn-olive" onClick={() => nav('/admin/pos?tab=' + t.id)}>إضافة طلب</button> : null}
          <button type="button" className="btn btn-line" onClick={() => printCheck(t)}>طباعة الكشف</button>
        </div>
        <div className="row" style={{ justifyContent: 'flex-start', gap: 16 }}>
          <button type="button" className="btn-text" onClick={() => { setMoving(!moving); setLeaving(false); }}>نقل إلى طاولة</button>
          {!pending ? <button type="button" className="btn-text" onClick={() => { setLeaving(!leaving); setMoving(false); }}>غادر دون دفع</button> : null}
        </div>
      </Dialog>
      {voiding ? <VoidDialog title={'إلغاء ' + voiding.l.name} max={voiding.l.qty} started={started(voiding.o.status)} onClose={() => { setVoiding(null); onChanged(); }}
        onConfirm={(v) => rpc('staff_void_line', { p_id: voiding.o.id, p_line: voiding.i, p_qty: v.qty, p_reason: v.reason, p_waste: v.waste, p_approval: v.approval })} /> : null}
      {rejecting ? <RejectDialog title={'رفض طلب ' + t.name} reasons={['الطاولة غير مشغولة', 'نفد أحد الأصناف', 'نغلق بعد قليل']} onClose={() => setRejecting(false)}
        onConfirm={async (r) => { await rpc('staff_tab_reject', { p_tab: t.id, p_reason: r }); onChanged(); onClose(); }} /> : null}
      {appr.dialog}
    </>
  );
}

function SettleDialog({ tab, onClose, onDone }: { tab: Tab; onClose: () => void; onDone: (s: Sale) => void }) {
  const { menu } = useApp();
  const act = useAction();
  const appr = useApproval();
  const [phone, setPhone] = useState(tab.customerPhone ?? '');
  const [customer, setCustomer] = useState<PosCustomer | null>(null);
  const [usePoints, setUsePoints] = useState(false);
  const [free, setFree] = useState<string>('');
  const [disc, setDisc] = useState<{ amount: number; reason: string; approval: string | null } | null>(null);
  const [askDisc, setAskDisc] = useState(false);
  const [pay, setPay] = useState<'cash' | 'split' | null>(null);

  const lookup = (value: string) => act.run(async () => {
    setCustomer(null); setFree(''); setUsePoints(false);
    if (!value.trim()) return;
    const p = normalizePhone(value);
    const found = await rpc<PosCustomer[]>('staff_customers', { p_search: p });
    setCustomer(found.find((c) => c.phone === p) ?? { id: '', phone: p, stamps: 0, points: 0, orders: 0 });
  });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (tab.customerPhone) void lookup(tab.customerPhone); }, []);

  // الأصناف التي يجوز أن تكون الكوب المجاني، وقيمتها سعر الحجم الأول
  const eligible = useMemo(() => tab.rounds.filter((o) => o.status !== 'cancelled').flatMap((o) => o.lines.map((l, i) => {
    const it = menu?.items.find((x) => x.id === l.itemId);
    return !l.voided && it?.freeCupEligible ? { key: o.id + ':' + i, orderId: o.id, line: i, name: describeOrderLine({ ...l, qty: 1 }).title, value: Math.min(l.unitPrice, it.sizes[0]?.price ?? l.unitPrice) } : null;
  }).filter((x) => x !== null)), [tab, menu]);
  if (!menu) return null;
  const s = menu.settings;
  const loyalty = customer ? { stamps: customer.stamps, points: customer.points } : { stamps: 0, points: 0 };
  const ready = !!customer && freeCupReady(loyalty, s);
  const fx = ready ? eligible.find((e) => e.key === free) : undefined;
  const subtotal = tab.total - (fx?.value ?? 0);
  const t = computeTotals(subtotal, loyalty, s, usePoints && !!customer);
  const manual = Math.min(disc?.amount ?? 0, subtotal - t.discount);
  const total = Math.round((t.total - manual) * 100) / 100;

  const settle = (payments: { method: 'card'; amount: number }[], tendered: number | null) => act.run(async () => {
    const r = await rpc<Sale>('staff_tab_settle', { p: {
      tabId: tab.id, expected: tab.total, customerPhone: customer?.phone ?? '', usePoints: usePoints && !!customer,
      free: fx ? { orderId: fx.orderId, line: fx.line } : null,
      manualDiscount: manual > 0 && disc ? { amount: manual, reason: disc.reason, approval: disc.approval ?? '' } : null,
      payments, tendered,
    } });
    onDone(r);
    if (r.invoiceId) {
      const inv = await loadInvoiceForPrint(r.invoiceId);
      if (inv) printInvoice(inv);
    }
  });

  return (
    <>
      <Dialog title={'محاسبة ' + tab.name} onClose={onClose}>
        <div className="row" style={{ gap: 6 }}>
          <input className="input grow num" dir="ltr" type="tel" inputMode="tel" placeholder="05XXXXXXXX" aria-label="جوال العميل للمكافآت" value={phone}
            onChange={(e) => { setPhone(e.target.value); setCustomer(null); setFree(''); setUsePoints(false); }} onKeyDown={(e) => { if (e.key === 'Enter') void lookup(phone); }} />
          <button type="button" className="btn btn-plain" onClick={() => void lookup(phone)}>عميل</button>
        </div>
        {customer ? (
          <div className="card-sage stack" style={{ gap: 8, padding: 12 }}>
            <span className="small">أختام {customer.stamps}/{s.stampsForFree} · {customer.points} نقطة{!fx && t.qualifies && !ready ? ' · يكسب ختماً' : ''}</span>
            {customer.points >= s.pointsPerRiyalDiscount ? <label className="row small" style={{ justifyContent: 'flex-start', gap: 6 }}><input type="checkbox" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} /> استخدام النقاط ({sar(Math.floor(customer.points / s.pointsPerRiyalDiscount))})</label> : null}
            {ready ? (eligible.length ? <div className="wrap"><span className="small">الكوب المجاني:</span>{eligible.map((e) => <button key={e.key} type="button" className={'chip' + (free === e.key ? ' on' : '')} onClick={() => setFree(free === e.key ? '' : e.key)}>{e.name}</button>)}</div>
              : <span className="small">كوبه المجاني جاهز، ولا صنف مشمول في هذا الحساب.</span>) : null}
          </div>
        ) : null}
        <div className="summary">
          <div className="row"><span>المجموع</span><span className="num">{sar(tab.total)}</span></div>
          {fx ? <div className="row"><span>كوب مجاني</span><span className="num">− {sar(fx.value)}</span></div> : null}
          {t.discount > 0 ? <div className="row"><span>خصم النقاط</span><span className="num">− {sar(t.discount)}</span></div> : null}
          {manual > 0 ? <div className="row"><span>خصم: {disc?.reason}</span><span className="num">− {sar(manual)}</span></div> : null}
          <div className="row total"><b>المطلوب</b><span className="big-num">{sar(total)}</span></div>
        </div>
        <ErrorBox text={act.error} />
        <div className="paybtns">
          <button type="button" style={{ background: 'var(--ink)', color: 'var(--off)' }} disabled={act.busy} onClick={() => (total === 0 ? void settle([], null) : setPay('cash'))}>نقدي</button>
          <button type="button" style={{ background: 'var(--olive)', color: 'var(--off)' }} disabled={act.busy || total === 0} onClick={() => void settle([{ method: 'card', amount: total }], null)}>شبكة</button>
          <button type="button" style={{ background: 'var(--sage)' }} disabled={act.busy || total === 0} onClick={() => setPay('split')}>مقسوم</button>
        </div>
        <button type="button" className="btn-text" style={{ alignSelf: 'flex-start' }} onClick={() => void appr.ask().then((a) => { if (a !== undefined) { setDisc({ amount: 0, reason: '', approval: a }); setAskDisc(true); } })}>خصم يدوي</button>
      </Dialog>
      {pay === 'cash' ? <CashDialog total={total} busy={act.busy} error={act.error} onClose={() => setPay(null)} onPay={(v) => void settle([], v)} /> : null}
      {pay === 'split' ? <SplitDialog total={total} busy={act.busy} error={act.error} onClose={() => setPay(null)} onPay={(c, v) => void settle([{ method: 'card', amount: c }], v)} /> : null}
      {askDisc ? <DiscountDialog max={Math.max(0, subtotal - t.discount)} onClose={() => { setAskDisc(false); setDisc(null); }} onSet={(d) => { setDisc(d ? { ...d, approval: disc?.approval ?? null } : null); setAskDisc(false); }} /> : null}
      {appr.dialog}
    </>
  );
}
