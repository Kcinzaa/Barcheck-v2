import { useEffect, useRef, useState } from 'react'
import type { Bar } from '../types'
import Icon from './Icon'

/** ตัวเลือกบาร์แบบแผงปุ่ม (แทน <select> ของเบราว์เซอร์) */
export default function BarSelect({ bars, value, onChange }: { bars: Bar[]; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const cur = bars.find((b) => b.id === value)

  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [open])

  return (
    <div className="bsel" ref={ref}>
      <button className={'bsel-btn' + (open ? ' open' : '')} onClick={() => setOpen(!open)} aria-haspopup="listbox" aria-expanded={open}>
        <span className="chip-ico"><Icon name="pin" size={15} /></span>
        <span className="bsel-cur"><small>{cur?.code || 'เลือกบาร์'}</small><b>{cur?.name || '—'}</b></span>
        <Icon name="chevron" size={17} className="bsel-chev" />
      </button>
      {open && (
        <div className="bsel-pop" role="listbox">
          <div className="bsel-title">เลือกบาร์</div>
          <div className="bsel-grid">
            {bars.map((b) => (
              <button key={b.id} role="option" aria-selected={b.id === value} className={b.id === value ? 'on' : ''} onClick={() => { onChange(b.id); setOpen(false) }}>
                <small>{b.code}</small><b>{b.name}</b>
                {b.id === value && <Icon name="check" size={14} className="bsel-tick" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
