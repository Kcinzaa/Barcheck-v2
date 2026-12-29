/** Par ที่แอดมินแก้ในแอป (ตาราง par_settings) ทับค่าเริ่มต้นที่อยู่ในโค้ด */
import { fetchRows } from './fetchAll'
import { PRODUCE_PAR } from './produceTemplate'
import { supabase } from './supabase'

export interface ParSetting { id?: string; bar_id: string; kind: 'produce' | 'report'; item_key: string; max: number | null; min: number | null }

let saved: ParSetting[] = []
export let parTableMissing = false

export async function loadPars(): Promise<ParSetting[]> {
  const { data, error } = await fetchRows<ParSetting>(() => supabase.from('par_settings').select('*').order('id'))
  // โหลดไม่สำเร็จ: ใช้ค่าเดิมต่อ ไม่ย้อนกลับเป็นค่าตั้งต้น
  parTableMissing = !!error && /does not exist/i.test(error.message)
  if (!error) saved = data || []
  return saved
}

export const overridesOf = (barId: string, kind: ParSetting['kind']) => new Map(saved.filter((p) => p.bar_id === barId && p.kind === kind).map((p) => [p.item_key, p]))

/** Par ผลไม้/วัตถุดิบสดของบาร์ (รหัสสินค้า → จำนวน) */
export function producePar(barId: string): Record<string, number> {
  const out: Record<string, number> = { ...(PRODUCE_PAR[barId] || {}) }
  overridesOf(barId, 'produce').forEach((p, code) => { if (p.max === null) delete out[code]; else out[code] = Number(p.max) })
  return out
}
