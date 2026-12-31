import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../state';
import { Icon, Loading, Waves } from './ui';

export function Shell() {
  const { menu, menuError, reloadMenu, cart, tab, service } = useApp();
  const { pathname } = useLocation();
  const atTable = service.type === 'dinein' && service.table != null && tab?.table === service.table;
  const count = cart.reduce((a, l) => a + l.qty, 0);
  // في القائمة يحل شريط السلة محل شريط التنقل ما دام فيها أصناف
  const docked = pathname === '/menu' && count > 0;
  return (
    <div className="shop">
      {pathname === '/menu' ? null : <Waves stroke="#DCD9CC" className="bg-waves" />}
      {api.mode === 'demo' ? <div className="demo-strip">وضع تجريبي: البيانات محفوظة في هذا المتصفح فقط</div> : null}
      {menuError ? (
        <div className="screen">
          <div className="error" role="alert">{menuError}</div>
          <button type="button" className="btn btn-olive" onClick={() => void reloadMenu()}>إعادة المحاولة</button>
        </div>
      ) : menu ? <Outlet /> : <Loading />}
      {docked ? null : <nav className="nav" aria-label="التنقل الرئيسي">
        {atTable ? <NavLink to={'/tab/' + tab!.token}><Icon name="receipt" />حساب الطاولة</NavLink> : <NavLink to="/" end><Icon name="home" />الرئيسية</NavLink>}
        <NavLink to="/menu"><Icon name="cup" />القائمة</NavLink>
        <NavLink to="/rewards"><Icon name="star" />المكافآت</NavLink>
        <NavLink to="/cart"><Icon name="bag" />{count > 0 ? `السلة (${count})` : 'السلة'}</NavLink>
      </nav>}
    </div>
  );
}
