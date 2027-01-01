import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { describeCartLine, sar, storeShown } from '../lib/format';
import { useApp } from '../state';
import { Seo } from './Seo';
import { Icon, Loading } from './ui';

export function Shell() {
  const { menu, menuError, reloadMenu, cart, tab, service } = useApp();
  const { pathname } = useLocation();
  const atTable = service.type === 'dinein' && service.table != null && tab?.table === service.table;
  const views = menu ? cart.map((l) => ({ l, v: describeCartLine(menu, l) })).filter((x) => x.v) : [];
  const count = views.reduce((a, x) => a + x.l.qty, 0);
  const total = views.reduce((a, x) => a + x.v!.unit * x.l.qty, 0);
  const store = !!menu && storeShown(menu);
  // في القائمة والمتجر يحل شريط السلة محل شريط التنقل، وفي بقية الصفحات يعلوه
  const docked = (pathname === '/menu' || pathname === '/store') && count > 0;
  const floating = count > 0 && ['/', '/rewards', '/more', '/orders', '/info', '/faq', '/terms', '/profile'].includes(pathname);
  return (
    <div className={'shop' + (floating ? ' with-cart' : '')}>
      <div className="bg" aria-hidden="true" />
      <Seo menu={menu} path={pathname} />
      {api.mode === 'demo' ? <div className="demo-strip">وضع تجريبي: البيانات محفوظة في هذا المتصفح فقط</div> : null}
      {menuError ? (
        <div className="screen">
          <div className="error" role="alert">{menuError}</div>
          <button type="button" className="btn btn-olive" onClick={() => void reloadMenu()}>إعادة المحاولة</button>
        </div>
      ) : menu ? <Outlet /> : <Loading />}
      {floating ? <Link to="/cart" className="cart-bar mini"><span>عرض السلة ({count})</span><span className="num">{sar(total)}</span></Link> : null}
      {docked ? null : <nav className="nav" aria-label="التنقل الرئيسي">
        {atTable ? <NavLink to={'/tab/' + tab!.token}><Icon name="receipt" />حساب الطاولة</NavLink> : <NavLink to="/" end><Icon name="home" />الرئيسية</NavLink>}
        <NavLink to="/menu"><Icon name="cup" />القائمة</NavLink>
        {store ? <NavLink to="/store"><Icon name="store" />المتجر</NavLink> : null}
        <NavLink to="/orders"><Icon name="list" />طلباتي</NavLink>
        <NavLink to="/more"><Icon name="more" />المزيد</NavLink>
      </nav>}
    </div>
  );
}
