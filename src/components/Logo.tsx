/** شعار بُن 249. الحبتان نقطتا الحرفين، والرقم اختياري. اللون من currentColor */
export function Logo({ height = 44, number = true, dark = false }: { height?: number; number?: boolean; dark?: boolean }) {
  const bean = dark ? 'currentColor' : '#4B2E1E';
  const crease = dark ? 'var(--logo-bg, #2f3b25)' : '#F4F3EE';
  const box = number ? [-190, 70, 790, 312] : [218, 70, 374, 312];
  const beanAt = (t: string) => (
    <g transform={t}><ellipse rx="25" ry="34" fill={bean} /><path d="M0 -34 C-13 -12 13 12 0 34" fill="none" stroke={crease} strokeWidth="5" /></g>
  );
  return (
    <svg className="logo" role="img" aria-label="بُن 249" viewBox={box.join(' ')} height={height} width={(height * box[2]) / box[3]}>
      <g fill="none" stroke="currentColor" strokeWidth="46">
        <path d="M560 150 V225 Q560 260 525 260 H430" />
        <path d="M430 150 V260 A90 90 0 0 1 250 260 V150" />
      </g>
      <circle cx="553" cy="98" r="11" fill="none" stroke="currentColor" strokeWidth="9" />
      <path d="M564 98 Q566 122 534 127" fill="none" stroke="currentColor" strokeWidth="9" />
      {beanAt('translate(340 178) rotate(28)')}
      {beanAt('translate(503 336) rotate(28)')}
      {number ? <text x="196" y="283" textAnchor="end" direction="ltr" fontFamily="Alexandria, sans-serif" fontSize="188" fontWeight="800" letterSpacing="-4" fill="currentColor">249</text> : null}
    </svg>
  );
}
