import { useState } from 'react'
import Icon from './Icon'
import { toast } from './Toast'
import { Modal } from './ui'
import { useApp } from '../lib/data'
import { exportXlsx, fileName, readXlsx, type CellValue } from '../lib/excel'
import { supabase } from '../lib/supabase'
import { round2, todayBkk } from '../lib/util'

const readCsv = (text: string) => text.replace(/^\ufeff/, '').split(/\r?\n/).filter(Boolean).map((l) => (l.match(/("([^"]|"")*"|[^,;\t]*)([,;\t]|$)/g) || []).map((c) => c.replace(/[,;\t]$/, '').replace(/^"|"$/g, '').replace(/""/g, '"')))

interface Found { counts: Map<string, number>; unknown: string[]; bad: string[] }

/** นำเข้ายอดนับคลังจาก Excel: ดาวน์โหลดใบนับ → กรอก "ยอดนับจริง" → นำเข้า → ดูรายการที่เปลี่ยนก่อนยืนยัน */
export default function CountImport() {
  const { items, reloadItems } = useApp()
  const [found, setFound] = useState<Found | null>(null)
  const [busy, setBusy] = useState(false)

  const sheet = () => exportXlsx(fileName('ใบนับคลัง', todayBkk()), [{
    name: 'ใบนับคลัง',
    cols: [{ header: 'รหัสสินค้า', min: 14 }, { header: 'หมวดหมู่', min: 16 }, { header: 'ชื่อสินค้า', min: 36 }, { header: 'หน่วย', min: 10 }, { header: 'ยอดในระบบ', fmt: 'qty' }, { header: 'ยอดนับจริง', fmt: 'qty', min: 14 }],
    rows: items.filter((i) => i.active).sort((a, b) => a.grp.localeCompare(b.grp) || a.name.localeCompare(b.name)).map((i) => [i.code, i.grp, i.name, i.unit, i.soh, null]),
  }])

  const read = async (f: File) => {
    try {
      const table: CellValue[][] = /\.xlsx$/i.test(f.name) ? await readXlsx(f) : readCsv(await f.text())
      const text = (c: CellValue | undefined) => String(c ?? '').trim()
      // หาแถวหัวตารางเอง เผื่อไฟล์ของผู้ใช้มีหัวกระดาษด้านบน
      const head = table.findIndex((r) => r.some((c) => /รหัส|^(item )?code$/i.test(text(c))))
      const names = head < 0 ? [] : Array.from(table[head], text)
      const codeCol = names.findIndex((n) => /รหัส|^(item )?code$/i.test(n))
      let qtyCol = names.findIndex((n) => /ยอดนับ|นับจริง|counted/i.test(n))
      if (qtyCol < 0) qtyCol = names.findIndex((n) => /สต็อกคงเหลือ|คงเหลือ|stock on hand|^balance$|^soh$|^qty$/i.test(n))
      if (codeCol < 0 || qtyCol < 0) return toast('ไม่พบคอลัมน์ "รหัสสินค้า" และ "ยอดนับจริง" ในไฟล์', true)
      const known = new Set(items.map((i) => i.code))
      const out: Found = { counts: new Map(), unknown: [], bad: [] }
      table.slice(head + 1).forEach((r) => {
        const code = text(r[codeCol]), raw = text(r[qtyCol]).replace(/,/g, '')
        if (!code || raw === '') return
        if (!known.has(code)) out.unknown.push(code)
        else if (!(Number(raw) >= 0)) out.bad.push(code)
        else out.counts.set(code, round2(Number(raw)))
      })
      if (!out.counts.size) return toast('ไม่พบยอดนับที่ใช้ได้ในไฟล์', true)
      await reloadItems()
      setFound(out)
    } catch (e) { toast('อ่านไฟล์ไม่ได้: ' + (e as Error).message, true) }
  }

  const changes = items.filter((i) => found?.counts.has(i.code) && round2(found.counts.get(i.code)! - i.soh) !== 0)
    .map((i) => ({ it: i, to: found!.counts.get(i.code)!, diff: round2(found!.counts.get(i.code)! - i.soh) }))

  const apply = async () => {
    setBusy(true)
    const { error } = await supabase.from('stock_movements').insert(changes.map((c) => ({ item_code: c.it.code, kind: 'adjust', qty: c.diff, note: 'นำเข้ายอดนับ ' + todayBkk() })))
    setBusy(false)
    if (error) return toast('บันทึกไม่สำเร็จ: ' + error.message, true)
    await reloadItems(); setFound(null)
    toast(`ปรับยอดคลัง ${changes.length} รายการแล้ว`)
  }

  return (
    <>
      <button className="btn btn-ghost" onClick={sheet}><Icon name="download" size={15} /> ใบนับคลัง</button>
      <label className="btn btn-ghost"><Icon name="upload" size={15} /> นำเข้ายอดนับ<input type="file" accept=".xlsx,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) read(f); e.target.value = '' }} /></label>
      {found && (
        <Modal title="ตรวจยอดนับก่อนบันทึก" onClose={() => setFound(null)}
          footer={<><button className="btn btn-ghost" onClick={() => setFound(null)}>ยกเลิก</button><button className="btn btn-primary" disabled={!changes.length || busy} onClick={apply}>{busy ? 'กำลังบันทึก...' : `ปรับยอด ${changes.length} รายการ`}</button></>}>
          <div className="muted small" style={{ marginBottom: 8 }}>อ่านได้ {found.counts.size} รายการ · ยอดเปลี่ยน {changes.length} รายการ · ช่องที่เว้นว่างไม่ถูกแก้</div>
          {found.unknown.length > 0 && <div className="date-lock warn">ไม่พบรหัสในระบบ {found.unknown.length} รายการ: {found.unknown.slice(0, 5).join(', ')}{found.unknown.length > 5 && ' ...'}</div>}
          {found.bad.length > 0 && <div className="date-lock warn">ยอดไม่ใช่ตัวเลขหรือติดลบ {found.bad.length} รายการ (ข้าม): {found.bad.slice(0, 5).join(', ')}{found.bad.length > 5 && ' ...'}</div>}
          {changes.length === 0 ? <div className="empty-box">ยอดตรงกับในระบบทุกรายการ</div> : (
            <div className="list" style={{ maxHeight: '45vh', overflowY: 'auto' }}>{changes.map((c) => (
              <div className="list-row" key={c.it.code}>
                <div><b>{c.it.name}</b><div className="muted small">{c.it.code} · {c.it.soh} → {c.to} {c.it.unit}</div></div>
                <span className={'var-pill ' + (c.diff < 0 ? 'neg' : 'pos')}>{c.diff > 0 ? '+' : ''}{c.diff}</span>
              </div>))}</div>
          )}
        </Modal>
      )}
    </>
  )
}
