import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ScrollKeeper } from './lib/history';
import { Shell } from './components/Shell';
import { Cart } from './pages/Cart';
import { Home } from './pages/Home';
import { Info, Privacy, Terms } from './pages/Info';
import { ProfilePage } from './pages/ProfilePage';
import { Login } from './pages/Login';
import { Faq, Feedback, More, MyOrders } from './pages/More';
import { MenuPage } from './pages/MenuPage';
import { OrderPage } from './pages/OrderPage';
import { Rewards } from './pages/Rewards';
import { TabPage } from './pages/TabPage';
import { TableEntry } from './pages/TableEntry';
import { AppProvider } from './state';
import { Loading } from './components/ui';
import './styles.css';

// لوحة التحكم والفواتير والدفع تُحمَّل عند فتحها فقط
const AdminApp = lazy(() => import('./admin/AdminApp').then((m) => ({ default: m.AdminApp })));
const InvoicePage = lazy(() => import('./pages/InvoicePage').then((m) => ({ default: m.InvoicePage })));
const Pay = lazy(() => import('./pages/Pay').then((m) => ({ default: m.Pay })));
const PayReturn = lazy(() => import('./pages/Pay').then((m) => ({ default: m.PayReturn })));

// نسخة جديدة نُشرت والصفحة مفتوحة على القديمة: إعادة تحميل واحدة تجلب الملفات الجديدة
window.addEventListener('vite:preloadError', (e) => {
  try {
    if (Date.now() - Number(sessionStorage.getItem('misdar.reload') ?? 0) < 30000) return;
    sessionStorage.setItem('misdar.reload', String(Date.now()));
  } catch { return; }
  e.preventDefault();
  window.location.reload();
});

// عنوان واحد للموقع، حتى لا تنقسم الجلسة والسلة بين www وبدونها
if (window.location.hostname.startsWith('www.')) window.location.replace(window.location.href.replace('://www.', '://'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ScrollKeeper />
      <AppProvider>
        <Suspense fallback={<Loading />}><Routes>
          <Route path="/admin/*" element={<AdminApp />} />
          <Route path="/invoice/:id" element={<InvoicePage />} />
          <Route element={<Shell />}>
            <Route path="/" element={<Home />} />
            <Route path="/t/:n" element={<TableEntry />} />
            <Route path="/menu" element={<MenuPage key="menu" />} />
            <Route path="/store" element={<MenuPage key="store" kind="store" />} />
            <Route path="/more" element={<More />} />
            <Route path="/orders" element={<MyOrders />} />
            <Route path="/feedback" element={<Feedback />} />
            <Route path="/faq" element={<Faq />} />
            <Route path="/cart" element={<Cart />} />
            <Route path="/login" element={<Login />} />
            <Route path="/info" element={<Info />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/rewards" element={<Rewards />} />
            <Route path="/pay/return" element={<PayReturn />} />
            <Route path="/pay/:id" element={<Pay />} />
            <Route path="/order/:id" element={<OrderPage />} />
            <Route path="/tab/:token" element={<TabPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes></Suspense>
      </AppProvider>
    </BrowserRouter>
  </StrictMode>,
);
