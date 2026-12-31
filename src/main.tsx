import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminApp } from './admin/AdminApp';
import { Shell } from './components/Shell';
import { Cart } from './pages/Cart';
import { Home } from './pages/Home';
import { Info, Privacy } from './pages/Info';
import { InvoicePage } from './pages/InvoicePage';
import { Login } from './pages/Login';
import { Faq, Feedback, More, MyOrders } from './pages/More';
import { MenuPage } from './pages/MenuPage';
import { OrderPage } from './pages/OrderPage';
import { Pay, PayReturn } from './pages/Pay';
import { Rewards } from './pages/Rewards';
import { TabPage } from './pages/TabPage';
import { TableEntry } from './pages/TableEntry';
import { AppProvider } from './state';
import './styles.css';

// عنوان واحد للموقع، حتى لا تنقسم الجلسة والسلة بين www وبدونها
if (window.location.hostname.startsWith('www.')) window.location.replace(window.location.href.replace('://www.', '://'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AppProvider>
        <Routes>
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
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/rewards" element={<Rewards />} />
            <Route path="/pay/return" element={<PayReturn />} />
            <Route path="/pay/:id" element={<Pay />} />
            <Route path="/order/:id" element={<OrderPage />} />
            <Route path="/tab/:token" element={<TabPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </AppProvider>
    </BrowserRouter>
  </StrictMode>,
);
