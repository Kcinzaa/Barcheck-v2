/** SOH Control: ยอดคงเหลือทางบัญชีของบาร์ จากรายงานฝ่ายบัญชี (1 แถว = 1 สินค้า) */
export interface SohRow { c: string; n: string; g: string; q: number; u: string; p: number; t: number }
export interface SohReport { id?: string; bar_id: string; report_date: string; rows: SohRow[]; imported_by?: string; created_at?: string }

type Cell = string | number | null | undefined
const num = (v: Cell) => Number(String(v ?? '').replace(/,/g, '')) || 0
const round2 = (n: number) => Math.round(n * 100) / 100

export function parseSoh(table: Cell[][]): SohRow[] {
  // หัวคอลัมน์ภาษาไทยจากไฟล์ที่ส่งออกจากระบบ ใช้ได้เหมือนหัวภาษาอังกฤษ
  const alias: Record<string, string> = { รหัสสินค้า: 'articleno', ชื่อสินค้า: 'article', หมวดสินค้า: 'itemgroup', คงเหลือ: 'actsoh', หน่วยหลัก: 'baseunit', 'ราคา/หน่วย': 'unitprice', รวม: 'total' }
  const norm = (v: Cell) => alias[String(v ?? '').trim()] ?? String(v ?? '').toLowerCase().replace(/[^a-z]/g, '')
  const at = table.findIndex((r) => r.some((v) => norm(v) === 'articleno') && r.some((v) => norm(v) === 'actsoh'))
  if (at < 0) throw new Error('ไม่พบหัวคอลัมน์ Article No. และ ACT SOH ในไฟล์')
  const head = table[at].map(norm)
  const col = (name: string) => head.indexOf(name)
  const [c, n, g, q, u, p, t] = ['articleno', 'article', 'itemgroup', 'actsoh', 'baseunit', 'unitprice', 'total'].map(col)
  return table.slice(at + 1).filter((r) => r[c] && r[n]).map((r) => ({
    c: String(r[c]).trim(), n: String(r[n]).trim(), g: String(r[g] ?? '').trim() || 'อื่นๆ',
    q: num(r[q]), u: String(r[u] ?? '').trim(), p: num(r[p]),
    t: r[t] === null || r[t] === undefined || r[t] === '' ? round2(num(r[q]) * num(r[p])) : num(r[t]),
  }))
}

export function summarizeSoh(rows: SohRow[]) {
  const sum = (list: SohRow[]) => round2(list.reduce((s, r) => s + r.t, 0))
  const negative = rows.filter((r) => r.q < 0).sort((a, b) => a.t - b.t)
  const byGroup = new Map<string, number>()
  rows.forEach((r) => byGroup.set(r.g, (byGroup.get(r.g) || 0) + r.t))
  return {
    total: sum(rows), negative, negativeValue: sum(negative),
    have: rows.filter((r) => r.q > 0).length, zero: rows.filter((r) => r.q === 0).length,
    groups: [...byGroup].map(([name, value]) => ({ name, value: round2(value) })).filter((x) => x.value !== 0).sort((a, b) => b.value - a.value),
  }
}
