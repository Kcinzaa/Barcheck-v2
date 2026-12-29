import { useEffect, useState } from 'react'
import Icon, { type IconName } from './Icon'
import { useApp } from '../lib/data'
import type { PageId } from '../lib/nav'
import { supabase } from '../lib/supabase'
import { todayBkk } from '../lib/util'
import { lowStock } from '../lib/stockLevel'
import { useEverStocked } from '../lib/useEverStocked'
import type { Barcheck, TransferBook } from '../types'

interface Alert { key: string; icon: IconName; text: string; page: PageId; barId?: string }

/** กระดิ่งแจ้งเตือนบนแถบหัว — โหลดใหม่เมื่อมีการบันทึก (tick) ทุก 5 นาที และตอนกดเปิด */
export default function Alerts({ barId, tick, onGo }: { barId: string; tick: number; onGo: (page: PageId, barId?: string) => void }) {
  const { profile, bars, items } = useApp()
  const [open, setOpen] = useState(false)
  const [list, setList] = useState<Alert[]>([])
  const [beat, setBeat] = useState(0)
  const role = profile?.role
  const staffBar = profile?.bar_id || barId
  const everStocked = useEverStocked(!!role && role !== 'staff', `${tick}:${beat}`)

  useEffect(() => { const t = setInterval(() => setBeat((b) => b + 1), 300000); return () => clearInterval(t) }, [])
  useEffect(() => {
    if (!role) return
    let live = true
    const today = todayBkk()
    Promise.all([
      supabase.from('transfer_books').select('*').eq('status', 'booked').order('book_date').limit(200),
      supabase.from('barchecks').select('*').eq('check_date', today),
    ]).then(([b, c]: any[]) => {
      if (!live) return
      const books: TransferBook[] = b.data || [], checks: Barcheck[] = c.data || []
      const name = (id: string) => bars.find((x) => x.id === id)?.name || id
      const out: Alert[] = []
      const mine = role === 'staff' ? books.filter((x) => x.bar_id === staffBar) : books
      ;[...new Set(mine.map((x) => x.bar_id))].forEach((id) => out.push({ key: 'bk' + id, icon: 'clock', text: `${name(id)}: ใบ Book ค้างเซ็นรับ ${mine.filter((x) => x.bar_id === id).length} ใบ`, page: 'report', barId: id }))
      if (role === 'staff') {
        if (staffBar && !checks.some((x) => x.bar_id === staffBar)) out.push({ key: 'chk', icon: 'clipboard', text: `${name(staffBar)}: วันนี้ยังไม่ส่งเช็คสต็อก`, page: 'check', barId: staffBar })
      } else {
        const todo = bars.filter((x) => !checks.some((k) => k.bar_id === x.id)).length
        if (todo) out.push({ key: 'todo', icon: 'clipboard', text: `${todo} บาร์ยังไม่ส่งเช็คสต็อกวันนี้`, page: 'dashboard' })
        const diff = checks.filter((k) => k.phys_qty !== null && Math.abs(k.phys_qty - (k.open_qty + k.req_qty - k.spoil_qty - k.sale_qty)) > 0.005).length
        if (diff) out.push({ key: 'diff', icon: 'compare', text: `ยอดนับไม่ตรงวันนี้ ${diff} รายการ`, page: 'dashboard' })
        const { out: gone, low } = lowStock(items, everStocked)
        if (gone + low) out.push({ key: 'stk', icon: 'warehouse', text: `คลังกลาง: หมด ${gone} · ใกล้หมด ${low} รายการ`, page: 'stock' })
      }
      setList(out)
    })
    return () => { live = false }
  }, [role, staffBar, bars, items, tick, beat, everStocked])

  return (
    <div className="al">
      <button className="al-btn" onClick={() => { setOpen((v) => !v); setBeat((b) => b + 1) }} aria-label={`แจ้งเตือน ${list.length} เรื่อง`} aria-haspopup="menu" aria-expanded={open}>
        <Icon name="bell" size={20} />{list.length > 0 && <i>{list.length}</i>}
      </button>
      {open && (
        <>
          <div className="top-pop-bg" onClick={() => setOpen(false)} />
          <div className="top-pop al-pop" role="menu">
            <div className="top-pop-who"><b>แจ้งเตือน</b><span>{list.length ? `${list.length} เรื่องต้องตาม` : 'ไม่มีเรื่องค้าง'}</span></div>
            {list.map((a) => <button key={a.key} role="menuitem" onClick={() => { setOpen(false); onGo(a.page, a.barId) }}><Icon name={a.icon} size={17} />{a.text}</button>)}
          </div>
        </>
      )}
    </div>
  )
}
