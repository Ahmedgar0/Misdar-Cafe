import { Link } from 'react-router-dom';
import { useApp } from '../state';

export function Footer() {
  const { menu } = useApp();
  if (!menu) return null;
  const s = menu.settings;
  return (
    <footer className="foot small mute">
      <span className="wrap" style={{ justifyContent: 'center', gap: 16 }}>
        <Link to="/info">أوقات العمل والتواصل</Link>
        <Link to="/privacy">سياسة الخصوصية</Link>
      </span>
      {s.legalName || s.crNumber ? <span>{[s.legalName, s.crNumber ? 'سجل تجاري ' + s.crNumber : ''].filter(Boolean).join(' · ')}</span> : null}
    </footer>
  );
}
