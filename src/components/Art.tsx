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

/** แถบบน: ท้องฟ้า เมฆ และต้นมะพร้าว */
export function SkyArt() {
  return (
    <svg className="sky-art" viewBox="0 0 1200 96" preserveAspectRatio="xMinYMid slice" aria-hidden>
      <defs>
        <linearGradient id="skyg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#bfe3f6" /><stop offset="1" stopColor="#e9f5fc" /></linearGradient>
        <linearGradient id="seag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8fd3e6" stopOpacity=".55" /><stop offset="1" stopColor="#c9ecf5" stopOpacity="0" /></linearGradient>
      </defs>
      <rect width="1200" height="96" fill="url(#skyg)" />
      <rect y="74" width="1200" height="22" fill="url(#seag)" />
      <g className="mo-cloud"><Cloud x={150} y={30} s={1.1} /><Cloud x={420} y={18} s={0.8} o={0.7} /><Cloud x={840} y={26} s={1.2} /><Cloud x={1050} y={14} s={0.7} o={0.7} /></g>
      <g className="mo-palm">
        <Palm x={500} y={112} h={104} lean={-16} scale={1} />
        <Palm x={552} y={112} h={78} lean={14} scale={0.8} flip />
      </g>
    </svg>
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

const BOTTLES = [
  { x: 40, h: 92, c: '#2f7d5c' }, { x: 74, h: 118, c: '#8a4b23' }, { x: 108, h: 80, c: '#b8d8e4' }, { x: 142, h: 104, c: '#6e1e28' },
]

/** หน้าล็อกอิน: บาร์ริมหาดตอนแดดบ่าย (ทะเล ต้นมะพร้าว เคาน์เตอร์ ขวด และแก้ว) */
export function BeachBar() {
  return (
    <svg className="beach-bar" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        <linearGradient id="bbsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a9d8f0" /><stop offset=".62" stopColor="#dff0f8" /><stop offset="1" stopColor="#ffe6c4" /></linearGradient>
        <linearGradient id="bbsea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3f9fb8" /><stop offset="1" stopColor="#7cc7d3" /></linearGradient>
      </defs>
      <rect width="1440" height="900" fill="url(#bbsky)" />
      <g className="bb-sun"><circle cx="520" cy="600" r="118" fill="#ffd58a" opacity=".45" /><circle cx="520" cy="600" r="84" fill="#f7981d" /></g>
      <g className="mo-cloud"><Cloud x={260} y={210} s={2} o={0.8} /><Cloud x={700} y={130} s={1.5} o={0.7} /><Cloud x={1210} y={190} s={2.2} o={0.75} /></g>
      <rect y="600" width="1440" height="160" fill="url(#bbsea)" />
      <g stroke="#fff" strokeLinecap="round" strokeWidth="3" fill="none" className="bb-glint">
        <path d="M452 618h136M476 640h88M498 662h44" opacity=".75" />
        <path d="M130 652h60M880 630h80M1180 668h70M330 690h50M1010 700h90" opacity=".4" />
      </g>
      <path d="M0 724 Q 240 700 480 720 T 960 718 T 1440 706 V900 H0Z" fill="#f3dcae" />
      <path d="M0 724 Q 240 700 480 720 T 960 718 T 1440 706" stroke="#fff" strokeWidth="6" fill="none" opacity=".8" />
      <g className="mo-palm">
        <Palm x={44} y={812} h={140} lean={26} scale={1.2} />
        <Palm x={1400} y={800} h={190} lean={40} scale={1.25} flip />
      </g>
      {/* เคาน์เตอร์บาร์ */}
      <rect y="806" width="1440" height="94" fill="#8b5a34" />
      <rect y="794" width="1440" height="18" rx="4" fill="#b57a48" />
      <path d="M0 842h1440M0 874h1440" stroke="#6f4526" strokeWidth="3" />
      <g className="bb-bar"><g transform="translate(150 794)">
        {BOTTLES.map(({ x, h, c }) => (
          <g key={x} fill={c}>
            <rect x={x - 14} y={-h * 0.66} width="28" height={h * 0.66} rx="7" />
            <rect x={x - 5} y={-h} width="10" height={h * 0.4} rx="2" />
            <rect x={x - 14} y={-h * 0.44} width="28" height={h * 0.2} fill="#fbf6ed" />
          </g>
        ))}
        {/* แก้วค็อกเทล */}
        <g transform="translate(214 0)">
          <path d="M-34 -84H34L0 -44Z" fill="#fff" opacity=".55" /><path d="M-24 -72H24L0 -44Z" fill="#f7981d" />
          <path d="M-34 -84H34L0 -44V-4M-18 -3H18" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="14" cy="-82" r="9" fill="#e3563b" /><path d="M14 -90 L28 -112" stroke="#2f7d5c" strokeWidth="3" strokeLinecap="round" />
        </g>
        {/* ลูกมะพร้าว */}
        <g transform="translate(296 -30)">
          <circle r="30" fill="#7fae4a" /><path d="M-22 -18Q0 -30 22 -18Q0 -8 -22 -18Z" fill="#f4efd9" />
          <path d="M6 -18 L24 -58 H40" stroke="#e3563b" strokeWidth="5" fill="none" strokeLinecap="round" />
        </g>
      </g></g>
    </svg>
  )
}
