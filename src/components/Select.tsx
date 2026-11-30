import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'

export interface Opt<T extends string | number> { value: T; label: string; sub?: string }

interface Props<T extends string | number> {
  value: T
  onChange: (v: T) => void
  options: Opt<T>[]
  placeholder?: string
  className?: string
  /** แผงตัวเลือกจะกว้างเท่าปุ่มหรืออย่างน้อย minWidth */
  minWidth?: number
  disabled?: boolean
}

/** ตัวเลือกแบบ dropdown ที่ออกแบบเอง (แทน <select>) — เปิดเป็นแผงลอย ไม่ถูกตารางบัง */
export default function Select<T extends string | number>({ value, onChange, options, placeholder = 'เลือก', className = '', minWidth = 180, disabled }: Props<T>) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const cur = options.find((o) => o.value === value)

  const place = () => {
    const r = btn.current?.getBoundingClientRect(); if (!r) return
    const width = Math.max(r.width, minWidth)
    const room = window.innerHeight - r.bottom
    const need = Math.min(options.length * 42 + 12, 320)
    const up = room < need && r.top > room
    setPos({ left: Math.min(r.left, window.innerWidth - width - 8), top: up ? r.top - 6 : r.bottom + 6, width, up })
  }
  useLayoutEffect(() => { if (open) place() }, [open])
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => { if (!btn.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    const close = (e: Event) => { if (!pop.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key)
    window.addEventListener('resize', close); window.addEventListener('scroll', close, true)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); window.removeEventListener('resize', close); window.removeEventListener('scroll', close, true) }
  }, [open])

  return (
    <>
      <button ref={btn} type="button" disabled={disabled} className={'dd-btn ' + className + (open ? ' open' : '')} onClick={() => setOpen(!open)} aria-haspopup="listbox" aria-expanded={open}>
        <span className={'dd-val' + (cur ? '' : ' ph')}>{cur ? cur.label : placeholder}</span>
        <Icon name="chevron" size={16} className="dd-chev" />
      </button>
      {open && pos && createPortal(
        <div ref={pop} className={'dd-pop' + (pos.up ? ' up' : '')} role="listbox" style={{ left: pos.left, top: pos.top, width: pos.width }}>
          {options.map((o) => (
            <button type="button" key={String(o.value)} role="option" aria-selected={o.value === value} className={'dd-opt' + (o.value === value ? ' on' : '')} onClick={() => { onChange(o.value); setOpen(false) }}>
              <span><b>{o.label}</b>{o.sub && <small>{o.sub}</small>}</span>
              {o.value === value && <Icon name="check" size={15} />}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  )
}
