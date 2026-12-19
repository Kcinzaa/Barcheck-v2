import { exportXlsx, fileName } from './excel'
import { metrics, round2 } from './util'
import type { Barcheck, Item, Requisition } from '../types'

/** ส่งออก Excel: ผลเช็คสต็อก + ใบเบิก ของช่วงที่เลือก */
export function exportOverview(checks: Barcheck[], reqs: Requisition[], byCode: Map<string, Item>, barName: (id: string) => string, periodName: string, label: string) {
  const checkRows: (string | number | null)[][] = []
  checks.forEach((c) => {
    const it = byCode.get(c.item_code); if (!it) return
    const m = metrics(it, c)
    checkRows.push([c.check_date, barName(c.bar_id), it.code, it.name, it.unit, m.open, m.req, m.spoil, m.sale, m.sysClose, c.phys_qty === null ? 'ไม่ได้นับ' : m.close, m.variance, m.rev, m.cogs, m.profit, m.varValue])
  })
  const reqRows = reqs.map((r) => { const it = byCode.get(r.item_code); return [r.req_date, r.doc_no, barName(r.bar_id), r.item_code, it?.name || '', it?.unit || '', round2(r.qty), r.approver, r.issuer] })
  exportXlsx(fileName('สรุปยอดขายและสต็อก', periodName, label), [
    {
      name: 'ผลเช็คสต็อก',
      cols: [{ header: 'วันที่', fmt: 'date', min: 12 }, { header: 'บาร์', min: 18 }, { header: 'รหัสสินค้า', min: 12 }, { header: 'ชื่อสินค้า', min: 30 }, { header: 'หน่วย', min: 10 }, { header: 'ยอดเปิด', fmt: 'qty' }, { header: 'เบิกเข้า', fmt: 'qty' }, { header: 'เสีย/โอนออก', fmt: 'qty' }, { header: 'ขาย POS', fmt: 'qty' }, { header: 'คงเหลือในระบบ', fmt: 'qty' }, { header: 'ปิดจริง', fmt: 'qty' }, { header: 'ส่วนต่าง', fmt: 'qty' }, { header: 'ยอดขาย (฿)', fmt: 'money' }, { header: 'ต้นทุนขาย (฿)', fmt: 'money' }, { header: 'กำไรขั้นต้น (฿)', fmt: 'money' }, { header: 'มูลค่าส่วนต่าง (฿)', fmt: 'money' }],
      rows: checkRows,
    },
    {
      name: 'ใบเบิก',
      cols: [{ header: 'วันที่', fmt: 'date', min: 12 }, { header: 'เลขที่ใบเบิก', min: 22 }, { header: 'บาร์', min: 18 }, { header: 'รหัสสินค้า', min: 12 }, { header: 'ชื่อสินค้า', min: 30 }, { header: 'หน่วย', min: 10 }, { header: 'จำนวนเบิก', fmt: 'qty' }, { header: 'ผู้อนุมัติ', min: 14 }, { header: 'ผู้จ่ายของ', min: 14 }],
      rows: reqRows,
    },
  ])
}
