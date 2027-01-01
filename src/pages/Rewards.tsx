import { useState } from 'react';
import { Logo } from '../components/Logo';
import { Link } from 'react-router-dom';
import { Icon, StampRow, Waves } from '../components/ui';
import { sar, stampMessage, timeAgo } from '../lib/format';
import type { LedgerEntry } from '../lib/types';
import { useApp } from '../state';

function entryText(e: LedgerEntry): { title: string; delta: string } {
  const order = e.orderNumber ? 'طلب ' + e.orderNumber : '';
  switch (e.kind) {
    case 'earn':
      return { title: order, delta: [e.points ? '+' + e.points + ' نقطة' : '', e.stamps ? 'ختم' : ''].filter(Boolean).join('، ') };
    case 'redeem':
      return { title: 'استبدال نقاط' + (order ? ' · ' + order : ''), delta: e.points + ' نقطة' };
    case 'free_cup':
      return { title: 'كوب مجاني' + (order ? ' · ' + order : ''), delta: 'بطاقة جديدة' };
    case 'birthday':
      return { title: 'هدية يوم ميلادك', delta: 'كوب مجاني' };
    case 'adjust':
      return { title: 'تعديل من المقهى', delta: [e.points ? (e.points > 0 ? '+' : '') + e.points + ' نقطة' : '', e.stamps ? (e.stamps > 0 ? '+' : '') + e.stamps + ' ختم' : ''].filter(Boolean).join('، ') };
    default:
      return { title: 'إلغاء ' + order, delta: 'أُعيد رصيدك' };
  }
}

export function Rewards() {
  const { menu, session, loyalty, history } = useApp();
  const [view, setView] = useState<'all' | 'in' | 'out'>('all');
  if (!menu) return null;
  const s = menu.settings;
  const free = menu.items.filter((i) => i.freeCupEligible).map((i) => i.name + (i.hot && i.cold ? ' ساخنة أو باردة' : ''));

  const out = (e: LedgerEntry) => e.kind === 'redeem' || e.kind === 'free_cup';
  const shown = history.filter((e) => view === 'all' || (view === 'out') === out(e));

  return (
    <div className="screen" style={{ gap: 18 }}>
      <div className="row">
        <h1 className="title">مكافآتي</h1>
        {session ? null : <Link to="/login?next=/rewards" className="pill">تسجيل الدخول</Link>}
      </div>

      <div className="dark-card">
        <Waves />
        <div className="inner" style={{ gap: 18 }}>
          <div className="row">
            <Logo height={50} dark />
            <span className="small soft">بطاقة القهوة</span>
          </div>
          <StampRow stamps={loyalty?.stamps ?? 0} need={s.stampsForFree} tone="olive" />
          <div style={{ fontWeight: 500 }}>
            {session ? stampMessage(loyalty?.stamps ?? 0, s.stampsForFree) : 'سجّل دخولك لتبدأ بجمع الأختام'}
            {loyalty?.held ? <div className="small soft">ولديك {loyalty.held} أختام محفوظة تعود بعد استخدام الكوب</div> : null}
          </div>
          <div className="row" style={{ alignItems: 'flex-end', paddingTop: 14, borderTop: "1px solid #6b7550" }}>
            <div>
              <div className="small soft">رصيد النقاط</div>
              <div className="num" style={{ fontSize: 40, fontWeight: 700, lineHeight: 1.1 }}>{loyalty?.points ?? 0}</div>
            </div>
            <span className="soft num" style={{ fontSize: 13 }}>تساوي {sar(Math.floor((loyalty?.points ?? 0) / s.pointsPerRiyalDiscount))}</span>
          </div>
        </div>
      </div>

      {session && (loyalty?.stamps ?? 0) >= s.stampsForFree ? <Link to="/cart" className="btn btn-ink btn-block">اختر كوبك المجاني</Link> : null}

      <div className="card faq">
        <details open={!session}>
          <summary>كيف تعمل المكافآت؟<Icon name="plus" size={18} /></summary>
          <p>كل طلب بقيمة {sar(s.stampMin)} أو أكثر يضيف ختماً بعد الدفع. وبعد {s.stampsForFree} أختام، في طلبك التالي كوب مجاني{free.length ? ': ' + free.join('، أو ') : ''}.</p>
          <p>{s.pointsPerRiyal === 1 ? 'كل ريال تدفعه يساوي نقطة.' : 'كل ريال تدفعه يساوي ' + s.pointsPerRiyal + ' نقطة.'} وكل {s.pointsPerRiyalDiscount} نقطة تخصم ريالاً من طلبك.</p>
          {s.birthdayGift ? <p>وفي يوم ميلادك كوب هدية. <Link to="/profile">سجّل يومك من الملف الشخصي</Link>.</p> : null}
        </details>
      </div>

      {session ? (
        <div>
          <h2 className="section-title" style={{ marginBottom: 10 }}>آخر الحركات</h2>
          <div className="switch" role="group" aria-label="نوع الحركات" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            {([['all', 'الكل'], ['in', 'مكتسبة'], ['out', 'مستخدمة']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}
          </div>
          {shown.length === 0 ? <p className="mute" style={{ paddingTop: 8 }}>{view === 'out' ? 'لم تستخدم نقاطك بعد.' : 'لا حركات بعد. أول طلب مدفوع يظهر هنا.'}</p> : null}
          {shown.map((e) => {
            const t = entryText(e);
            return (
              <div className="line" key={e.id}>
                <span>{t.title}<br /><span className="small mute">{timeAgo(e.createdAt)}</span></span>
                <span className="num" style={{ fontSize: 13, color: 'var(--sage-ink)' }}>{t.delta}</span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
