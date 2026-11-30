import Select from '../components/Select'
import Icon from '../components/Icon'
import { useEffect, useMemo, useState } from 'react'
import { Modal, Segmented } from '../components/ui'
import { usePeriodData, rangeOf, type Period } from '../lib/hooks'
import { useApp } from '../lib/data'
import { supabase } from '../lib/supabase'
import { exportXlsx, fileName } from '../lib/excel'
import { printSection, fmtQty, metrics, money, round2, shiftDate, thaiDate, todayBkk } from '../lib/util'
import type { Barcheck, Requisition } from '../types'

export default function Supervisor() {
  const { bars, items } = useApp()
  const [date, setDate] = useState(todayBkk())
  const [period, setPeriod] = useState<Period>('day')
  const { reqs, checks, loading } = usePeriodData(date, period)
  const [week, setWeek] = useState<Barcheck[]>([])
  const [barId, setBarId] = useState<string>('ALL')
  const [detailOpen, setDetailOpen] = useState(false)
  const [dq, setDq] = useState('')
  const [dcat, setDcat] = useState('ALL')
  const [dvar, setDvar] = useState(false)
  const [sfilter, setSfilter] = useState<'all' | 'none' | 'nocheck' | 'var' | 'ok'>('all')
  const [tab, setTab] = useState<'req' | 'check' | 'matrix'>('check')

  useEffect(() => {
    supabase.from('barchecks').select('*').gte('check_date', shiftDate(date, -6)).lte('check_date', date).then((w: any) => setWeek(w.data || []))
  }, [date])

  const byCode = useMemo(() => new Map(items.map((i) => [i.code, i])), [items])
  const barName = (id: string) => bars.find((b) => b.id === id)?.name || id

  const summary = useMemo(() => bars.map((b) => {
    const rs = reqs.filter((r) => r.bar_id === b.id)
    const cs = checks.filter((c) => c.bar_id === b.id)
    let sales = 0, varValue = 0, varCount = 0, profit = 0
    cs.forEach((c) => {
      const it = byCode.get(c.item_code); if (!it) return
      const m = metrics(it, c); sales += m.rev; profit += m.profit; varValue += m.varValue; if (m.variance !== 0) varCount++
    })
    const status = rs.length + cs.length === 0 ? 'none' : cs.length === 0 ? 'nocheck' : varCount ? 'var' : 'ok'
    return { bar: b, reqLines: rs.length, reqQty: round2(rs.reduce((s, r) => s + r.qty, 0)), checkLines: cs.length, sales: round2(sales), profit: round2(profit), varValue: round2(varValue), varCount, status }
  }), [bars, reqs, checks, byCode])

  const tot = summary.reduce((a, s) => ({ profit: a.profit + s.profit, sales: a.sales + s.sales, varValue: a.varValue + s.varValue, reqLines: a.reqLines + s.reqLines, varCount: a.varCount + s.varCount, done: a.done + (s.checkLines ? 1 : 0) }), { profit: 0, sales: 0, varValue: 0, reqLines: 0, varCount: 0, done: 0 })
  const maxSales = Math.max(1, ...summary.map((s) => s.sales))

  // รายการที่ส่วนต่างสูงสุด (ตามมูลค่า)
  const topVar = useMemo(() => checks.map((c) => {
    const it = byCode.get(c.item_code); if (!it) return null
    const m = metrics(it, c); return { c, it, m }
  }).filter((x): x is NonNullable<typeof x> => !!x && x.m.variance !== 0)
    .sort((a, b) => Math.abs(b.m.varValue) - Math.abs(a.m.varValue)).slice(0, 6), [checks, byCode])

  // แนวโน้มยอดขาย 7 วัน
  const trend = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const d = shiftDate(date, i - 6)
    const v = week.filter((c) => c.check_date === d).reduce((s, c) => { const it = byCode.get(c.item_code); return it ? s + metrics(it, c).rev : s }, 0)
    return { d, v: round2(v) }
  }), [week, date, byCode])
  const maxTrend = Math.max(1, ...trend.map((t) => t.v))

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

  const exportExcel = () => {
    const checkRows: (string | number | null)[][] = []
    checks.forEach((c) => {
      const it = byCode.get(c.item_code); if (!it) return
      const m = metrics(it, c)
      checkRows.push([c.check_date, barName(c.bar_id), it.code, it.name, it.unit, m.open, m.req, m.spoil, m.sale, m.sysClose, c.phys_qty === null ? 'ไม่ได้นับ' : m.close, m.variance, m.rev, m.cogs, m.profit, m.varValue])
    })
    const reqRows = reqs.map((r) => { const it = byCode.get(r.item_code); return [r.req_date, r.doc_no, barName(r.bar_id), r.item_code, it?.name || '', it?.unit || '', r.qty, r.approver, r.issuer] })
    const label = period === 'day' ? date : date.slice(0, 7)
    exportXlsx(fileName('สรุปยอดขายและสต็อก', period === 'day' ? 'รายวัน' : 'รายเดือน', label), [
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

  const statusLabel: Record<string, string> = { none: 'ยังไม่มีข้อมูล', nocheck: 'ยังไม่เช็คสต็อก', var: 'มียอดต่าง', ok: 'ปกติ' }

  return (
    <>
      <div className="page-head no-print">
        <div><h1>ภาพรวมรายวัน</h1><p className="sub">{period === 'day' ? thaiDate(date) : `ทั้งเดือน ${rangeOf(date, 'month')[0].slice(0, 7)}`}{loading && ' · กำลังโหลด...'}</p></div>
        <div className="row">
          <Segmented value={period} onChange={setPeriod} options={[{ id: 'day', label: 'รายวัน' }, { id: 'month', label: 'รายเดือน' }]} />
          <div className="date-nav">
            <button onClick={() => setDate(shiftDate(date, -1))} aria-label="วันก่อนหน้า"><Icon name="left" size={16} /></button>
            <input type="date" value={date} max={todayBkk()} onChange={(e) => e.target.value && setDate(e.target.value)} />
            <button onClick={() => setDate(shiftDate(date, 1))} disabled={date >= todayBkk()} aria-label="วันถัดไป"><Icon name="right" size={16} /></button>
          </div>
          <button className="btn btn-ghost" onClick={() => setDate(todayBkk())}>วันนี้</button>
          <button className="btn btn-ghost" onClick={exportExcel}><Icon name="download" size={15} /> Excel</button>
          <button className="btn btn-ghost" onClick={() => printSection('sup')}><Icon name="printer" size={15} /> พิมพ์</button>
        </div>
      </div>

      <div className="print-title">KATATHANI BAR CONTROL · {period === 'day' ? thaiDate(date) : rangeOf(date, 'month')[0].slice(0, 7)}</div>

      <div className="kpis">
        <div className="kpi"><span>ยอดขาย POS</span><b>฿{money(tot.sales)}</b></div>
        <div className="kpi"><span>กำไรขั้นต้น (ขาย − ต้นทุน)</span><b>฿{money(tot.profit)}</b></div>
        <div className="kpi"><span>รายการที่เบิก</span><b>{tot.reqLines}</b></div>
        <div className="kpi"><span>บาร์ที่ส่งเช็คสต็อกแล้ว</span><b>{tot.done}<small> / {bars.length}</small></b></div>
        <div className={'kpi' + (tot.varValue < 0 ? ' bad' : '')}><span>มูลค่าส่วนต่างสต็อก</span><b>฿{money(tot.varValue)}</b><small>{tot.varCount} รายการที่ไม่ตรง</small></div>
      </div>

      <div className="ov-grid">
      <div className="panel no-print-border">
        <div className="panel-head"><h2>สถานะแต่ละบาร์ <small className="muted" style={{ fontWeight: 500, fontSize: 12 }}>· กดการ์ดเพื่อดูรายละเอียด</small></h2>
          <button className="btn btn-ghost btn-sm" onClick={() => { setBarId('ALL'); setDetailOpen(true) }}><Icon name="layers" size={14} /> ดูทุกบาร์</button>
          <div className="seg sm">{([['all', 'ทั้งหมด'], ['ok', 'ปกติ'], ['var', 'มียอดต่าง'], ['nocheck', 'ยังไม่เช็ค'], ['none', 'ไม่มีข้อมูล']] as const).map(([id, l]) => <button key={id} className={sfilter === id ? 'on' : ''} onClick={() => setSfilter(id)}>{l}</button>)}</div></div>
        <div className="bar-tiles">
          {summary.filter((s) => sfilter === 'all' || s.status === sfilter).map((s) => (
            <button key={s.bar.id} className={'tile ' + s.status} onClick={() => { setBarId(s.bar.id); setDetailOpen(true) }}>
              <div className="tile-code">{s.bar.code}</div>
              <div className="tile-name">{s.bar.name}</div>
              <div className="tile-status">{statusLabel[s.status]}{s.status === 'var' && ` (${s.varCount})`}</div>
              <div className="tile-nums"><span>เบิก {s.reqLines}</span><span>฿{money(s.sales)}</span></div>
            </button>
          ))}
        </div>
      </div>


        <div className="panel">
          <div className="panel-head"><h2>ยอดขายแยกตามบาร์</h2></div>
          <div className="hbars">
            {summary.map((s) => (
              <div className="hbar" key={s.bar.id}>
                <span className="hbar-l">{s.bar.name}</span>
                <div className="hbar-t"><div className="hbar-f" style={{ width: `${(s.sales / maxSales) * 100}%` }} /></div>
                <span className="hbar-v">{s.sales ? money(s.sales) : '–'}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="panel-head"><h2>แนวโน้มยอดขาย 7 วัน</h2></div>
          <div className="trend">
            {trend.map((t) => (
              <div key={t.d} className={'trend-col' + (t.d === date ? ' on' : '')} onClick={() => setDate(t.d)} title={`${t.d}: ฿${money(t.v)}`}>
                <div className="trend-v">{t.v ? Math.round(t.v).toLocaleString() : ''}</div>
                <div className="trend-b" style={{ height: `${Math.max(3, (t.v / maxTrend) * 100)}%` }} />
                <div className="trend-d">{t.d.slice(8)}/{t.d.slice(5, 7)}</div>
              </div>
            ))}
          </div>
          <div className="panel-head" style={{ marginTop: 18 }}><h2>ส่วนต่างสูงสุด</h2></div>
          {topVar.length === 0 ? <div className="muted small">ไม่มีรายการที่ยอดไม่ตรง</div> : (
            <div className="list compact">
              {topVar.map(({ c, it, m }) => (
                <div className="list-row" key={c.id}>
                  <div><b>{it.name}</b><div className="muted small">{barName(c.bar_id)}</div></div>
                  <div className={'var-pill ' + (m.variance < 0 ? 'neg' : 'pos')}>{m.variance > 0 ? '+' : ''}{m.variance} · ฿{money(m.varValue)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {detailOpen && (
        <Modal wide title={`รายละเอียด · ${barId === 'ALL' ? 'ทุกบาร์' : barName(barId)} · ${period === 'day' ? date : date.slice(0, 7)}`} onClose={() => setDetailOpen(false)}>
      <div>
        <div className="panel-head">
          <span className="muted small">{period === 'day' ? thaiDate(date) : 'ทั้งเดือน'}</span>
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
              <thead><tr>{barId === 'ALL' && <th>บาร์</th>}<th>รายการ</th><th className="r">ยอดเปิด</th><th className="r">เบิกเข้า</th><th className="r">เสีย</th><th className="r">ขาย</th><th className="r">ระบบ</th><th className="r">ปิดจริง</th><th className="r">ส่วนต่าง</th><th className="r">ยอดขาย ฿</th></tr></thead>
              <tbody>
                {selChecks.length === 0 && <tr><td colSpan={10} className="empty">ไม่มีข้อมูลเช็คสต็อก</td></tr>}
                {selChecks.map((c) => {
                  const it = byCode.get(c.item_code); if (!it) return null
                  const m = metrics(it, c)
                  return (
                    <tr key={c.id} className={m.variance ? 'flag' : ''}>
                      {barId === 'ALL' && <td>{barName(c.bar_id)}</td>}
                      <td><b>{it.name}</b><div className="muted small">{it.code}</div></td>
                      <td className="r mono">{fmtQty(it, m.open)}</td><td className="r mono">{fmtQty(it, m.req)}</td>
                      <td className="r mono">{fmtQty(it, m.spoil)}</td><td className="r mono">{m.sale}</td>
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
                  return <tr key={r.id}><td className="mono">{new Date(r.created_at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}</td>{barId === 'ALL' && <td>{barName(r.bar_id)}</td>}<td className="mono">{r.item_code}</td><td><b>{it?.name || r.item_code}</b></td><td>{it?.unit}</td><td className="r mono">{r.qty}</td></tr>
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
      )}
    </>
  )
}
