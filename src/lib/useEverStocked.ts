import { useEffect, useState } from 'react'
import { fetchRows } from './fetchAll'
import { supabase } from './supabase'

/* รหัสสินค้าที่เคยมีการเคลื่อนไหวในคลัง (รับ/ตัด/ปรับ หรือถูกเบิก) — โหลดครั้งแรกทั้งหมด ครั้งต่อไปเฉพาะของใหม่ */
const seen = new Set<string>()
let since = ''

async function load() {
  const started = new Date(Date.now() - 10 * 60000).toISOString() // เผื่อนาฬิกาเครื่องคลาด
  const read = (table: string) => fetchRows<{ item_code: string }>(() => {
    const q = supabase.from(table).select('item_code').order('created_at').order('id')
    return since ? q.gte('created_at', since) : q
  })
  const results = await Promise.all([read('stock_movements'), read('requisitions')])
  results.forEach((r) => r.data?.forEach((x) => seen.add(x.item_code)))
  if (results.every((r) => !r.error)) since = started
}

export function useEverStocked(enabled: boolean, tick: unknown): ReadonlySet<string> {
  const [codes, setCodes] = useState<ReadonlySet<string>>(() => new Set(seen))
  useEffect(() => {
    if (!enabled) return
    let live = true
    load().then(() => { if (live) setCodes((c) => (c.size === seen.size ? c : new Set(seen))) })
    return () => { live = false }
  }, [enabled, tick])
  return codes
}
