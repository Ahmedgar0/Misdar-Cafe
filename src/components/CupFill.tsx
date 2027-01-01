import { useEffect, useId, useState } from 'react';

/** كوب يمتلئ مع تقدم الطلب. level من 0 إلى 3، و3 جاهز */
export function CupFill({ level }: { level: number }) {
  const id = useId().replace(/:/g, '');
  const [shown, setShown] = useState(0);
  useEffect(() => { const h = window.setTimeout(() => setShown(level), 120); return () => window.clearTimeout(h); }, [level]);
  const y = [150, 104, 58, 14][Math.max(0, Math.min(3, shown))];
  return (
    <svg className={'cupfill' + (level >= 3 ? ' full' : '')} viewBox="0 0 150 210" aria-hidden="true">
      <defs>
        <clipPath id={id}><path d="M27 60h96l-11 126a10 10 0 0 1-10 9H48a10 10 0 0 1-10-9z" /></clipPath>
        <linearGradient id={id + 'g'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7a4522" /><stop offset="1" stopColor="#33190a" /></linearGradient>
      </defs>
      <g className="cup-steam"><path d="M58 40c-9-10 8-16 0-28" /><path d="M76 38c-9-11 8-18 0-32" /><path d="M94 40c-9-10 8-16 0-28" /></g>
      <path d="M27 60h96l-11 126a10 10 0 0 1-10 9H48a10 10 0 0 1-10-9z" fill="#f5efe4" opacity="0.16" />
      <g clipPath={`url(#${id})`}>
        <g className="cup-level" style={{ transform: `translateY(${y + 46}px)` }}>
          <path className="cup-wave" d="M-150 6q18.75-9 37.5 0t37.5 0 37.5 0 37.5 0 37.5 0 37.5 0 37.5 0 37.5 0V220H-150z" fill={`url(#${id}g)`} />
          <path className="cup-wave" d="M-150 6q18.75-9 37.5 0t37.5 0 37.5 0 37.5 0 37.5 0 37.5 0 37.5 0 37.5 0" fill="none" stroke="#c98f5c" strokeWidth="4" />
        </g>
      </g>
      <path d="M27 60h96l-11 126a10 10 0 0 1-10 9H48a10 10 0 0 1-10-9z" fill="none" stroke="#f5efe4" strokeWidth="3" strokeLinejoin="round" />
      <path d="M20 56h110" stroke="#f5efe4" strokeWidth="8" strokeLinecap="round" />
      <path d="M44 74l7 96" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity="0.28" />
    </svg>
  );
}
