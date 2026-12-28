/** ผลเช็คสต็อกที่ส่งตอนเน็ตหลุด: เก็บไว้ในเครื่องแล้วส่งให้เองเมื่อเน็ตกลับมา */
import { supabase } from './supabase'
import type { Barcheck } from '../types'

export type CheckPayload = Omit<Barcheck, 'id' | 'created_by' | 'created_at'>
export interface Pending { id: string; user: string; at: string; rows: CheckPayload[]; error?: string }

const KEY = 'bc_outbox'
export const readOutbox = (): Pending[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] } }
const write = (l: Pending[]) => { localStorage.setItem(KEY, JSON.stringify(l)); window.dispatchEvent(new Event('bc-outbox')) }

export const isNetworkError = (message: string) => /failed to fetch|networkerror|load failed|network request/i.test(message)

export const queueChecks = (user: string, rows: CheckPayload[]) =>
  write([...readOutbox(), { id: crypto.randomUUID(), user, at: new Date().toISOString(), rows }])
export const dropPending = (id: string) => write(readOutbox().filter((p) => p.id !== id))

export async function insertChecks(rows: CheckPayload[]) {
  let { error } = await supabase.from('barchecks').insert(rows)
  let lostReason = false
  if (error && /spoil_reason/i.test(error.message)) {
    // ฐานข้อมูลยังไม่มีคอลัมน์เหตุผล — บันทึกผลเช็คแบบเดิมไปก่อน
    error = (await supabase.from('barchecks').insert(rows.map(({ spoil_reason: _, ...x }) => x))).error
    lostReason = !error
  }
  return { error: error as { message: string } | null, lostReason }
}

let busy = false
/** ส่งรายการค้างของผู้ใช้คนนี้ (ของคนอื่นรอจนเจ้าของเข้าระบบ) — คืนจำนวนชุดที่ส่งสำเร็จ */
export async function flushOutbox(user: string): Promise<number> {
  if (busy || !navigator.onLine) return 0
  busy = true
  let sent = 0
  try {
    for (const p of readOutbox().filter((x) => x.user === user)) {
      const { error } = await insertChecks(p.rows)
      if (!error) { dropPending(p.id); sent++ }
      else if (!isNetworkError(error.message)) write(readOutbox().map((x) => (x.id === p.id ? { ...x, error: error.message } : x)))
    }
  } finally { busy = false }
  if (sent) window.dispatchEvent(new Event('bc-refresh'))
  return sent
}
