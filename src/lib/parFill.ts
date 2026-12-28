import { PRODUCE_PAR } from './produceTemplate'
import { formFor, isPcs, type ReportData, type ReportRow } from './reportTemplate'
import { supabase } from './supabase'
import { round2 } from './util'
import type { Item, Requisition } from '../types'

/* ---------- จับคู่ชื่อสินค้าในคลัง กับชื่อรายการใน BAR REPORT ---------- */
const GENERIC = new Set(['BS', 'BEER', 'SMALL', 'LARGE', 'ML', 'EACH', 'WATER', 'SOFT', 'DRINK', 'THE', 'BTL', 'CAN', 'BOTTLE', 'OZ'])
const tokens = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').split(' ').filter((t) => t.length >= 2 && !/^\d+$/.test(t) && !/^\d+ML$/.test(t))
export function suggest(name: string, pars: { name: string }[]): string {
  const t = tokens(name); let best = ''; let bestScore = 0
  for (const p of pars) {
    const pt = tokens(p.name)
    // ขวดกับกระป๋องเป็นคนละรายการ
    if ((t.includes('CAN') && pt.includes('BTL') && !pt.includes('CAN')) || (t.includes('BTL') && pt.includes('CAN') && !pt.includes('BTL'))) continue
    const strong = pt.filter((x) => !GENERIC.has(x) && t.includes(x)).length
    if (!strong) continue
    const score = strong * 2 + pt.filter((x) => (x === 'BTL' || x === 'CAN') && t.includes(x)).length
    if (score > bestScore) { best = p.name; bestScore = score }
  }
  return best
}

export interface ParLine {
  key: string
  label: string
  /** มีอยู่ในบาร์ / เป้าหมาย (หน่วยเดียวกับใบเบิก) */
  have: number; target: number; need: number
  /** วันที่ของยอดนับที่ใช้คำนวณ */
  countDate: string
  /** สินค้าในคลังที่เบิกได้ — ผลไม้ตรงรหัสมีตัวเดียว เครื่องดื่มจับคู่จากชื่อ (ให้ผู้ใช้ตรวจ) */
  codes: string[]
  byName: boolean
}
export interface ParResult { lines: ParLine[]; uncounted: number; hasPar: boolean }

const ozOf = (b: number | null | undefined, o: number | null | undefined, size: number) => (b || 0) * size + (o || 0)

/** รายการที่ต่ำกว่า Par ของบาร์ ณ วันที่เลือก (หักใบเบิกที่ส่งหลังการนับครั้งล่าสุดแล้ว) */
export async function loadParLines(barId: string, barName: string, date: string, items: Item[]): Promise<ParResult> {
  const last = (t: string) => supabase.from(t).select('*').eq('bar_id', barId).lte('report_date', date).order('report_date', { ascending: false }).limit(14)
  const [prod, drink, req] = await Promise.all([
    last('produce_reports'), last('bar_reports'),
    supabase.from('requisitions').select('*').eq('bar_id', barId).lte('req_date', date).order('created_at', { ascending: false }).limit(500),
  ])
  const reqs = (req.data as Requisition[]) || []
  /** ยอดที่เบิกเข้าไปแล้วหลังการนับ */
  const sentAfter = (codes: string[], countDate: string, savedAt: string) =>
    reqs.filter((r) => codes.includes(r.item_code) && r.req_date >= countDate && r.created_at > savedAt).reduce((s, r) => s + r.qty, 0)
  const savedAt = (r: any): string => r.updated_at || r.created_at || ''
  const active = items.filter((i) => i.active)
  const lines: ParLine[] = []
  let uncounted = 0

  const par = PRODUCE_PAR[barId] || {}
  Object.entries(par).forEach(([code, target]) => {
    const it = active.find((i) => i.code === code); if (!it) return
    const rep = ((prod.data as any[]) || []).find((r) => r.rows?.[code]?.cl != null)
    if (!rep) { uncounted++; return }
    const have = round2(rep.rows[code].cl + sentAfter([code], rep.report_date, savedAt(rep)))
    if (have < target) lines.push({ key: code, label: it.name, have, target, need: round2(target - have), countDate: rep.report_date, codes: [code], byName: false })
  })

  const form = formFor({ name: barName })
  if (form.par) {
    const all = form.groups.flatMap((g) => g.items)
    const names = all.filter(([, , p]) => p?.max != null).map(([name]) => ({ name }))
    const matched = new Map<string, string[]>()
    active.forEach((i) => { const n = suggest(i.name, names); if (n) matched.set(n, [...(matched.get(n) || []), i.code]) })
    all.forEach(([name, size, p]) => {
      if (p?.max == null || p.min == null) return
      const rep = ((drink.data as any[]) || []).find((r) => { const x: ReportRow | undefined = (r.rows as ReportData)?.[name]; return !!x && (x.cb != null || x.co != null) })
      if (!rep) { uncounted++; return }
      const x: ReportRow = rep.rows[name]
      const codes = matched.get(name) || []
      const sent = sentAfter(codes, rep.report_date, savedAt(rep))
      const oz = ozOf(x.cb, x.co, size) + sent * (isPcs(size) ? 1 : size)
      // Min เป็น oz (หรือชิ้น) · Max เป็นขวด (หรือชิ้น)
      if (oz >= p.min) return
      const have = round2(isPcs(size) ? oz : oz / size)
      lines.push({ key: name, label: name, have, target: p.max, need: Math.max(1, Math.floor(p.max - have)), countDate: rep.report_date, codes, byName: true })
    })
  }
  return { lines, uncounted, hasPar: form.par || Object.keys(par).length > 0 }
}
