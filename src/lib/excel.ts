import { tr } from '../i18n/core'
/* ส่งออก/นำเข้า Excel (.xlsx) — ความกว้างคอลัมน์พอดีเนื้อหา หัวตารางมีสี ตรึงแถวหัว มีตัวกรอง
   โหลด exceljs เมื่อใช้งานจริงเท่านั้น (dynamic import) เพื่อไม่ให้แอปหนักตอนเปิด */

export type CellValue = string | number | null
export interface Col { header: string; fmt?: 'text' | 'int' | 'qty' | 'money' | 'date'; min?: number }
export interface Sheet { name: string; cols: Col[]; rows: CellValue[][] }

const FMT: Record<string, string> = { int: '#,##0', qty: '#,##0.##', money: '#,##0.00' }

/** ความกว้างตัวอักษรโดยประมาณ: สระ/วรรณยุกต์ไทยที่ซ้อนอยู่ไม่กินที่ */
const textWidth = (v: CellValue) => {
  const s = v === null ? '' : String(v)
  let w = 0
  for (const ch of s) {
    const c = ch.codePointAt(0)!
    if (c === 0x0e31 || (c >= 0x0e34 && c <= 0x0e3a) || (c >= 0x0e47 && c <= 0x0e4e)) continue
    w += c > 0x2e80 ? 2 : 1
  }
  return w
}

/** ตั้งชื่อไฟล์ให้บอกชัดว่าเป็นอะไร: Barcheck_<ชนิด>_<รายละเอียด>.xlsx */
export const fileName = (kind: string, ...parts: (string | undefined)[]) =>
  ['Barcheck', kind, ...parts.filter(Boolean)].join('_').replace(/[\\/:*?"<>|]/g, '-') + '.xlsx'

export async function exportXlsx(file: string, sheets: Sheet[]) {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Barcheck · KATATHANI'
  wb.created = new Date()

  for (const sh of sheets) {
    const ws = wb.addWorksheet(tr(sh.name).slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] })
    ws.columns = sh.cols.map((c, i) => {
      const body = sh.rows.reduce((m, r) => Math.max(m, c.fmt === 'money' ? textWidth(Number(r[i] ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2 })) : textWidth(r[i])), 0)
      const width = Math.min(60, Math.max(c.min ?? 8, Math.ceil(Math.max(textWidth(tr(c.header)) + 4, body + 3) * 1.08)))
      return { header: tr(c.header), key: 'c' + i, width }
    })
    sh.rows.forEach((r) => ws.addRow(r))

    // หัวตาราง
    const head = ws.getRow(1)
    head.height = 26
    head.eachCell((cell) => {
      cell.font = { name: 'Tahoma', bold: true, size: 11, color: { argb: 'FFFFFDF8' } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF883832' } }
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
      cell.border = { bottom: { style: 'medium', color: { argb: 'FFF7981D' } } }
    })
    // เนื้อหา
    sh.cols.forEach((c, i) => {
      const col = ws.getColumn(i + 1)
      col.alignment = { vertical: 'middle', horizontal: c.fmt && c.fmt !== 'text' && c.fmt !== 'date' ? 'right' : 'left' }
      if (c.fmt && FMT[c.fmt]) col.numFmt = FMT[c.fmt]
    })
    ws.eachRow((row, n) => {
      if (n === 1) return
      row.height = 20
      row.eachCell((cell) => {
        cell.font = { name: 'Tahoma', size: 11 }
        cell.border = { bottom: { style: 'thin', color: { argb: 'FFE3D7C3' } } }
        if (n % 2 === 0) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFBF6ED' } }
      })
    })
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sh.cols.length } }
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
  }

  const buf = await wb.xlsx.writeBuffer()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  a.download = file
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

/** อ่านแถวจากไฟล์ .xlsx (ชีตแรก) — คืนค่าเป็นข้อความ/ตัวเลขล้วน */
export async function readXlsx(file: File): Promise<CellValue[][]> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const ws = wb.worksheets[0]
  const out: CellValue[][] = []
  ws.eachRow((row) => {
    const cells: CellValue[] = []
    for (let i = 1; i <= row.cellCount; i++) {
      const v = row.getCell(i).value
      cells.push(v === null || v === undefined ? null : typeof v === 'object' ? String((v as { text?: string; result?: unknown }).text ?? (v as { result?: unknown }).result ?? '') : (v as string | number))
    }
    out.push(cells)
  })
  return out
}
