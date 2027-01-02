import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { describeCartLine, sar } from '../lib/format';
import { useApp } from '../state';
import { Icon, Sheet, SheetHead } from './ui';

/** صفحات لا يظهر فيها شريط السلة: هي السلة نفسها، أو خطوة لا تُقاطَع */
const QUIET = /^\/(cart|login|pay|t|tab|feedback)(\/|$)/;

/** شريط السلة فوق شريط التنقل. يُخفى إلى زر صغير، أو تُفرَّغ السلة من خياراته */
export function CartDock() {
  const { menu, cart, clearCart, service } = useApp();
  const { pathname } = useLocation();
  const nav = useNavigate();
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(false);
  const views = menu ? cart.map((l) => ({ l, v: describeCartLine(menu, l) })).filter((x) => x.v) : [];
  const count = views.reduce((a, x) => a + x.l.qty, 0);
  const total = views.reduce((a, x) => a + x.v!.unit * x.l.qty, 0);
  // إضافة صنف جديد تعيد الشريط
  const before = useRef(count);
  useEffect(() => { if (count > before.current || !count) setHidden(false); before.current = count; }, [count]);
  const show = count > 0 && !QUIET.test(pathname);
  useEffect(() => { document.documentElement.classList.toggle('with-cart', show && !hidden); }, [show, hidden]);
  if (!show) return null;
  const atTable = service.type === 'dinein' && service.table != null;
  return (
    <>
      {hidden ? (
        <Link to="/cart" className="cart-bubble" aria-label={'عرض السلة، ' + 'العدد ' + count}><Icon name="bag" size={24} /><b className="num">{count}</b></Link>
      ) : (
        <div className="cart-bar">
          <Link to="/cart"><span>{atTable ? 'راجع وأرسل' : 'عرض السلة'} ({count})</span><span className="num">{sar(total)}</span></Link>
          <button type="button" aria-label="إخفاء السلة أو تفريغها" onClick={() => setOpen(true)}><Icon name="close" size={18} /></button>
        </div>
      )}
      {open ? (
        <Sheet label="السلة" onClose={() => setOpen(false)}>
          <SheetHead title="سلتك" sub={'العدد ' + count + ' · ' + sar(total)} onClose={() => setOpen(false)} />
          <button type="button" className="btn btn-olive btn-block" onClick={() => nav('/cart', { replace: true })}>عرض السلة</button>
          <button type="button" className="btn btn-soft btn-block" onClick={() => { setHidden(true); setOpen(false); }}>إخفاء الشريط مع بقاء الأصناف</button>
          <button type="button" className="btn btn-red btn-block" onClick={() => { clearCart(); setOpen(false); }}>تفريغ السلة</button>
        </Sheet>
      ) : null}
    </>
  );
}
