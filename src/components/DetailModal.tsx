import { locale } from '../i18n/core'
import { useMemo, useState } from 'react'
import Select from './Select'
import { Modal, Segmented } from './ui'
import { fmtQty, metrics, money, round2, thaiDate } from '../lib/util'
import type { Bar, Barcheck, Item, Requisition } from '../types'

/** รายละเอียดทั้งหมดของช่วงที่เลือก: ผลเช็คสต็อก · ใบเบิก · เทียบรายบาร์ (กรองตามบาร์ / หมวด / ส่วนต่าง) */
export default function DetailModal({ bars, items, reqs, checks, barId, date, period, initVar, onClose }: { bars: Bar[]; items: Item[]; reqs: Requisition[]; checks: Barcheck[]; barId: string; date: string; period: 'day' | 'week' | 'month'; initVar?: boolean; onClose: () => void }) {
  const [dq, setDq] = useState('')
  const [dcat, setDcat] = useState('ALL')
  const [dvar, setDvar] = useState(!!initVar)
  const [tab, setTab] = useState<'req' | 'check' | 'matrix'>('check')
  const byCode = useMemo(() => new Map(items.map((i) => [i.code, i])), [items])
  const barName = (id: string) => bars.find((b) => b.id === id)?.name || id
  const textOk = (code: string) => {
    const it = byCode.get(code); if (!it) return true
    return (dcat === 'ALL' || it.grp === dcat) && (!dq || it.name.toLowerCase().includes(dq.toLowerCase()) || it.code.toLowerCase().includes(dq.toLowerCase()))
  }
  const selReqs = (barId === 'ALL' ? reqs : reqs.filter((r) => r.bar_id === barId)).filter((r) => textOk(r.item_code))
  const selChecks = (barId === 'ALL' ? checks : checks.filter((c) => c.bar_id === barId)).filter((c) => {
    if (!textOk(c.item_code)) return false
    if (!dvar) return true
    const it = byCode.get(c.item_code); if (!it) return false
    const m = metrics(it, c); return m.variance !== 0 || m.sysClose < 0
  })
  const allCats = [...new Set(items.map((i) => i.grp))]
  const matrix = useMemo(() => {
    const m = new Map<string, Map<string, number>>()
    reqs.forEach((r) => {
      if (!m.has(r.item_code)) m.set(r.item_code, new Map())
      const row = m.get(r.item_code)!; row.set(r.bar_id, round2((row.get(r.bar_id) || 0) + r.qty))
    })
    return [...m.entries()]
  }, [reqs])
  const showDate = period !== 'day'
  return (
    <Modal wide title={`รายละเอียด · ${barId === 'ALL' ? 'ทุกบาร์' : barName(barId)} · ${period === 'day' ? date : period === 'week' ? '7 วันล่าสุด' : date.slice(0, 7)}`} onClose={onClose}>
      <div>
        <div className="panel-head">
          <span className="muted small">{period === 'day' ? thaiDate(date) : period === 'week' ? '7 วันล่าสุด' : 'ทั้งเดือน'}</span>
          <Segmented value={tab} onChange={setTab} options={[{ id: 'check', label: `เช็คสต็อก (${selChecks.length})` }, { id: 'req', label: `เบิกของ (${selReqs.length})` }, { id: 'matrix', label: 'เทียบรายบาร์' }]} />
        </div>
        {tab !== 'matrix' && (
          <div className="filter-bar" style={{ marginTop: 0 }}>
            <input className="input search" style={{ maxWidth: 240 }} placeholder="ค้นหาสินค้า / รหัส" value={dq} onChange={(e) => setDq(e.target.value)} />
            <Select value={dcat} onChange={setDcat} minWidth={220} options={[{ value: 'ALL', label: 'ทุกหมวดหมู่' }, ...allCats.map((c) => ({ value: c, label: c }))]} />
            {tab === 'check' && <label className="check"><input type="checkbox" checked={dvar} onChange={(e) => setDvar(e.target.checked)} /> เฉพาะยอดต่าง / ติดลบ</label>}
            {(dq || dcat !== 'ALL' || dvar) && <button className="link" onClick={() => { setDq(''); setDcat('ALL'); setDvar(false) }}>ล้างตัวกรอง</button>}
          </div>
        )}
        <div className="table-wrap">
          {tab === 'check' && (
            <table>
              <thead><tr>{showDate && <th>วันที่</th>}{barId === 'ALL' && <th>บาร์</th>}<th>รายการ</th><th className="r">ยอดเปิด</th><th className="r">เบิกเข้า</th><th className="r">เสีย</th><th className="r">ขาย</th><th className="r">ระบบ</th><th className="r">ปิดจริง</th><th className="r">ส่วนต่าง</th><th className="r">ยอดขาย ฿</th></tr></thead>
              <tbody>
                {selChecks.length === 0 && <tr><td colSpan={11} className="empty">ไม่มีข้อมูลเช็คสต็อก</td></tr>}
                {selChecks.map((c) => {
                  const it = byCode.get(c.item_code); if (!it) return null
                  const m = metrics(it, c)
                  return (
                    <tr key={c.id} className={m.variance ? 'flag' : ''}>
                      {showDate && <td className="mono">{c.check_date.slice(8)}/{c.check_date.slice(5, 7)}</td>}
                      {barId === 'ALL' && <td>{barName(c.bar_id)}</td>}
                      <td><b>{it.name}</b><div className="muted small">{it.code}</div></td>
                      <td className="r mono">{fmtQty(it, m.open)}</td><td className="r mono">{fmtQty(it, m.req)}</td>
                      <td className="r mono">{fmtQty(it, m.spoil)}{c.spoil_reason && <div className="muted small">{c.spoil_reason}</div>}</td><td className="r mono">{m.sale}</td>
                      <td className="r mono">{fmtQty(it, m.sysClose)}</td><td className="r mono">{c.phys_qty === null ? <span className="muted">ไม่ได้นับ</span> : fmtQty(it, m.close)}</td>
                      <td className={'r mono' + (m.variance < 0 ? ' neg-t' : '')}>{m.variance ? (m.variance > 0 ? '+' : '') + m.variance : '–'}</td>
                      <td className="r mono">{money(m.rev)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          {tab === 'req' && (
            <table>
              <thead><tr><th>เวลา</th>{barId === 'ALL' && <th>บาร์</th>}<th>รหัส</th><th>รายการ</th><th>หน่วย</th><th className="r">จำนวน</th></tr></thead>
              <tbody>
                {selReqs.length === 0 && <tr><td colSpan={6} className="empty">ไม่มีข้อมูลการเบิก</td></tr>}
                {selReqs.map((r) => {
                  const it = byCode.get(r.item_code)
                  return <tr key={r.id}><td className="mono">{new Date(r.created_at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</td>{barId === 'ALL' && <td>{barName(r.bar_id)}</td>}<td className="mono">{r.item_code}</td><td><b>{it?.name || r.item_code}</b></td><td>{it?.unit}</td><td className="r mono">{r.qty}</td></tr>
                })}
              </tbody>
            </table>
          )}
          {tab === 'matrix' && (
            <table>
              <thead><tr><th>รายการ</th>{bars.map((b) => <th key={b.id} className="r" title={b.name}>{b.code.replace('BAR-', '')}</th>)}<th className="r">รวม</th></tr></thead>
              <tbody>
                {matrix.length === 0 && <tr><td colSpan={bars.length + 2} className="empty">ไม่มีข้อมูล</td></tr>}
                {matrix.map(([code, row]) => (
                  <tr key={code}>
                    <td><b>{byCode.get(code)?.name || code}</b></td>
                    {bars.map((b) => <td key={b.id} className="r mono">{row.get(b.id) || ''}</td>)}
                    <td className="r mono"><b>{round2([...row.values()].reduce((a, b) => a + b, 0))}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </Modal>
  )
}
