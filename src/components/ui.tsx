import DecimalInput from './DecimalInput'
import Icon from './Icon'
import type { ReactNode } from 'react'

export function Modal({ title, children, onClose, footer, wide }: { title: string; children: ReactNode; onClose: () => void; footer?: ReactNode; wide?: boolean }) {
  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className={"modal" + (wide ? " wide" : "")} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose} aria-label="ปิด"><Icon name="x" size={18} /></button></div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[] }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.id} className={o.id === value ? 'on' : ''} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  )
}

export function Chips({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <div className="chips">
      {['ALL', ...options].map((o) => (
        <button key={o} className={'chip' + (o === value ? ' on' : '')} onClick={() => onChange(o)}>{o === 'ALL' ? 'ทั้งหมด' : o}</button>
      ))}
    </div>
  )
}

export function Stepper({ value, onChange, max }: { value: number; onChange: (v: number) => void; max?: number }) {
  const clamp = (v: number) => Math.max(0, max !== undefined ? Math.min(max, v) : v)
  return (
    <div className="stepper">
      <button onClick={() => onChange(clamp(value - 1))} aria-label="ลด">−</button>
      <DecimalInput value={value} max={max} onValue={(v) => { if (v) onChange(clamp(v)) }} onZero={() => onChange(0)} aria-label="จำนวน" />
      <button onClick={() => onChange(clamp(value + 1))} aria-label="เพิ่ม">+</button>
    </div>
  )
}

export const Logo = ({ size = 34 }: { size?: number }) => (
  <svg width={size * 1.6} height={size} viewBox="95 5 125 105" aria-hidden>
    <circle cx="188" cy="44" r="24" fill="#F28B18" />
    <path d="M 108 74 Q 134 74 156 82 T 208 75 L 208 103 L 108 103 Z" fill="#F28B18" />
    <path d="M 108 81 Q 134 81 156 89 T 208 82 L 208 103 L 108 103 Z" fill="#6E1E28" />
    <path d="M 116 14 L 143 14 L 143 18 L 138 19 L 138 56 L 176 19 L 170 18 L 170 14 L 196 14 L 196 18 L 188 19 L 154 52 L 195 99 L 203 101 L 203 105 L 175 105 L 175 101 L 180 100 L 144 59 L 138 65 L 138 100 L 144 101 L 144 105 L 116 105 L 116 101 L 122 100 L 122 19 L 116 18 Z" fill="#6E1E28" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
)

/** ไอคอนของแอป (ตัวเดียวกับบนหน้าจอมือถือ) ส่วนเอกสารพิมพ์ยังใช้โลโก้ของโรงแรม (Logo) */
export const AppLogo = ({ size = 44 }: { size?: number }) => <img src="/icons/icon.svg?v=2" width={size} height={size} alt="" />
