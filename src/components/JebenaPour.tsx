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
    const pics = ['pour-pot', 'pour-empty', 'pour-full'].map((n) => { const i = new Image(); i.src = productSrc(n); return i.decode().catch(() => {}); });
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
    <svg ref={box} className={'pour ' + state} viewBox="0 0 860 900" aria-hidden="true">
      <defs><radialGradient id="pour-sh"><stop offset="0" stopColor="#3a2a1a" stopOpacity="0.42" /><stop offset="0.6" stopColor="#3a2a1a" stopOpacity="0.16" /><stop offset="1" stopColor="#3a2a1a" stopOpacity="0" /></radialGradient></defs>
      <ellipse className="pour-shadow" cx="345" cy="735" rx="235" ry="34" fill="url(#pour-sh)" />
      <ellipse cx="672" cy="828" rx="118" ry="20" fill="url(#pour-sh)" />
      <image href={productSrc('pour-empty')} x="546" y="624" width="247" height="224" />
      <image className="pour-full" href={productSrc('pour-full')} x="546" y="624" width="247" height="224" />
      <path className="pour-stream" pathLength={1} d="M655 470C667 500 669 560 669 688" />
      <g className="pour-steam"><path d="M640 640c-26-34 22-58 0-96s18-52 4-84" /><path d="M692 636c-22-30 24-52 4-88s16-46 2-76" /></g>
      <g className="pour-pot"><image href={productSrc('pour-pot')} x="84" y="60" width="660" height="693" /></g>
    </svg>
  );
}
