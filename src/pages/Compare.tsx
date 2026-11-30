import Icon from '../components/Icon'
import { useMemo, useState } from 'react'
import { Chips, Segmented } from '../components/ui'
import { useApp } from '../lib/data'
import { usePeriodData, type Period } from '../lib/hooks'
import { exportXlsx, fileName } from '../lib/excel'
import { round2, shiftDate, todayBkk } from '../lib/util'

/** เปรียบเทียบยอดเบิก: หมวดหมู่ × บาร์ และ สินค้า × บาร์ (รายวัน/รายเดือน) */
export default function Compare() {
  const { bars, items } = useApp()
  const [date, setDate] = useState(todayBkk())
  const [period, setPeriod] = useState<Period>('day')
  const [cat, setCat] = useState('ALL')
  const [moved, setMoved] = useState(true)
  const { reqs, loading } = usePeriodData(date, period)

  const cats = useMemo(() => [...new Set(items.map((i) => i.grp))], [items])
  const byCode = useMemo(() => new Map(items.map((i) => [i.code, i])), [items])

  // barId -> cat -> qty
  const catMatrix = useMemo(() => {
    const m = new Map<string, Map<string, number>>()
    reqs.forEach((r) => {
      const g = byCode.get(r.item_code)?.grp || 'อื่นๆ'
      if (!m.has(r.bar_id)) m.set(r.bar_id, new Map())
      const row = m.get(r.bar_id)!; row.set(g, round2((row.get(g) || 0) + r.qty))
    })
    return m
  }, [reqs, byCode])

  const itemMatrix = useMemo(() => {
    const m = new Map<string, Map<string, number>>()
    reqs.forEach((r) => {
      if (!m.has(r.item_code)) m.set(r.item_code, new Map())
      const row = m.get(r.item_code)!; row.set(r.bar_id, round2((row.get(r.bar_id) || 0) + r.qty))
    })
    return items.filter((i) => cat === 'ALL' || i.grp === cat)
      .map((i) => ({ it: i, row: m.get(i.code) || new Map<string, number>() }))
      .filter((x) => !moved || x.row.size > 0)
  }, [reqs, items, cat, moved])

  const maxCell = Math.max(1, ...itemMatrix.flatMap((x) => [...x.row.values()]))

  const exportExcel = () => exportXlsx(fileName('เปรียบเทียบยอดเบิก', period === 'day' ? 'รายวัน' : 'รายเดือน', period === 'day' ? date : date.slice(0, 7), cat !== 'ALL' ? cat : undefined), [
    {
      name: 'สินค้า × บาร์',
      cols: [{ header: 'รหัสสินค้า', min: 12 }, { header: 'ชื่อสินค้า', min: 32 }, ...bars.map((b) => ({ header: b.name, fmt: 'qty' as const, min: 12 })), { header: 'รวม', fmt: 'qty' as const }],
      rows: itemMatrix.map(({ it, row }) => [it.code, it.name, ...bars.map((b) => row.get(b.id) || null), round2([...row.values()].reduce((a, c) => a + c, 0))]),
    },
    {
      name: 'หมวดหมู่ × บาร์',
      cols: [{ header: 'บาร์', min: 20 }, ...cats.map((c) => ({ header: c, fmt: 'qty' as const, min: 12 })), { header: 'รวม', fmt: 'qty' as const }],
      rows: bars.map((b) => { const row = catMatrix.get(b.id); return [b.name, ...cats.map((c) => row?.get(c) || null), row ? round2([...row.values()].reduce((a, c) => a + c, 0)) : null] }),
    },
  ])

  return (
    <>
      <div className="page-head">
        <div><h1>เปรียบเทียบยอดเบิก</h1><p className="sub">เทียบยอดเบิกของแต่ละบาร์ แยกตามหมวดหมู่และสินค้า {loading && '· กำลังโหลด...'}</p></div>
        <div className="row">
          <Segmented value={period} onChange={setPeriod} options={[{ id: 'day', label: 'รายวัน' }, { id: 'month', label: 'รายเดือน' }]} />
          <div className="date-nav">
            <button onClick={() => setDate(shiftDate(date, period === 'day' ? -1 : -30))}>‹</button>
            <input type="date" value={date} max={todayBkk()} onChange={(e) => e.target.value && setDate(e.target.value)} />
            <button onClick={() => setDate(shiftDate(date, period === 'day' ? 1 : 30))} disabled={date >= todayBkk()}>›</button>
          </div>
          <button className="btn btn-ghost" onClick={exportExcel}><Icon name="download" size={15} /> Excel</button>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head"><h2>1. จำนวนเบิกแยกตามหมวดหมู่ของแต่ละบาร์</h2></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>บาร์</th>{cats.map((c) => <th key={c} className="r">{c}</th>)}<th className="r">รวม</th></tr></thead>
            <tbody>
              {bars.map((b) => {
                const row = catMatrix.get(b.id)
                const tot = row ? round2([...row.values()].reduce((a, c) => a + c, 0)) : 0
                return (
                  <tr key={b.id}><td><b>{b.name}</b></td>
                    {cats.map((c) => <td key={c} className="r mono">{row?.get(c) || <span className="muted">–</span>}</td>)}
                    <td className="r mono"><b>{tot || '–'}</b></td></tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>2. เทียบยอดเบิกแต่ละสินค้าแยกตามบาร์</h2>
          <label className="check"><input type="checkbox" checked={moved} onChange={(e) => setMoved(e.target.checked)} /> เฉพาะรายการที่มียอดเบิก</label>
        </div>
        <Chips value={cat} onChange={setCat} options={cats} />
        <div className="table-wrap">
          <table>
            <thead><tr><th>รายการ</th>{bars.map((b) => <th key={b.id} className="r" title={b.name}>{b.name.replace(' Bar', '')}</th>)}<th className="r">รวม</th></tr></thead>
            <tbody>
              {itemMatrix.length === 0 && <tr><td colSpan={bars.length + 2} className="empty">ยังไม่มียอดเบิกในช่วงเวลาที่เลือก</td></tr>}
              {itemMatrix.map(({ it, row }) => (
                <tr key={it.code}>
                  <td><b>{it.name}</b><div className="muted small">{it.code}</div></td>
                  {bars.map((b) => { const v = row.get(b.id) || 0; return <td key={b.id} className="r mono heat" style={v ? { background: `rgba(110,30,40,${0.08 + 0.4 * (v / maxCell)})` } : undefined}>{v || ''}</td> })}
                  <td className="r mono"><b>{round2([...row.values()].reduce((a, b) => a + b, 0)) || ''}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
