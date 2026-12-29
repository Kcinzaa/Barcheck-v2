import { useEffect, useState } from 'react'

/** เลขที่เพิ่มขึ้นเมื่อข้อมูลเปลี่ยน (บันทึกจากเครื่องนี้หรือเครื่องอื่น) ใส่ใน deps ของการโหลดข้อมูล */
export function useLive() {
  const [n, setN] = useState(0)
  useEffect(() => {
    const bump = () => setN((v) => v + 1)
    window.addEventListener('bc-refresh', bump)
    return () => window.removeEventListener('bc-refresh', bump)
  }, [])
  return n
}
