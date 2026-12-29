import { getLang } from '../i18n/core'
import { useEffect, useRef, useState } from 'react'
import Icon from './Icon'
import { shiftDate, thaiDate } from '../lib/util'

const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม']
const DOW = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส']
const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`

/** ปฏิทินเลือกวันที่ (ธีมของระบบ, พ.ศ., ห้ามเลือกวันหลัง max) */
export default function DatePicker({ value, max, onChange }: { value: string; max: string; onChange: (d: string) => void }) {
  const [open, setOpen] = useState(false)
  const [y, setY] = useState(+value.slice(0, 4))
  const [m, setM] = useState(+value.slice(5, 7) - 1)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => { if (open) { setY(+value.slice(0, 4)); setM(+value.slice(5, 7) - 1) } }, [open, value])
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [open])

  const first = new Date(Date.UTC(y, m, 1)).getUTCDay()
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  const step = (d: number) => { const t = new Date(Date.UTC(y, m + d, 1)); setY(t.getUTCFullYear()); setM(t.getUTCMonth()) }
  const maxY = +max.slice(0, 4), maxM = +max.slice(5, 7) - 1
  const atMax = y > maxY || (y === maxY && m >= maxM)
  const pick = (d: string) => { onChange(d); setOpen(false) }

  return (
    <div className="dp" ref={box}>
      <button type="button" className="dp-trigger" onClick={() => setOpen((o) => !o)} aria-haspopup="dialog" aria-expanded={open} aria-label="เลือกวันที่">
        <Icon name="calendar" size={15} /> <span>{thaiDate(value)}</span>
      </button>
      {open && (
        <div className="dp-pop" role="dialog" aria-label="เลือกวันที่">
          <div className="dp-head">
            <button type="button" onClick={() => step(-1)} aria-label="เดือนก่อนหน้า"><Icon name="left" size={16} /></button>
            <b>{MONTHS[m]} {getLang() === 'en' ? y : y + 543}</b>
            <button type="button" onClick={() => step(1)} disabled={atMax} aria-label="เดือนถัดไป"><Icon name="right" size={16} /></button>
          </div>
          <div className="dp-grid dp-dow">{DOW.map((d) => <span key={d}>{d}</span>)}</div>
          <div className="dp-grid">
            {cells.map((d, i) => {
              if (d === null) return <span key={'e' + i} />
              const s = iso(y, m, d)
              return (
                <button type="button" key={s} disabled={s > max} onClick={() => pick(s)}
                  className={'dp-day' + (s === value ? ' sel' : '') + (s === max ? ' today' : '')}>{d}</button>
              )
            })}
          </div>
          <div className="dp-foot">
            <button type="button" onClick={() => pick(max)} disabled={value === max}>วันนี้</button>
            <button type="button" onClick={() => pick(shiftDate(max, -1))} disabled={value === shiftDate(max, -1)}>เมื่อวาน</button>
          </div>
        </div>
      )}
    </div>
  )
}
