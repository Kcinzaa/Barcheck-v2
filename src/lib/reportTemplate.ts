import { COCONUT_TEMPLATE } from './coconutTemplate'
import { overridesOf } from './par'

/** Max = จำนวนสูงสุดที่ควรมีในบาร์ (ขวด/ชิ้น) · Min = ต่ำสุดก่อนต้องเบิก (oz สำหรับของที่มี Size, ชิ้นสำหรับเบียร์/น้ำอัดลม) */
export interface ItemPar { max?: number; min?: number }
/** รายการในแบบฟอร์ม BAR REPORT (REV 1.01.2020) ตามกระดาษ — [ชื่อรายการ, Size OZ, Max/Min] */
export type ReportItem = [string, number, ItemPar?]
export interface ReportGroup { name: string; items: ReportItem[] }

/** แบบฟอร์มมาตรฐาน (บาร์ทั่วไป) */
export const REPORT_TEMPLATE: ReportGroup[] = [
  { name: 'LIQUEUR', items: [['PHONIX CREME DE BANANA', 23], ['PHONIX ORANGE CURACAO', 23], ['PHONIX STRAWBERY', 23], ['PHONIX TRIPPLE SEC', 23], ['PHONIX BLUE', 23]] },
  { name: 'PORT CHERR', items: [['BRISTOL CREAM', 25], ['TAYLOR\'S', 25], ['TRIO PEPE', 25]] },
  { name: 'RUM', items: [['BACARDI LIGHT', 25], ['DARK RUM', 25], ['RUM UNCLE TOM RED', 23], ['RUM BARTON', 23], ['RUM PHRAYA', 23], ['RUM CHALONG BAY THAI', 23], ['RUM CAPTAIN MORGAN', 25], ['RUM CACHACA CANARIO', 23], ['BACARDI CARTO ORO', 23], ['PHRAYA ELEMENT RUM', 23], ['PHRAYA GOLD RUM', 23]] },
  { name: 'SCOTCH WHISKY', items: [['CHIVAS REGAL', 23], ['GLENFIDDICH', 23], ['JOHN JAMESON', 23], ['JW. BLACK', 23], ['JW. RED', 23], ['JW. BLUE', 23], ['FAMOUS GROUSE', 23], ['GLENMORANGIE', 23], ['BALLANTINE\'S', 23], ['GLENLIVET', 25], ['BALLANTINE 17 YRS.', 23], ['MACALLAN', 23]] },
  { name: 'TEQUILA / EA', items: [['CALVADOS', 23], ['LIMONCELLO EXTRA', 23], ['GRAPPA BIANCA', 23], ['TEQUILA UNCLE JANGO', 23], ['TEQUILA MATADOR', 23], ['TEQUILA SIERRA', 23], ['SANGRIA COCKTAIL(G.)', 8]] },
  { name: 'THAI WHISKY', items: [['MAEKHONG', 23], ['SANG SOM', 23]] },
  { name: 'VODKA', items: [['ABSOLUT', 23], ['VODKA UNCLE TOM', 23], ['VODKA BARTON', 23], ['SMIRNOFF', 23], ['VODKA BELVEDERE', 23], ['VODKA CIROC', 23]] },
]

/** ค่าที่กรอกต่อ 1 รายการ: Open(btl,oz) / Daily Store / Transfer In / Transfer Out / SALE(oz) / Closed(btl,oz) / Remark */
export interface ReportRow { ob?: number | null; oo?: number | null; ds?: number | null; ti?: number | null; to?: number | null; sale?: number | null; cb?: number | null; co?: number | null; rm?: string }
export type ReportData = Record<string, ReportRow>

/** ของที่นับเป็นชิ้น (เบียร์ น้ำอัดลม กาแฟ) ใช้ Size = 1 และไม่มีช่อง oz */
export const isPcs = (size: number) => size <= 1

export interface ReportForm { groups: ReportGroup[]; /** มีคอลัมน์ Max / Min และการแจ้งเตือนของใกล้หมด */ par: boolean; title: string }

/** เลือกแบบฟอร์มตามบาร์ — Coconut Bar ใช้แบบฟอร์มเต็ม (167 รายการ) บาร์อื่นใช้แบบเดิม */
export function baseForm(bar?: { name: string }): ReportForm {
  if (bar && /coconut/i.test(bar.name)) return { groups: COCONUT_TEMPLATE, par: true, title: 'BAR REPORT' }
  return { groups: REPORT_TEMPLATE, par: false, title: 'BAR REPORT' }
}

/** แบบฟอร์มพร้อม Max/Min ที่แอดมินแก้ไว้ */
export function formFor(bar?: { id: string; name: string }): ReportForm {
  const form = baseForm(bar)
  if (!bar || !form.par) return form
  const over = overridesOf(bar.id, 'report')
  if (!over.size) return form
  return {
    ...form,
    groups: form.groups.map((g) => ({ ...g, items: g.items.map(([name, size, p]): ReportItem => {
      const o = over.get(name)
      return o ? [name, size, { max: o.max === null ? undefined : Number(o.max), min: o.min === null ? undefined : Number(o.min) }] : [name, size, p]
    }) })),
  }
}
