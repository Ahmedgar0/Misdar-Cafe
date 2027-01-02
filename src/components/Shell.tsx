import { Link, Outlet, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { storeShown } from '../lib/format';
import { useApp } from '../state';
import { CartDock } from './CartDock';
import { Seo } from './Seo';
import { Icon, Loading } from './ui';

export function Shell() {
  const { menu, menuError, reloadMenu, tab, service } = useApp();
  const { pathname } = useLocation();
  const atTable = service.type === 'dinein' && service.table != null && tab?.table === service.table;
  const store = !!menu && storeShown(menu);
  // الصفحة الفرعية تبقي تبويبها الأم مضاءً، فيعرف العميل أين هو
  const under = (...p: string[]) => p.some((x) => pathname === x || pathname.startsWith(x + '/'));
  type Tab = [string, Parameters<typeof Icon>[0]['name'], string, boolean];
  const tabs: Tab[] = [
    ['/', 'home', 'الرئيسية', pathname === '/'],
    ['/menu', 'cup', 'القائمة', under('/menu')],
    ...(store ? [['/store', 'store', 'المتجر', under('/store')] as Tab] : []),
    atTable ? ['/tab/' + tab!.token, 'receipt', 'حسابي', under('/tab')] : ['/orders', 'list', 'طلباتي', under('/orders', '/order', '/pay')],
    ['/more', 'more', 'المزيد', under('/more', '/rewards', '/profile', '/info', '/faq', '/terms', '/privacy', '/feedback', '/login') || (atTable && under('/orders', '/order'))],
  ];
  return (
    <div className="shop">
      <div className="bg" aria-hidden="true" />
      <Seo menu={menu} path={pathname} />
      {api.mode === 'demo' ? <div className="demo-strip">وضع تجريبي: البيانات محفوظة في هذا المتصفح فقط</div> : null}
      {menuError ? (
        <div className="screen">
          <div className="error" role="alert">{menuError}</div>
          <button type="button" className="btn btn-olive" onClick={() => void reloadMenu()}>إعادة المحاولة</button>
        </div>
      ) : menu ? <Outlet /> : <Loading />}
      <CartDock />
      <nav className="nav" aria-label="التنقل الرئيسي">
        {tabs.map(([to, icon, label, on]) => (
          <Link key={to} to={to} className={on ? 'active' : undefined} aria-current={on ? 'page' : undefined}
            onClick={(e) => { if (pathname === to) { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }}><Icon name={icon} />{label}</Link>
        ))}
      </nav>
    </div>
  );
}
