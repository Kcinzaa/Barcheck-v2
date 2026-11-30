import Select from '../components/Select'
import Icon from '../components/Icon'
import { useEffect, useMemo, useState } from 'react'
import BarSelect from '../components/BarSelect'
import { Segmented } from '../components/ui'
import { useApp } from '../lib/data'
import { supabase } from '../lib/supabase'
import { printSection, fmtQty, metrics, money, round2, thaiDate, todayBkk } from '../lib/util'
import type { Barcheck, Requisition } from '../types'

/** พิมพ์ใบเบิก / ใบสรุปเช็คสต็อก ต่อบาร์ ต่อวัน */
export default function PrintDocs() {
  const { bars, items } = useApp()
  const [date, setDate] = useState(todayBkk())
  const [barId, setBarId] = useState(() => { try { return localStorage.getItem('bc_bar') || bars[0]?.id || '' } catch { return bars[0]?.id || '' } })
  const [doc, setDoc] = useState<'req' | 'check'>('req')
  const [reqs, setReqs] = useState<Requisition[]>([])
  const [checks, setChecks] = useState<Barcheck[]>([])

  useEffect(() => {
    if (!barId) return
    Promise.all([
      supabase.from('requisitions').select('*').eq('req_date', date).eq('bar_id', barId).order('created_at'),
      supabase.from('barchecks').select('*').eq('check_date', date).eq('bar_id', barId),
    ]).then(([r, c]: any[]) => { setReqs(r.data || []); setChecks(c.data || []) })
  }, [date, barId])

  const [names, setNames] = useState<Map<string, string>>(new Map())
  useEffect(() => { supabase.from('profiles').select('id,full_name').then((r: any) => setNames(new Map((r.data || []).map((x: any) => [x.id, x.full_name])))) }, [])
  const byCode = useMemo(() => new Map(items.map((i) => [i.code, i])), [items])
  const bar = bars.find((b) => b.id === barId)
  const batches = useMemo(() => { const m = new Map<string, Requisition[]>(); reqs.forEach((r) => m.set(r.batch_id, [...(m.get(r.batch_id) || []), r])); return [...m.values()] }, [reqs])
  const [bi, setBi] = useState(0)
  useEffect(() => setBi(0), [barId, date])
  const cur = useMemo(() => (doc === 'req' ? batches[bi] || [] : []), [doc, batches, bi])
  const docNo = doc === 'req' ? (cur[0]?.doc_no || '-') : `CHK-${date.replace(/-/g, '')}-${bar?.code.replace('BAR-', '')}`
  const grouped = useMemo(() => {
    const g = new Map<string, Requisition[]>()
    cur.forEach((r) => { const k = byCode.get(r.item_code)?.grp || 'อื่นๆ'; g.set(k, [...(g.get(k) || []), r]) })
    return [...g.entries()]
  }, [cur, byCode])

  return (
    <>
      <div className="print-bar no-print">
        <div className="row">
          <BarSelect bars={bars} value={barId} onChange={setBarId} />
          <input className="input" type="date" style={{ width: 'auto' }} value={date} onChange={(e) => setDate(e.target.value)} />
          <Segmented value={doc} onChange={setDoc} options={[{ id: 'req', label: 'ใบเบิก' }, { id: 'check', label: 'สรุปเช็คสต็อก' }]} />
          {doc === 'req' && batches.length > 1 && <Select value={bi} onChange={setBi} minWidth={230} options={batches.map((b, i) => ({ value: i, label: b[0].doc_no, sub: `${b.length} รายการ${b[0].approver ? ' · อนุมัติ ' + b[0].approver : ''}` }))} />}
          <button className="btn btn-primary" onClick={() => printSection('sup')}><Icon name="printer" size={15} /> พิมพ์</button>
        </div>
      </div>

      <div className="paper">
        <div className="paper-head">
          <div><h2>KATATHANI PHUKET BEACH RESORT</h2><div>{doc === 'req' ? 'ใบเบิกสินค้า (Requisition)' : 'ใบสรุปเช็คสต็อกประจำวัน (Daily Bar Check)'}</div></div>
          <div className="r"><div>เลขที่: <b className="mono">{docNo}</b></div><div>วันที่: {thaiDate(date)}</div><div>บาร์: <b>{bar?.name}</b></div></div>
        </div>
        {doc === 'req' ? (
          <table>
            <thead><tr><th>#</th><th>รหัส</th><th>รายการ</th><th>หน่วย</th><th className="r">จำนวน</th></tr></thead>
            <tbody>
              {cur.length === 0 && <tr><td colSpan={5} className="empty">ไม่มีรายการเบิก</td></tr>}
              {(() => { let n = 0; return grouped.map(([g, rs]) => [
                <tr key={g} className="grp"><td colSpan={5}>{g}</td></tr>,
                ...rs.map((r) => { const it = byCode.get(r.item_code); n++; return <tr key={r.id}><td>{n}</td><td className="mono">{r.item_code}</td><td>{it?.name}</td><td>{it?.unit}</td><td className="r mono">{r.qty}</td></tr> }),
              ]) })()}
            </tbody>
            <tfoot><tr><td colSpan={4} className="r"><b>รวม {cur.length} รายการ</b></td><td className="r mono"><b>{round2(cur.reduce((s, r) => s + r.qty, 0))}</b></td></tr></tfoot>
          </table>
        ) : (
          <table>
            <thead><tr><th>รายการ</th><th className="r">เปิด</th><th className="r">เบิกเข้า</th><th className="r">เสีย</th><th className="r">ขาย</th><th className="r">ระบบ</th><th className="r">ปิดจริง</th><th className="r">ต่าง</th><th className="r">ขาย ฿</th></tr></thead>
            <tbody>
              {checks.length === 0 && <tr><td colSpan={9} className="empty">ไม่มีข้อมูลเช็คสต็อก</td></tr>}
              {checks.map((c) => { const it = byCode.get(c.item_code); if (!it) return null; const m = metrics(it, c)
                return <tr key={c.id}><td>{it.name}</td><td className="r mono">{fmtQty(it, m.open)}</td><td className="r mono">{fmtQty(it, m.req)}</td><td className="r mono">{fmtQty(it, m.spoil)}</td><td className="r mono">{m.sale}</td><td className="r mono">{fmtQty(it, m.sysClose)}</td><td className="r mono">{fmtQty(it, m.close)}</td><td className="r mono">{m.variance || '–'}</td><td className="r mono">{money(m.rev)}</td></tr> })}
            </tbody>
          </table>
        )}
        <div className="sign">
          <div>ผู้ขอเบิก / ผู้นับ<br /><br />______________________<br />{doc === 'req' ? names.get(cur[0]?.created_by) || '' : ''}</div>
          <div>ผู้อนุมัติ<br /><br />______________________<br />{cur[0]?.approver || ''}</div>
          <div>ผู้จ่ายของ / ผู้ตรวจสอบ<br /><br />______________________<br />{cur[0]?.issuer || ''}</div>
        </div>
      </div>
    </>
  )
}
