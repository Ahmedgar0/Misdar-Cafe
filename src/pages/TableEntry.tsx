import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Loading } from '../components/ui';
import { api } from '../lib/api';
import { useApp } from '../state';

/** رابط رمز QR على الطاولة: /t/4. مسحه يعني طلباً محلياً على تلك الطاولة */
export function TableEntry() {
  const { n = '' } = useParams();
  const { setService, session, lastOrderId, setTab, menu } = useApp();
  const [bad, setBad] = useState(false);
  const nav = useNavigate();
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const table = parseInt(n, 10);
    if (!(table > 0) || (menu && table > menu.settings.tableCount)) { setBad(true); return; }
    setService({ type: 'dinein', table, tableSource: 'qr', later: false });

    // عميل طلب مسبقاً «محلي عند الوصول»: مسح الرمز يسجّل وصوله وطاولته
    if (session && lastOrderId) {
      api.getOrder(session.token, lastOrderId)
        .then((o) => (o.status === 'waiting_arrival' && o.serviceType === 'dinein' ? api.markArrived(session.token, o.id, table) : null))
        .then((o) => {
          if (o?.tabToken) setTab({ token: o.tabToken, table });
          nav(o?.tabToken ? '/tab/' + o.tabToken : o ? '/order/' + o.id : '/menu', { replace: true });
        })
        .catch(() => nav('/menu', { replace: true }));
    } else {
      nav('/menu', { replace: true });
    }
  }, [n, nav, setService, session, lastOrderId, setTab, menu]);

  if (bad) {
    return (
      <div className="screen">
        <h1 className="title">لم نتعرف على الطاولة</h1>
        <p className="mute">رقم الطاولة في هذا الرمز غير موجود. امسح الرمز الموجود على طاولتك، أو أدخل رقمها من «طريقة الطلب».</p>
        <Link to="/" className="btn btn-ink btn-block">الرئيسية</Link>
      </div>
    );
  }

  return <Loading text="جارٍ تحديد طاولتك" />;
}
