import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Item } from '../lib/types';

type Kind = 'jebena' | 'tea' | 'milktea' | 'coffee' | 'iced' | 'matcha' | 'balls' | 'cookie' | 'bowl';

function kindOf(i: Item): Kind {
  const n = i.name.replace(/[أإآ]/g, 'ا');
  if (/جبن|سودانية/.test(n)) return 'jebena';
  if (/لقيمات/.test(n)) return 'balls';
  if (/كوكيز|بسكويت/.test(n)) return 'cookie';
  if (/مديدة/.test(n)) return 'bowl';
  if (/ماتشا/.test(n)) return 'matcha';
  if (/شاي/.test(n)) return /حليب|مقنن/.test(n) ? 'milktea' : 'tea';
  if (i.cold && !i.hot) return 'iced';
  return i.hot ? 'coffee' : 'bowl';
}
const BG: Record<Kind, string> = {
  jebena: '#E2E5D3', tea: '#F0DDD5', milktea: '#EFDCCB', coffee: '#E9E3D8', iced: '#DFE5E3', matcha: '#E0E7D0', balls: '#EDE4D3', cookie: '#EDE4D3', bowl: '#EAE1D6',
};
const LIQUID: Partial<Record<Kind, string>> = { tea: '#8E2F1B', milktea: '#C98A5A', matcha: '#7C9150' };

function Drawing({ kind }: { kind: Kind }) {
  if (kind === 'jebena') return <>
    <path d="M34 44C30 2 74 2 70 44" fill="none" stroke="#1B1B18" strokeWidth="5" />
    <path d="M72 52L110 18L117 24L82 78Z" fill="#6E7359" /><path d="M40 30H64V46H40Z" fill="#6E7359" />
    <circle cx="52" cy="68" r="31" fill="#4A5230" /><path d="M36 30C38 20 66 20 68 30Z" fill="#1B1B18" />
    <path d="M30 60C32 50 40 45 46 44" fill="none" stroke="#A3AA8C" strokeWidth="4" strokeLinecap="round" />
  </>;
  if (kind === 'balls') return <>
    <ellipse cx="60" cy="82" rx="52" ry="14" fill="#1B1B18" />
    <circle cx="36" cy="66" r="17" fill="#B5702F" /><circle cx="84" cy="66" r="17" fill="#B5702F" /><circle cx="60" cy="68" r="18" fill="#C98340" />
    <circle cx="48" cy="42" r="17" fill="#C98340" /><circle cx="73" cy="42" r="17" fill="#B5702F" />
  </>;
  if (kind === 'cookie') return <>
    <circle cx="60" cy="54" r="38" fill="#C08A4E" />
    {[[46, 40], [72, 36], [62, 58], [42, 66], [80, 64]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="6" fill="#4A2612" />)}
  </>;
  if (kind === 'bowl') return <>
    <path d="M18 44H102C102 76 84 90 60 90S18 76 18 44Z" fill="#FFFFFF" /><ellipse cx="60" cy="45" rx="42" ry="10" fill="#B98A5E" />
  </>;
  if (kind === 'coffee') return <>
    <path d="M26 34H88C88 74 76 90 57 90S26 74 26 34Z" fill="#FFFFFF" /><ellipse cx="57" cy="36" rx="30" ry="8" fill="#4A2612" />
    <path d="M87 44C108 42 104 70 80 70" fill="none" stroke="#FFFFFF" strokeWidth="6" />
  </>;
  if (kind === 'iced') return <>
    <path d="M70 6L62 40" stroke="#4A5230" strokeWidth="5" strokeLinecap="round" /><path d="M34 22H86L80 96H40Z" fill="#FFFFFF" />
    <path d="M36 38H84L79 92H41Z" fill="#A5744B" /><path d="M46 46h14v14H46zM62 54h12v12H62z" fill="#E8D3BD" />
  </>;
  return <>
    <path d="M46 22C40 14 52 10 46 2M64 22C58 14 70 10 64 2" fill="none" stroke="#8A7F6B" strokeWidth="4" strokeLinecap="round" />
    <path d="M30 32H82L76 92H36Z" fill="#FFFFFF" /><path d="M32 42H80L75 88H37Z" fill={LIQUID[kind]} />
    <path d="M81 46C104 44 102 76 77 74" fill="none" stroke="#FFFFFF" strokeWidth="6" />
  </>;
}

/** رابط صورة الصنف: من الخادم مباشرة، وفي الوضع التجريبي من قاعدة المتصفح */
export function useItemImage(id: string, rev: number): string | null {
  const [demo, setDemo] = useState<string | null>(null);
  const isDemo = api.mode === 'demo';
  useEffect(() => {
    if (!isDemo) return;
    let alive = true;
    if (rev) void api.itemImage(id).then((x) => { if (alive) setDemo(x ? `data:${x.mime};base64,${x.data}` : null); }).catch(() => {});
    else setDemo(null);
    return () => { alive = false; };
  }, [id, rev, isDemo]);
  if (!rev) return null;
  return isDemo ? demo : `/img/${id}?v=${rev}`;
}

/** صورة الصنف، أو رسم مؤقت يدل على نوعه حتى تُضاف صورته */
export function ItemArt({ item, className = 'art' }: { item: Item; className?: string }) {
  const src = useItemImage(item.id, item.image);
  const [failed, setFailed] = useState<string | null>(null);
  const kind = kindOf(item);
  return (
    <span className={className} style={{ background: BG[kind] }}>
      {src && failed !== src ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(src)} />
        : <svg aria-hidden="true" viewBox="0 0 120 104"><Drawing kind={kind} /></svg>}
    </span>
  );
}
