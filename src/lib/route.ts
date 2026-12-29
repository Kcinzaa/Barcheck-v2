import { useEffect, useState } from 'react'

/** หน้าที่เปิดอยู่บันทึกไว้ใน URL (#dashboard ฯลฯ) ปุ่มย้อนกลับ บุ๊กมาร์ก และการส่งลิงก์จึงใช้ได้ */
const read = () => window.location.hash.slice(1)

export function useHashPage() {
  const [page, setPage] = useState(read)
  useEffect(() => {
    const sync = () => setPage(read())
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  return page
}

/** ให้ URL ตรงกับหน้าที่แสดงจริง (เปิดครั้งแรก หรือไม่มีสิทธิ์หน้าใน URL) โดยไม่เพิ่มประวัติ และจำหน้าล่าสุดไว้ */
export function SyncRoute({ page, uid }: { page: string; uid: string }) {
  useEffect(() => {
    if (read() !== page) window.history.replaceState(null, '', '#' + page)
    try { window.localStorage.setItem('bc_page_' + uid, page) } catch { /* ignore */ }
  }, [page, uid])
  return null
}

/** ออกจากระบบแล้วคนถัดไปบนเครื่องเดียวกันต้องเริ่มที่หน้าของตัวเอง */
export const clearRoute = () => window.history.replaceState(null, '', window.location.pathname + window.location.search)
