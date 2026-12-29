import { useState, type InputHTMLAttributes } from 'react'
import { parseDecimal } from '../lib/decimal'
import { round2 } from '../lib/util'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: number | null | undefined
  onValue: (v: number | null) => void
  /** พิมพ์เกินค่านี้จะตัดลงมาให้ */
  max?: number
  /** ออกจากช่องโดยค่าเป็น 0 */
  onZero?: () => void
}

/** ระหว่างพิมพ์เก็บข้อความตามที่พิมพ์ไว้ จุดทศนิยมและเลข 0 นำหน้าจึงไม่หาย */
export default function DecimalInput({ value, onValue, max, onZero, onBlur, onFocus, ...rest }: Props) {
  const [text, setText] = useState<string | null>(null)
  return (
    <input {...rest} type="text" inputMode="decimal"
      value={text ?? (value === null || value === undefined ? '' : String(round2(value)))}
      onFocus={(e) => { e.target.select(); onFocus?.(e) }}
      onChange={(e) => {
        const p = parseDecimal(e.target.value)
        if (!p) return
        if (max !== undefined && p.value !== null && p.value > max) { setText(null); onValue(max); return }
        setText(p.text); onValue(p.value)
      }}
      onBlur={(e) => { if (text !== null && text !== '' && Number(text) === 0) onZero?.(); setText(null); onBlur?.(e) }} />
  )
}
