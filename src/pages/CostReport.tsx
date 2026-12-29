import { locale } from '../i18n/core'
import { useLive } from '../lib/live'
import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../components/Icon'
import { toast } from '../components/Toast'
import { useApp } from '../lib/data'
import { exportXlsx, fileName } from '../lib/excel'
import { fetchAll } from '../lib/fetchAll'
import { supabase } from '../lib/supabase'
import { metrics, money, printSection, round2, sizeOf, todayBkk } from '../lib/util'
import type { Barcheck, Requisition } from '../types'

const shiftMonth = (m: string, n: number) => { const d = new Date(m + '-15T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7) }
const lastDay = (m: string) => { const d = new Date(shiftMonth(m, 1) + '-01T12:00:00Z'); d.setUTCDate(0); return d.toISOString().slice(0, 10) }
const monthName = (m: string) => new Date(m + '-15T12:00:00Z').toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' })

interface Row { req: number; sales: number; cogs: number; spoil: number; variance: number }
const zero = (): Row => ({ req: 0, sales: 0, cogs: 0, spoil: 0, variance: 0 })
const pct = (r: Row) => (r.sales ? round2((r.cogs / r.sales) * 100) : null)
interface Data { reqs: Requisition[]; checks: Barcheck[] }

/** รายงานต้นทุนรายเดือนเทียบแต่ละบาร์ (ต้นทุนคิดจากราคาทุนในคลังสินค้า) */
export default function CostReport() {
  const { bars, items } = useApp()
  const [month, setMonth] = useState(todayBkk().slice(0, 7))
  const [cur, setCur] = useState<Data | null>(null)
  const [prev, setPrev] = useState<Data | null>(null)
  const byCode = useMemo(() => new Map(items.map((i) => [i.code, i])), [items])

  const tick = useLive()
  const shownFor = useRef('')
  useEffect(() => {
    let live = true
    if (shownFor.current !== month) { setCur(null); setPrev(null) }
    shownFor.current = month
    const load = async (m: string): Promise<Data> => {
      const a = m + '-01', b = lastDay(m)
      const [reqs, checks] = await Promise.all([
        fetchAll<Requisition>(() => supabase.from('requisitions').select('*').gte('req_date', a).lte('req_date', b).order('id')),
        fetchAll<Barcheck>(() => supabase.from('barchecks').select('*').gte('check_date', a).lte('check_date', b).order('id')),
      ])
      return { reqs, checks }
    }
    Promise.all([load(month), load(shiftMonth(month, -1))])
      .then(([c, p]) => { if (live) { setCur(c); setPrev(p) } })
      .catch((e) => toast('โหลดรายงานไม่สำเร็จ: ' + e.message, true))
    return () => { live = false }
  }, [month, tick])

  const sum = (d: Data | null) => {
    const per = new Map<string, Row>(); const reasons = new Map<string, number>()
    const at = (id: string) => { let r = per.get(id); if (!r) { r = zero(); per.set(id, r) } return r }
    d?.reqs.forEach((q) => { at(q.bar_id).req += q.qty * (byCode.get(q.item_code)?.cost || 0) })
    d?.checks.forEach((c) => {
      const it = byCode.get(c.item_code); if (!it) return
      const m = metrics(it, c); const unit = it.cost / sizeOf(it); const r = at(c.bar_id)
      r.sales += m.rev; r.cogs += m.cogs; r.spoil += c.spoil_qty * unit; r.variance += m.variance * unit
      if (c.spoil_qty > 0) { const k = c.spoil_reason || 'ไม่ระบุเหตุผล'; reasons.set(k, (reasons.get(k) || 0) + c.spoil_qty * unit) }
    })
    const total = [...per.values()].reduce((t, r) => ({ req: t.req + r.req, sales: t.sales + r.sales, cogs: t.cogs + r.cogs, spoil: t.spoil + r.spoil, variance: t.variance + r.variance }), zero())
    return { per, total, reasons }
  }
  const now = sum(cur), before = sum(prev)
  const rows = bars.map((b) => ({ bar: b, r: now.per.get(b.id) || zero(), p: before.per.get(b.id) || zero() }))
    .sort((x, y) => y.r.cogs - x.r.cogs || y.r.req - x.r.req || x.bar.sort - y.bar.sort)

  const delta = (a: number, b: number) => (b ? `${a >= b ? '▲' : '▼'} ${Math.abs(round2(((a - b) / Math.abs(b)) * 100))}% จากเดือนก่อน` : 'ไม่มีข้อมูลเดือนก่อน')

  const excel = () => exportXlsx(fileName('CostReport', month), [{
    name: 'ต้นทุนรายบาร์',
    cols: [{ header: 'บาร์', min: 22 }, { header: 'มูลค่าเบิก (฿)', fmt: 'money' }, { header: 'ยอดขาย (฿)', fmt: 'money' }, { header: 'ต้นทุนใช้จริง (฿)', fmt: 'money' }, { header: 'ต้นทุน %', fmt: 'qty' }, { header: 'ของเสีย (฿)', fmt: 'money' }, { header: 'ส่วนต่างสต็อก (฿)', fmt: 'money' }, { header: 'ต้นทุนเดือนก่อน (฿)', fmt: 'money' }],
    rows: rows.map(({ bar, r, p }) => [bar.name, round2(r.req), round2(r.sales), round2(r.cogs), pct(r), round2(r.spoil), round2(r.variance), round2(p.cogs)]),
  }, {
    name: 'ของเสียตามเหตุผล',
    cols: [{ header: 'เหตุผล', min: 22 }, { header: 'มูลค่าทุน (฿)', fmt: 'money' }],
    rows: [...now.reasons.entries()].map(([k, v]) => [k, round2(v)]),
  }])

  const cells = (r: Row) => <>
    <td className="r mono">{money(r.req)}</td><td className="r mono">{money(r.sales)}</td><td className="r mono">{money(r.cogs)}</td>
    <td className="r mono">{pct(r) === null ? '–' : pct(r) + '%'}</td><td className="r mono">{money(r.spoil)}</td>
    <td className={'r mono' + (r.variance < 0 ? ' neg-t' : '')}>{money(r.variance)}</td>
  </>

  return (
    <div className="sec" data-sec="cost">
      <div className="cr-bar no-print">
        <div className="cr-month">
          <button className="btn btn-ghost" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="เดือนก่อนหน้า"><Icon name="left" size={16} /></button>
          <b>{monthName(month)}</b>
          <button className="btn btn-ghost" disabled={month >= todayBkk().slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))} aria-label="เดือนถัดไป"><Icon name="right" size={16} /></button>
        </div>
        <span className="cr-gap" />
        <button className="btn btn-ghost" disabled={!cur} onClick={excel}><Icon name="download" size={15} /> Excel</button>
        <button className="btn btn-primary" disabled={!cur} onClick={() => printSection('cost')}><Icon name="printer" size={15} /> พิมพ์</button>
      </div>
      {!cur ? <div className="empty-box">กำลังโหลด...</div> : (
        <>
          <div className="cr-kpis">
            <div><span>ยอดขาย</span><b>฿{money(now.total.sales)}</b><small>{delta(now.total.sales, before.total.sales)}</small></div>
            <div><span>ต้นทุนใช้จริง</span><b>฿{money(now.total.cogs)}</b><small>{delta(now.total.cogs, before.total.cogs)}</small></div>
            <div><span>ต้นทุนต่อยอดขาย</span><b>{pct(now.total) === null ? '–' : pct(now.total) + '%'}</b><small>{pct(before.total) === null ? 'ไม่มีข้อมูลเดือนก่อน' : 'เดือนก่อน ' + pct(before.total) + '%'}</small></div>
            <div><span>ของเสีย</span><b>฿{money(now.total.spoil)}</b><small>{delta(now.total.spoil, before.total.spoil)}</small></div>
          </div>
          <h3 className="cr-title">ต้นทุนแต่ละบาร์ · {monthName(month)}</h3>
          <div className="table-wrap">
            <table>
              <thead><tr><th>บาร์</th><th className="r">มูลค่าเบิก</th><th className="r">ยอดขาย</th><th className="r">ต้นทุนใช้จริง</th><th className="r">ต้นทุน %</th><th className="r">ของเสีย</th><th className="r">ส่วนต่างสต็อก</th></tr></thead>
              <tbody>{rows.map(({ bar, r }) => <tr key={bar.id}><td><b>{bar.name}</b></td>{cells(r)}</tr>)}</tbody>
              <tfoot><tr><td><b>รวม</b></td>{cells(now.total)}</tr></tfoot>
            </table>
          </div>
          {now.reasons.size > 0 && (
            <>
              <h3 className="cr-title">ของเสียตามเหตุผล</h3>
              <div className="table-wrap"><table>
                <thead><tr><th>เหตุผล</th><th className="r">มูลค่าทุน (฿)</th></tr></thead>
                <tbody>{[...now.reasons.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => <tr key={k}><td>{k}</td><td className="r mono">{money(v)}</td></tr>)}</tbody>
              </table></div>
            </>
          )}
          <p className="bk-note">ยอดขายและต้นทุนใช้จริงมาจากผลเช็คสต็อก (ขาย + เสีย − ส่วนต่าง) คูณราคาทุนปัจจุบัน · มูลค่าเบิกมาจากใบเบิก</p>
        </>
      )}
    </div>
  )
}
