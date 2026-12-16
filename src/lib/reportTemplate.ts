/** รายการในแบบฟอร์ม BAR REPORT (REV 1.01.2020) ตามกระดาษ — [ชื่อรายการ, Size OZ] */
export interface ReportGroup { name: string; items: [string, number][] }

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
