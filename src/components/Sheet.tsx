import { useEffect, type ReactNode } from 'react'
import Icon from './Icon'

/** แผงเลื่อนขึ้นจากด้านล่าง (bottom sheet) สำหรับมือถือ — แตะพื้นหลังหรือกด Esc เพื่อปิด */
export default function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    document.body.classList.add('no-scroll')
    return () => { document.removeEventListener('keydown', key); document.body.classList.remove('no-scroll') }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="sheet-bg" onMouseDown={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="sheet-grab" aria-hidden />
        <div className="sheet-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose} aria-label="ปิด"><Icon name="x" size={20} /></button></div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  )
}
