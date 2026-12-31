import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { JoinPanel } from '../components/JoinPanel';
import { Logo } from '../components/Logo';
import { Loading } from '../components/ui';
import { api } from '../lib/api';
import { useApp } from '../state';

/**
 * رابط رمز QR على الطاولة: /t/4. مسحه يعني طلباً محلياً على تلك الطاولة.
 * الوجهة: حسابه إن كان مفتوحاً على جواله، أو سؤال الانضمام إن كان الحساب لغيره، أو القائمة.
 */
export function TableEntry() {
  const { n = '' } = useParams();
  const { setService, session, lastOrderId, tab, setTab, menu } = useApp();
  const [view, setView] = useState<'load' | 'bad' | 'join'>('load');
  const nav = useNavigate();
  const done = useRef(false);
  const table = parseInt(n, 10);

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    if (!(table > 0) || (menu && table > menu.settings.tableCount)) { setView('bad'); return; }
    setService({ type: 'dinein', table, tableSource: 'qr', later: false, joined: false });

    const route = async (): Promise<string | null> => {
      if (tab?.table === table) {
        const t = await api.getTab(tab.token).catch(() => null);
        if (t && (t.status === 'open' || t.status === 'pending')) return '/tab/' + tab.token;
        if (t) setTab(null);
      }
      // عميل طلب مسبقاً «محلي عند الوصول»: مسح الرمز يسجّل وصوله وطاولته
      if (session && lastOrderId) {
        const o = await api.getOrder(session.token, lastOrderId).catch(() => null);
        if (o?.status === 'waiting_arrival' && o.serviceType === 'dinein') {
          const a = await api.markArrived(session.token, o.id, table).catch(() => null);
          if (a?.tabToken) setTab({ token: a.tabToken, table });
          if (a) return a.tabToken ? '/tab/' + a.tabToken : '/order/' + a.id;
        }
      }
      const s = await api.tableState(table).catch(() => ({ open: false }));
      return s.open ? null : '/menu';
    };
    void route().then((to) => (to ? nav(to, { replace: true }) : setView('join')));
  }, [table, nav, setService, session, lastOrderId, tab, setTab, menu]);

  if (view === 'bad') {
    return (
      <div className="screen">
        <h1 className="title">لم نتعرف على الطاولة</h1>
        <p className="mute">رقم الطاولة في هذا الرمز غير موجود. امسح الرمز الموجود على طاولتك، أو أدخل رقمها من «طريقة الطلب».</p>
        <Link to="/" className="btn btn-ink btn-block">الرئيسية</Link>
      </div>
    );
  }
  if (view === 'join') {
    const go = () => nav('/menu', { replace: true });
    return (
      <div className="screen" style={{ gap: 24, paddingTop: 32 }}>
        <Logo height={66} />
        <JoinPanel table={table} onJoin={() => { setService({ joined: true }); go(); }} onBrowse={go} />
      </div>
    );
  }
  return <Loading text="جارٍ تحديد طاولتك" />;
}
