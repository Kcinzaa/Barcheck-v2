import { tr } from '../i18n/core'
import { useEffect, useState } from 'react'
import Icon from './Icon'
import { toast } from './Toast'
import { dropPending, flushOutbox, readOutbox } from '../lib/outbox'

/** แถบบอกสถานะ: เน็ตหลุด / มีผลเช็คค้างส่ง / ส่งไม่ผ่าน */
export default function NetBar({ user }: { user: string }) {
  const [online, setOnline] = useState(navigator.onLine)
  const [list, setList] = useState(readOutbox)

  useEffect(() => {
    const flush = () => { flushOutbox(user).then((n) => { if (n) toast(`ส่งผลเช็คที่ค้างไว้แล้ว ${n} ชุด`) }) }
    const net = () => { setOnline(navigator.onLine); flush() }
    const box = () => setList(readOutbox())
    window.addEventListener('online', net); window.addEventListener('offline', net); window.addEventListener('bc-outbox', box)
    const t = setInterval(flush, 60000)
    flush()
    return () => { window.removeEventListener('online', net); window.removeEventListener('offline', net); window.removeEventListener('bc-outbox', box); clearInterval(t) }
  }, [user])

  const mine = list.filter((p) => p.user === user)
  const failed = mine.filter((p) => p.error)
  if (online && !mine.length) return null
  return (
    <div className="net-bar no-print" role="status">
      <Icon name="alert" size={16} />
      <span>
        {!online && 'เน็ตหลุด — ดูข้อมูลล่าสุดและส่งผลเช็คสต็อกได้ ส่วนการเบิกของต้องรอเน็ต'}
        {mine.length - failed.length > 0 && ` · ผลเช็ครอส่ง ${mine.length - failed.length} ชุด`}
      </span>
      {failed.map((p) => (
        <span key={p.id} className="net-fail">
          ส่งไม่ได้ ({p.rows[0]?.check_date}, {p.rows.length} รายการ): {p.error}
          <button className="link" onClick={() => { if (confirm(tr('ลบผลเช็คชุดนี้ทิ้ง? ข้อมูลที่นับจะหายและต้องนับใหม่'))) dropPending(p.id) }}>ลบทิ้ง</button>
        </span>
      ))}
    </div>
  )
}
