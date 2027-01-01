import { useEffect, useRef, useState } from 'react';
import { productSrc } from './ItemArt';

const KEY = 'misdar.pour';
const seen = () => { try { return !!sessionStorage.getItem(KEY); } catch { return false; } };

/** الجبنة تصب في الفنجان مرة واحدة في الزيارة، ثم يبقى البخار */
export function JebenaPour() {
  const box = useRef<SVGSVGElement>(null);
  const [state, setState] = useState<'wait' | 'go' | 'end'>(() => (seen() || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'end' : 'wait'));
  useEffect(() => {
    if (state !== 'wait') return;
    let alive = true, h = 0;
    const pics = ['sudani-pot', 'sudani-empty', 'sudani-full'].map((n) => { const i = new Image(); i.src = productSrc(n); return i.decode().catch(() => {}); });
    void Promise.all(pics).then(() => {
      // التحية الأولى تكتمل قبل أن يبدأ المشهد
      const start = () => {
        if (!alive) return;
        if (document.getElementById('hi')) { h = window.setTimeout(start, 200); return; }
        h = window.setTimeout(() => { setState('go'); try { sessionStorage.setItem(KEY, '1'); } catch { /* التخزين غير متاح */ } }, 350);
      };
      start();
    });
    return () => { alive = false; window.clearTimeout(h); };
  }, [state]);
  return (
    <svg ref={box} className={'pour ' + state} viewBox="40 74 720 766" aria-hidden="true">
      <defs>
        <radialGradient id="pour-sh"><stop offset="0" stopColor="#3a2a1a" stopOpacity="0.46" /><stop offset="0.6" stopColor="#3a2a1a" stopOpacity="0.17" /><stop offset="1" stopColor="#3a2a1a" stopOpacity="0" /></radialGradient>
        <linearGradient id="pour-co" gradientUnits="userSpaceOnUse" x1="0" y1="495" x2="0" y2="690"><stop offset="0" stopColor="#8a3b10" /><stop offset="0.5" stopColor="#b85a1a" /><stop offset="1" stopColor="#6d2c0c" /></linearGradient>
      </defs>
      <ellipse className="pour-shadow" cx="318" cy="722" rx="176" ry="26" fill="url(#pour-sh)" />
      <ellipse cx="636" cy="806" rx="112" ry="20" fill="url(#pour-sh)" />
      <image href={productSrc('sudani-empty')} x="511" y="622" width="227" height="205" />
      <image className="pour-full" href={productSrc('sudani-full')} x="511" y="622" width="227" height="205" />
      <g className="pour-stream"><path pathLength={1} d="M606 492C620 522 623 590 624 692" stroke="url(#pour-co)" strokeWidth="14" /><path pathLength={1} d="M609 506C620 540 622 600 622 686" stroke="#e39a4c" strokeWidth="3.5" /></g>
      <g className="pour-steam"><path d="M600 640c-26-34 22-58 0-96s18-52 4-84" /><path d="M652 636c-22-30 24-52 4-88s16-46 2-76" /></g>
      <g className="pour-pot"><image href={productSrc('sudani-pot')} x="77" y="90" width="472" height="650" /></g>
    </svg>
  );
}
