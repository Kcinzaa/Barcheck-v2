/** ภาพประดับธีมรีสอร์ทริมทะเล (SVG ล้วน ไม่ต้องใช้ไฟล์ภาพ) */

function Frond({ a, s = 1, c1 = '#38b26a', c2 = '#1f8a4c' }: { a: number; s?: number; c1?: string; c2?: string }) {
  return (
    <g transform={`rotate(${a}) scale(${s})`}>
      <path d="M0 0 C 14 -22 52 -30 92 -8 C 60 -12 30 -8 0 0 Z" fill={c1} />
      <path d="M0 0 C 18 -12 50 -16 88 -7 C 56 -6 28 -3 0 0 Z" fill={c2} opacity=".55" />
    </g>
  )
}

function Palm({ x, y, h = 120, lean = 14, scale = 1, flip = false }: { x: number; y: number; h?: number; lean?: number; scale?: number; flip?: boolean }) {
  const top = { x: lean, y: -h }
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})`}>
      <path d={`M-3 0 C ${lean * 0.2} ${-h * 0.35}, ${lean * 0.9} ${-h * 0.7}, ${top.x} ${top.y} L ${top.x + 4} ${top.y} C ${lean * 0.9 + 6} ${-h * 0.7}, ${lean * 0.2 + 5} ${-h * 0.35}, 5 0 Z`} fill="#a9825a" />
      <g transform={`translate(${top.x + 2} ${top.y})`}>
        {[-165, -135, -105, -75, -45, -15, 15, 45].map((a, i) => <Frond key={a} a={a} s={0.78 + (i % 3) * 0.1} c1={i % 2 ? '#3cb878' : '#2fa564'} c2="#17703d" />)}
        <circle cx="-3" cy="6" r="3.4" fill="#7a5a3a" /><circle cx="4" cy="7" r="3.4" fill="#7a5a3a" />
      </g>
    </g>
  )
}

function Cloud({ x, y, s = 1, o = 0.85 }: { x: number; y: number; s?: number; o?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill="#fff" opacity={o}>
      <ellipse cx="0" cy="0" rx="34" ry="11" /><ellipse cx="-16" cy="-8" rx="17" ry="12" /><ellipse cx="10" cy="-12" rx="20" ry="14" />
    </g>
  )
}

/** แถบบน: ท้องฟ้า เมฆ และต้นมะพร้าว (ต้นมะพร้าวอยู่ตำแหน่งคงที่ถัดจากโลโก้) */
export function SkyArt() {
  return (
    <>
      <svg className="sky-art" viewBox="0 0 1200 96" preserveAspectRatio="xMinYMid slice" aria-hidden>
        <defs>
          <linearGradient id="skyg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#bfe3f6" /><stop offset="1" stopColor="#e9f5fc" /></linearGradient>
          <linearGradient id="seag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8fd3e6" stopOpacity=".55" /><stop offset="1" stopColor="#c9ecf5" stopOpacity="0" /></linearGradient>
        </defs>
        <rect width="1200" height="96" fill="url(#skyg)" />
        <rect y="74" width="1200" height="22" fill="url(#seag)" />
        <Cloud x={150} y={30} s={1.1} /><Cloud x={760} y={18} s={0.8} o={0.7} /><Cloud x={900} y={26} s={1.2} /><Cloud x={1100} y={14} s={0.7} o={0.7} />
      </svg>
      <svg className="sky-palm" viewBox="0 0 220 96" preserveAspectRatio="xMidYMin meet" aria-hidden>
        <Palm x={74} y={142} h={112} lean={-18} scale={1.2} />
        <Palm x={156} y={134} h={84} lean={14} scale={0.92} flip />
      </svg>
    </>
  )
}

/** มุมล่างเมนูข้าง: ตัวอาคารรีสอร์ทและต้นมะพร้าว */
export function ResortArt() {
  return (
    <svg className="resort-art" viewBox="0 0 240 130" aria-hidden>
      <defs><linearGradient id="rg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0891a8" stopOpacity=".16" /><stop offset="1" stopColor="#0891a8" stopOpacity=".04" /></linearGradient></defs>
      <path d="M0 112 Q 60 104 120 110 T 240 108 L 240 130 L 0 130 Z" fill="url(#rg)" />
      <g fill="none" stroke="#0a7f93" strokeOpacity=".55" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
        <path d="M70 108 V78 L104 58 L138 70 L176 54 L214 74 V108" />
        <path d="M84 108 V86 H102 V108 M118 108 V82 H136 V108 M152 108 V80 H170 V108 M186 108 V84 H204 V108" />
        <path d="M64 78 L104 52 L142 66 L180 48 L220 74" />
        <path d="M104 58 V52 M176 54 V48" />
      </g>
      <g transform="translate(32 112)">
        <path d="M0 0 C 2 -22 6 -40 14 -58" stroke="#9a7650" strokeOpacity=".7" strokeWidth="3" fill="none" strokeLinecap="round" />
        <g transform="translate(14 -58)" fill="#2fa564" fillOpacity=".7">
          {[-160, -125, -90, -55, -20, 15].map((a) => <path key={a} transform={`rotate(${a})`} d="M0 0 C 8 -12 28 -16 44 -4 C 28 -6 12 -4 0 0 Z" />)}
        </g>
      </g>
      <g transform="translate(212 112) scale(-0.8 0.8)">
        <path d="M0 0 C 2 -22 6 -40 14 -58" stroke="#9a7650" strokeOpacity=".7" strokeWidth="3" fill="none" strokeLinecap="round" />
        <g transform="translate(14 -58)" fill="#2fa564" fillOpacity=".7">
          {[-160, -125, -90, -55, -20, 15].map((a) => <path key={a} transform={`rotate(${a})`} d="M0 0 C 8 -12 28 -16 44 -4 C 28 -6 12 -4 0 0 Z" />)}
        </g>
      </g>
    </svg>
  )
}
