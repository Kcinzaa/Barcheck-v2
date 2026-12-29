/**
 * รายงานทั้งใบเก็บเป็นแถวเดียว ถ้าสองเครื่องกรอกใบเดียวกัน ต้องไม่ทับช่องของอีกเครื่อง
 * ลำดับ: ของในหน้าจอ < ของที่บันทึกแล้วในฐานข้อมูล < แถวที่เครื่องนี้แก้เอง
 */
export function mergeRows<T>(local: Record<string, T>, remote: Record<string, T>, mine: Set<string>) {
  const out: Record<string, T> = { ...local, ...remote }
  mine.forEach((k) => { if (k in local) out[k] = local[k]; else delete out[k] })
  return out
}
