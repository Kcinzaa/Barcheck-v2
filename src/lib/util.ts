import { locale } from '../i18n/core'
import type { Item } from '../types'

/** วันที่ปัจจุบันตามเวลาไทย (YYYY-MM-DD) */
export const todayBkk = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' })

/** เลื่อนวันที่ (YYYY-MM-DD) ไปข้างหน้า/หลัง n วัน */
export const shiftDate = (d: string, n: number) => {
  const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10)
}
export const thaiDate = (d: string) =>
  new Date(d + 'T12:00:00Z').toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export const money = (n: number) =>
  (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const round2 = (n: number) => Math.round(n * 100) / 100

export const sizeOf = (it: Item) => (it.size > 1 ? it.size : 1)

/** แปลงหน่วยย่อย → "ขวด + oz" สำหรับแสดงผล */
export function fmtQty(it: Item, base: number) {
  if (it.size <= 1) return String(round2(base))
  const neg = base < 0
  const a = Math.abs(base)
  const btl = Math.floor(a / it.size)
  const oz = round2(a % it.size)
  return `${neg ? '-' : ''}${btl}b ${oz}oz`
}

export interface Metrics {
  open: number; req: number; spoil: number; sale: number
  sysClose: number; close: number; variance: number
  rev: number; varValue: number; cogs: number; profit: number
}

/** คำนวณจากแถว barcheck (หน่วยย่อย) */
export function metrics(it: Item, r: { open_qty: number; req_qty: number; spoil_qty: number; sale_qty: number; phys_qty: number | null; close_qty: number }): Metrics {
  const sz = sizeOf(it)
  const sysClose = round2(r.open_qty + r.req_qty - r.spoil_qty - r.sale_qty)
  const close = r.phys_qty ?? sysClose
  const variance = round2(close - sysClose)
  const unitPrice = it.price / sz
  const unitCost = it.cost / sz
  const rev = round2(r.sale_qty * unitPrice)
  const cogs = round2(r.sale_qty * unitCost + r.spoil_qty * unitCost - variance * unitCost)
  return {
    open: r.open_qty, req: r.req_qty, spoil: r.spoil_qty, sale: r.sale_qty,
    sysClose, close, variance,
    rev, varValue: round2(variance * unitPrice), cogs, profit: round2(rev - cogs),
  }
}

/** พิมพ์เฉพาะส่วนที่เลือก (หน้าเดียวมีหลายส่วน) */
export function printSection(id: string) {
  const secs = [...document.querySelectorAll<HTMLElement>('.sec')]
  secs.forEach((s) => { if (s.dataset.sec !== id) s.classList.add('print-hide') })
  const done = () => { secs.forEach((s) => s.classList.remove('print-hide')); window.removeEventListener('afterprint', done) }
  window.addEventListener('afterprint', done)
  window.print()
}
