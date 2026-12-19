import { useEffect, useMemo, useRef, useState } from 'react'
import Icon, { type IconName } from '../components/Icon'
import DetailModal from '../components/DetailModal'
import DatePicker from '../components/DatePicker'
import Select from '../components/Select'
import { rangeOf } from '../lib/hooks'
import { useApp } from '../lib/data'
import { exportOverview } from '../lib/overviewExport'
import { formFor, isPcs } from '../lib/reportTemplate'
import { supabase } from '../lib/supabase'
import { metrics, money, round2, shiftDate, thaiDate, todayBkk } from '../lib/util'
import type { Barcheck, Requisition, TransferBook } from '../types'

type Range = 'day' | 'week' | 'month'
type Status = 'none' | 'nocheck' | 'var' | 'ok'
type SFilter = 'all' | 'ok' | 'var' | 'todo'
interface ReportRow { bar_id: string; report_date: string; rows: Record<string, { ob?: number | null; oo?: number | null; ds?: number | null; ti?: number | null; to?: number | null; sale?: number | null; cb?: number | null; co?: number | null }> }
interface Movement { id: string; item_code: string; kind: 'receive' | 'writeoff' | 'adjust'; qty: number; created_at: string }

const baht = (n: number) => (n < 0 ? '-฿' : '฿') + money(Math.abs(n))
const dmy = (d: string) => d.split('-').reverse().join('.')
const daysBetween = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000))
const filledRow = (r: ReportRow['rows'][string]) => !!r && (r.sale != null || r.cb != null || r.co != null)
const STATUS_LABEL: Record<Status, string> = { none: 'ยังไม่มีข้อมูล', nocheck: 'ยังไม่เช็คสต็อก', var: 'มียอดต่าง', ok: 'ปกติ' }
/** สีโดนัท (ผ่าน validate_palette แล้ว) — ชิ้นที่ 6 ขึ้นไปรวมเป็น "อื่นๆ" */
const SLICE_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac']
const OTHER_COLOR = '#b9ad9a'
const pctDelta = (cur: number, prev: number) => (prev > 0 ? round2(((cur - prev) / prev) * 100) : null)

/** แดชบอร์ดภาพรวมทั้งระบบ: ยอดขาย · ใบเบิก · เช็คสต็อก · BAR REPORT · Book · คลังกลาง ของทุกบาร์ */
export default function Dashboard({ date, setDate, onOpen }: { date: string; setDate: (d: string) => void; onOpen: (page: 'report' | 'stock' | 'compare', barId?: string) => void }) {
  const { bars, items } = useApp()
  const [range, setRange] = useState<Range>('day')
  const [sel, setSel] = useState<string>('ALL')
  const [loading, setLoading] = useState(true)
  const [reqs, setReqs] = useState<Requisition[]>([])
  const [checks, setChecks] = useState<Barcheck[]>([])
  const [prevChecks, setPrevChecks] = useState<Barcheck[]>([])
  const [reqT, setReqT] = useState<Requisition[]>([])
  const [chkT, setChkT] = useState<Barcheck[]>([])
  const [reports, setReports] = useState<ReportRow[]>([])
  const [books, setBooks] = useState<TransferBook[]>([])
  const [moves, setMoves] = useState<Movement[]>([])
  const [sfilter, setSfilter] = useState<SFilter>('all')
  const [detail, setDetail] = useState<{ bar: string; onlyVar?: boolean } | null>(null)
  const [donutBy, setDonutBy] = useState<'bar' | 'cat'>('bar')
  const [rankAll, setRankAll] = useState(false)

  const [a, b] = useMemo<[string, string]>(() => range === 'day' ? [date, date] : range === 'week' ? [shiftDate(date, -6), date] : rangeOf(date, 'month'), [range, date])
  const [pa, pb] = useMemo<[string, string]>(() => range === 'day' ? [shiftDate(date, -1), shiftDate(date, -1)] : range === 'week' ? [shiftDate(date, -13), shiftDate(date, -7)] : rangeOf(shiftDate(a, -1), 'month'), [range, date, a])
  const t0 = shiftDate(date, -13)
  const prevWord = range === 'day' ? 'วันก่อน' : range === 'week' ? '7 วันก่อน' : 'เดือนก่อน'

  useEffect(() => {
    let live = true
    setLoading(true)
    Promise.all([
      supabase.from('requisitions').select('*').gte('req_date', a).lte('req_date', b),
      supabase.from('barchecks').select('*').gte('check_date', a).lte('check_date', b),
      supabase.from('requisitions').select('*').gte('req_date', t0).lte('req_date', date),
      supabase.from('barchecks').select('*').gte('check_date', t0).lte('check_date', date),
      supabase.from('bar_reports').select('bar_id,report_date,rows').gte('report_date', a).lte('report_date', b),
      supabase.from('transfer_books').select('*').order('book_date', { ascending: false }).limit(300),
      supabase.from('stock_movements').select('id,item_code,kind,qty,created_at').gte('created_at', a).lte('created_at', b + 'T23:59:59'),
      supabase.from('barchecks').select('*').gte('check_date', pa).lte('check_date', pb),
    ]).then(([r, c, rt, ct, rp, bk, mv, pc]: any[]) => {
      if (!live) return
      setReqs(r.data || []); setChecks(c.data || []); setReqT(rt.data || []); setChkT(ct.data || []); setPrevChecks(pc.data || [])
      setReports(rp.data || []); setBooks(bk.error ? [] : bk.data || []); setMoves(mv.error ? [] : mv.data || [])
      setLoading(false)
    })
    return () => { live = false }
  }, [a, b, pa, pb, t0, date])

  const byCode = useMemo(() => new Map(items.map((i) => [i.code, i])), [items])
  const barName = (id: string) => bars.find((x) => x.id === id)?.name || id
  const inSel = (id: string) => sel === 'ALL' || id === sel

  /* ---------- ต่อบาร์ (ทุกบาร์ ไม่ขึ้นกับตัวกรองบาร์) ---------- */
  const perBar = useMemo(() => bars.map((bar) => {
    const rs = reqs.filter((r) => r.bar_id === bar.id)
    const cs = checks.filter((c) => c.bar_id === bar.id)
    const rp = reports.filter((r) => r.bar_id === bar.id)
    let sales = 0, profit = 0, varValue = 0, varCount = 0, sold = 0
    cs.forEach((c) => { const it = byCode.get(c.item_code); if (!it) return; const m = metrics(it, c); sales += m.rev; profit += m.profit; varValue += m.varValue; if (m.variance !== 0) varCount++; if (c.sale_qty > 0) sold++ })
    const reqValue = rs.reduce((s, r) => s + r.qty * (byCode.get(r.item_code)?.cost || 0), 0)
    const repLines = rp.reduce((s, r) => s + Object.values(r.rows || {}).filter(filledRow).length, 0)
    const pending = books.filter((k) => k.bar_id === bar.id && k.status === 'booked')
    const docs = new Set(rs.map((r) => r.batch_id)).size
    const status: Status = rs.length + cs.length === 0 ? 'none' : cs.length === 0 ? 'nocheck' : varCount ? 'var' : 'ok'
    return { bar, docs, reqLines: rs.length, reqValue: round2(reqValue), checkLines: cs.length, sold, repLines, pending: pending.length, sales: round2(sales), profit: round2(profit), varValue: round2(varValue), varCount, status }
  }), [bars, reqs, checks, reports, books, byCode])

  const tot = useMemo(() => perBar.filter((p) => inSel(p.bar.id)).reduce((t, p) => ({
    sales: t.sales + p.sales, profit: t.profit + p.profit, reqValue: t.reqValue + p.reqValue, docs: t.docs + p.docs, reqLines: t.reqLines + p.reqLines, sold: t.sold + p.sold,
    varValue: t.varValue + p.varValue, varCount: t.varCount + p.varCount, checkLines: t.checkLines + p.checkLines, repLines: t.repLines + p.repLines,
    reqBars: t.reqBars + (p.docs ? 1 : 0), chkBars: t.chkBars + (p.checkLines ? 1 : 0), repBars: t.repBars + (p.repLines ? 1 : 0), salesBars: t.salesBars + (p.sales > 0 ? 1 : 0),
  }), { sales: 0, profit: 0, reqValue: 0, docs: 0, reqLines: 0, sold: 0, varValue: 0, varCount: 0, checkLines: 0, repLines: 0, reqBars: 0, chkBars: 0, repBars: 0, salesBars: 0 }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [perBar, sel])
  const allSales = perBar.reduce((s, p) => s + p.sales, 0)
  const prev = useMemo(() => prevChecks.filter((c) => inSel(c.bar_id)).reduce((t, c) => { const it = byCode.get(c.item_code); if (!it) return t; const m = metrics(it, c); return { sales: t.sales + m.rev, profit: t.profit + m.profit } }, { sales: 0, profit: 0 }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [prevChecks, byCode, sel])
  const barCount = sel === 'ALL' ? bars.length : 1
  const statusCount = { all: perBar.length, ok: perBar.filter((p) => p.status === 'ok').length, var: perBar.filter((p) => p.status === 'var').length, todo: perBar.filter((p) => p.checkLines === 0).length }
  const ranking = useMemo(() => [...perBar].sort((p, q) => q.sales - p.sales), [perBar])

  /* ---------- สินค้า / หมวด (ตามตัวกรองบาร์) ---------- */
  const { topItems, cats, topVar } = useMemo(() => {
    const im = new Map<string, { name: string; rev: number; qty: number }>()
    const cm = new Map<string, number>()
    const vars: { id: string; bar: string; name: string; variance: number; value: number }[] = []
    checks.filter((c) => inSel(c.bar_id)).forEach((c) => {
      const it = byCode.get(c.item_code); if (!it) return
      const m = metrics(it, c)
      const x = im.get(it.code) || { name: it.name, rev: 0, qty: 0 }; x.rev += m.rev; x.qty += c.sale_qty; im.set(it.code, x)
      cm.set(it.grp, (cm.get(it.grp) || 0) + m.rev)
      if (m.variance !== 0) vars.push({ id: c.id, bar: barName(c.bar_id), name: it.name, variance: m.variance, value: m.varValue })
    })
    return {
      topItems: [...im.values()].filter((x) => x.rev > 0).sort((p, q) => q.rev - p.rev).slice(0, 8),
      cats: [...cm.entries()].filter(([, v]) => v > 0).sort((p, q) => q[1] - p[1]).map(([l, v]) => ({ l, v: round2(v) })),
      topVar: vars.sort((p, q) => Math.abs(q.value) - Math.abs(p.value)).slice(0, 6),
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checks, byCode, bars, sel])

  const slices = useMemo(() => {
    const rows = donutBy === 'bar' ? ranking.filter((p) => p.sales > 0).map((p) => ({ l: p.bar.name, v: p.sales })) : cats
    const head = rows.slice(0, 5), rest = rows.slice(5)
    const restV = rest.reduce((s, r) => s + r.v, 0)
    return [...head.map((r, i) => ({ ...r, c: SLICE_COLORS[i] })), ...(restV > 0 ? [{ l: `อื่นๆ (${rest.length} ${donutBy === 'bar' ? 'บาร์' : 'หมวด'})`, v: round2(restV), c: OTHER_COLOR }] : [])]
  }, [donutBy, ranking, cats])

  /* ---------- แนวโน้ม 14 วัน ---------- */
  const trend = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const d = shiftDate(date, i - 13)
    let sales = 0
    chkT.filter((c) => c.check_date === d && inSel(c.bar_id)).forEach((c) => { const it = byCode.get(c.item_code); if (!it) return; sales += metrics(it, c).rev })
    const req = reqT.filter((r) => r.req_date === d && inSel(r.bar_id)).reduce((s, r) => s + r.qty * (byCode.get(r.item_code)?.cost || 0), 0)
    return { d, sales: round2(sales), req: round2(req) }
  }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [chkT, reqT, date, byCode, sel])
  const trendTotal = round2(trend.reduce((s, t) => s + t.sales, 0))
  const trendDelta = pctDelta(trend.slice(7).reduce((s, t) => s + t.sales, 0), trend.slice(0, 7).reduce((s, t) => s + t.sales, 0))

  /* ---------- Book ค้างเซ็นรับ ---------- */
  const pendingBooks = useMemo(() => books.filter((k) => k.status === 'booked' && inSel(k.bar_id)).sort((p, q) => p.book_date.localeCompare(q.book_date)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [books, sel])
  const oldest = pendingBooks[0] ? daysBetween(pendingBooks[0].book_date, todayBkk()) : 0

  /* ---------- ของต่ำกว่า Min ใน BAR REPORT (วันที่เลือก) ---------- */
  const lowMin = useMemo(() => {
    const out: { bar: string; barId: string; name: string; have: number; min: number; unit: string }[] = []
    reports.filter((r) => r.report_date === b && inSel(r.bar_id)).forEach((rp) => {
      const bar = bars.find((x) => x.id === rp.bar_id); const form = formFor(bar)
      if (!form.par) return
      form.groups.forEach((g) => g.items.forEach(([name, size, p]) => {
        const r = rp.rows?.[name]; if (!r || p?.min == null || (r.cb == null && r.co == null)) return
        const closed = (r.cb || 0) * size + (r.co || 0)
        if (closed < p.min) out.push({ bar: bar!.name, barId: bar!.id, name, have: round2(closed), min: p.min, unit: isPcs(size) ? 'ชิ้น' : 'oz' })
      }))
    })
    return out
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reports, bars, b, sel])

  /* ---------- คลังกลาง ---------- */
  const stock = useMemo(() => {
    const act = items.filter((i) => i.active !== false)
    const lowItems = act.filter((i) => i.soh < 10).sort((p, q) => p.soh - q.soh)
    return {
      count: act.length, value: round2(act.reduce((s, i) => s + i.soh * i.cost, 0)),
      low: lowItems.filter((i) => i.soh > 0).length, out: lowItems.filter((i) => i.soh <= 0).length, list: lowItems.slice(0, 6),
    }
  }, [items])
  const mv = { receive: moves.filter((m) => m.kind === 'receive').length, writeoff: moves.filter((m) => m.kind === 'writeoff').length, adjust: moves.filter((m) => m.kind === 'adjust').length }

  const label = range === 'day' ? thaiDate(date) : range === 'week' ? `7 วัน · ${dmy(a)} – ${dmy(b)}` : `ทั้งเดือน · ${dmy(a)} – ${dmy(b)}`
  const unitWord = range === 'day' ? 'วันนี้' : range === 'week' ? 'ใน 7 วัน' : 'ในเดือนนี้'
  const margin = tot.sales ? round2((tot.profit / tot.sales) * 100) : 0
  const shownBars = perBar.filter((p) => sfilter === 'all' || (sfilter === 'todo' ? p.checkLines === 0 : p.status === sfilter))
  const unchecked = perBar.filter((p) => inSel(p.bar.id) && p.checkLines === 0).length
  const actions: { key: string; icon: IconName; text: string; n: number; unit: string; bad?: boolean; go: () => void }[] = [
    { key: 'chk', icon: 'alert', text: 'บาร์ที่ยังไม่ส่งเช็คสต็อก', n: unchecked, unit: 'บาร์', bad: true, go: () => { setSfilter('todo'); document.getElementById('dx-status')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) } },
    { key: 'var', icon: 'compare', text: 'รายการส่วนต่างสต็อก', n: tot.varCount, unit: 'รายการ', bad: true, go: () => setDetail({ bar: sel, onlyVar: true }) },
    { key: 'book', icon: 'clock', text: 'Book ค้างเซ็นรับ', n: pendingBooks.length, unit: 'ใบ', go: () => pendingBooks[0] && onOpen('report', pendingBooks[0].bar_id) },
    { key: 'min', icon: 'file', text: 'ต่ำกว่า Min ใน BAR REPORT', n: lowMin.length, unit: 'รายการ', bad: true, go: () => lowMin[0] && onOpen('report', lowMin[0].barId) },
    { key: 'stk', icon: 'warehouse', text: 'คลังกลาง ใกล้หมด / หมด', n: stock.low + stock.out, unit: 'รายการ', bad: stock.out > 0, go: () => onOpen('stock') },
  ]
  const todo = actions.filter((x) => x.n > 0).length

  return (
    <div className="dash">
      {/* ---------- หัวหน้า + แถบควบคุม ---------- */}
      <div className="dx-head no-print">
        <div className="dx-head-t"><h1>แดชบอร์ดภาพรวม</h1><p>ภาพรวมการขาย • สต็อก • การเบิก • ประสิทธิภาพบาร์{loading && ' · กำลังโหลด...'}</p></div>
        <div className="dx-head-r">
          <div className="dx-tabs">{([['day', 'รายวัน'], ['week', 'รายสัปดาห์'], ['month', 'รายเดือน']] as const).map(([id, l]) => <button key={id} className={range === id ? 'on' : ''} onClick={() => setRange(id)}>{l}</button>)}</div>
          <div className="dx-date">
            <button onClick={() => setDate(shiftDate(date, -1))} aria-label="วันก่อนหน้า"><Icon name="left" size={15} /></button>
            <DatePicker value={date} max={todayBkk()} onChange={setDate} />
            <button onClick={() => setDate(shiftDate(date, 1))} disabled={date >= todayBkk()} aria-label="วันถัดไป"><Icon name="right" size={15} /></button>
          </div>
          <Select value={sel} onChange={setSel} minWidth={150} options={[{ value: 'ALL', label: 'ทุกบาร์' }, ...bars.map((x) => ({ value: x.id, label: x.name, sub: x.code }))]} />
          <button className="dx-btn" onClick={() => exportOverview(checks.filter((c) => inSel(c.bar_id)), reqs.filter((r) => inSel(r.bar_id)), byCode, barName, range === 'day' ? 'รายวัน' : range === 'week' ? '7วัน' : 'รายเดือน', range === 'month' ? date.slice(0, 7) : range === 'week' ? `${a}_${b}` : date)}><Icon name="download" size={15} />Excel</button>
          <button className="dx-btn" onClick={() => window.print()} aria-label="พิมพ์"><Icon name="printer" size={15} /></button>
        </div>
      </div>
      {range !== 'day' && <div className="dx-range no-print"><Icon name="calendar" size={14} />{label}</div>}
      <div className="print-title">KATATHANI BAR CONTROL · {label}</div>

      {/* ---------- ตัวเลขหลัก ---------- */}
      <div className="dash-kpis">
        <Kpi icon="chart" tint="t2" label="ยอดขาย POS" value={baht(tot.sales)} delta={pctDelta(tot.sales, prev.sales)} prevWord={prevWord} />
        <Kpi icon="coins" tint="t4" label="กำไรขั้นต้น (ขาย − ต้นทุน)" value={baht(tot.profit)} delta={pctDelta(tot.profit, prev.profit)} prevWord={prevWord} note={tot.sales ? `${margin}% ของยอดขาย` : undefined} />
        <Kpi icon="clipboard" tint="t3" label="รายการที่เช็คสต็อก" value={String(tot.checkLines)} unit="รายการ" sub={`เบิก ${tot.docs} ใบ · ${tot.reqLines} รายการ`} />
        <Kpi icon="check" tint="t5" label="บาร์ที่ส่งเช็คสต็อกแล้ว" value={String(tot.chkBars)} unit={`/ ${barCount} บาร์`} progress={barCount ? (tot.chkBars / barCount) * 100 : 0} />
        <Kpi icon="compare" tint={tot.varValue < 0 ? 'bad' : 't1'} label="มูลค่าส่วนต่างสต็อก" value={baht(tot.varValue)} sub={`${tot.varCount} รายการที่ไม่ตรง`} tone={tot.varValue < 0 ? 'bad' : undefined} />
      </div>

      {/* ---------- กราฟ ---------- */}
      <div className="dx-main">
        <section className="dash-card c7">
          <div className="dash-card-head"><h3><Icon name="trend" size={17} />แนวโน้มยอดขาย (14 วันล่าสุด)</h3>
            <div className="dx-total"><small>ยอดรวม 14 วัน</small><b>{baht(trendTotal)}</b>{trendDelta !== null && <Delta v={trendDelta} />}</div></div>
          <div className="dash-legend inline"><span><i style={{ background: 'var(--s1)' }} />ยอดขาย POS</span><span><i style={{ background: 'var(--s2)' }} />มูลค่าใบเบิก (ต้นทุน)</span><span className="hint">กดที่กราฟเพื่อไปดูวันนั้น</span></div>
          <TrendChart data={trend} current={date} onPick={setDate} />
          <details className="dash-table-view"><summary>ดูเป็นตาราง</summary>
            <table className="dash-tbl small"><thead><tr><th>วันที่</th><th className="r">ยอดขาย ฿</th><th className="r">มูลค่าใบเบิก ฿</th></tr></thead>
              <tbody>{trend.map((t) => <tr key={t.d}><td>{dmy(t.d)}</td><td className="r mono">{money(t.sales)}</td><td className="r mono">{money(t.req)}</td></tr>)}</tbody></table>
          </details>
        </section>

        <section className="dash-card c5">
          <div className="dash-card-head"><h3><Icon name="layers" size={17} />สัดส่วนยอดขาย</h3>
            <div className="dx-mini-seg"><button className={donutBy === 'bar' ? 'on' : ''} onClick={() => setDonutBy('bar')}>ตามบาร์</button><button className={donutBy === 'cat' ? 'on' : ''} onClick={() => setDonutBy('cat')}>ตามหมวด</button></div></div>
          {slices.length ? <Donut rows={slices} /> : <Empty text="ยังไม่มียอดขายในช่วงนี้" />}
        </section>

      {/* ---------- สถานะบาร์ ---------- */}
      <section className="dash-card c5 rs2" id="dx-status">
        <div className="dash-card-head">
          <h3><Icon name="clipboard" size={17} />สถานะบาร์</h3>
          <div className="dx-tools no-print">
            <div className="dash-chips">
              {([['all', 'ทั้งหมด'], ['ok', 'ปกติ'], ['var', 'มียอดต่าง'], ['todo', 'ยังไม่เช็ค']] as const).map(([id, l]) => (
                <button key={id} className={'dash-chip' + (sfilter === id ? ' on' : '')} onClick={() => setSfilter(id)}>{l} <em>{statusCount[id]}</em></button>
              ))}
            </div>
            <button className="dash-link" onClick={() => setDetail({ bar: 'ALL' })}><Icon name="layers" size={13} />ดูข้อมูลทุกบาร์</button>
          </div>
        </div>
        {shownBars.length === 0 ? <Empty text="ไม่มีบาร์ในสถานะนี้" /> : (
          <div className="dx-bars">
            {shownBars.map((p) => (
              <div key={p.bar.id} className={'dx-bar ' + p.status} role="button" tabIndex={0} onClick={() => setDetail({ bar: p.bar.id })} onKeyDown={(e) => e.key === 'Enter' && setDetail({ bar: p.bar.id })}>
                <span className="dx-bar-code">{p.bar.code}</span>
                <b className="dx-bar-name">{p.bar.name}</b>
                <div className="dx-bar-bot">
                  <span className={'dx-bar-st ' + p.status}>{p.status === 'ok' ? <Icon name="check" size={11} /> : p.status === 'var' ? <Icon name="alert" size={11} /> : <i className="dot" />}{p.status === 'ok' ? 'ปกติ' : p.status === 'var' ? `ต่าง ${p.varCount}` : 'ยังไม่เช็ค'}</span>
                  <span className="dx-bar-sales">{p.sales ? <>฿{money(p.sales)}</> : <span className="muted">฿0.00</span>}<Icon name="right" size={12} /></span>
                </div>
                {p.pending > 0 && <span className="dx-bar-book" title="Book ค้างเซ็นรับ"><Icon name="clock" size={11} />Book {p.pending}</span>}
              </div>
            ))}
          </div>
        )}
        <p className="dash-note">รวม {unitWord}: เบิก {tot.reqBars}/{barCount} บาร์ · เช็คสต็อก {tot.chkBars}/{barCount} บาร์ · BAR REPORT {tot.repBars}/{barCount} บาร์</p>
      </section>

      {/* ---------- อันดับ + รายการที่ต้องดำเนินการ ---------- */}
        <section className="dash-card c4">
          <div className="dash-card-head"><h3><Icon name="sparkle" size={17} />อันดับยอดขายตามบาร์</h3>
            <button className="dash-link" onClick={() => setRankAll((v) => !v)}>{rankAll ? 'ดูแค่ 5 อันดับ' : 'ดูทั้งหมด'}</button></div>
          <div className="dash-scroll"><table className="dash-tbl small rank">
            <thead><tr><th>อันดับ</th><th>บาร์</th><th className="r">ยอดขาย</th><th>สัดส่วน</th></tr></thead>
            <tbody>{(rankAll ? ranking : ranking.slice(0, 5)).map((p, i) => {
              const share = allSales ? (p.sales / allSales) * 100 : 0
              return (
                <tr key={p.bar.id} onClick={() => setDetail({ bar: p.bar.id })} tabIndex={0}>
                  <td><span className={'dx-rank r' + (i < 3 ? i + 1 : 0)}>{i + 1}</span></td>
                  <td><b>{p.bar.name}</b></td>
                  <td className="r mono">{p.sales ? money(p.sales) : '–'}</td>
                  <td><span className="dx-share"><i><u style={{ width: `${share}%` }} /></i><em>{p.sales ? round2(share) + '%' : '–'}</em></span></td>
                </tr>
              )
            })}</tbody>
          </table></div>
        </section>

        <section className="dash-card c3">
          <div className="dash-card-head"><h3><Icon name="alert" size={17} />รายการที่ต้องดำเนินการ</h3><span className={'dash-count' + (todo ? ' bad' : ' ok')}>{todo}</span></div>
          <ul className="dx-actions">
            {actions.map((x) => (
              <li key={x.key}><button onClick={x.go} disabled={!x.n}>
                <span className={'dx-act-ico' + (x.n ? (x.bad ? ' bad' : ' warn') : ' ok')}><Icon name={x.n ? x.icon : 'check'} size={16} /></span>
                <span className="dx-act-t">{x.text}</span>
                <span className={'dash-flag ' + (x.n ? (x.bad ? 'bad' : 'warn') : 'ok')}>{x.n} {x.unit}</span>
                <Icon name="arrow" size={14} />
              </button></li>
            ))}
          </ul>
        </section>

      {/* ---------- วิเคราะห์ภาพรวม ---------- */}
      <section className="dash-card c7">
        <div className="dash-card-head"><h3><Icon name="chart" size={17} />วิเคราะห์ภาพรวม</h3></div>
        <div className="dx-ana">
          <Ana icon="trend" tint="t5" label="ยอดขายเฉลี่ย / บาร์" value={baht(tot.salesBars ? tot.sales / tot.salesBars : 0)} sub={`จาก ${tot.salesBars} บาร์ที่มียอดขาย`} />
          <Ana icon="coins" tint="t4" label="อัตรากำไรขั้นต้น" value={`${margin}%`} sub={`กำไร ${baht(tot.profit)}`} />
          <Ana icon="box" tint="t2" label="มูลค่าเบิกต่อยอดขาย" value={tot.sales ? `${round2((tot.reqValue / tot.sales) * 100)}%` : '–'} sub={`เบิก ${baht(tot.reqValue)}`} />
          <Ana icon="clipboard" tint="t3" label="รายการที่ขายได้" value={`${tot.sold}`} sub={`จาก ${tot.checkLines} รายการที่เช็ค`} />
        </div>
      </section>
      </div>

      <div className="dash-grid">
        <section className="dash-card span2">
          <div className="dash-card-head"><h3><Icon name="wine" size={17} />สินค้าขายดี</h3></div>
          {topItems.length ? <Bars rows={topItems.map((x) => ({ k: x.name, l: x.name, v: round2(x.rev), note: `${round2(x.qty)} หน่วย` }))} max={topItems[0].rev} wide /> : <Empty text="ยังไม่มียอดขายในช่วงนี้" />}
        </section>
        <section className="dash-card">
          <div className="dash-card-head"><h3><Icon name="box" size={17} />ยอดขายแยกตามบาร์</h3></div>
          <Bars rows={ranking.map((p) => ({ k: p.bar.id, l: p.bar.name, v: p.sales }))} max={Math.max(1, ...perBar.map((p) => p.sales))} />
        </section>
      </div>

      {/* ---------- ต้องติดตาม ---------- */}
      <div className="dash-grid three">
        <section className="dash-card">
          <div className="dash-card-head"><h3>Book ค้างเซ็นรับ</h3><span className={'dash-count' + (pendingBooks.length ? ' warn' : '')}>{pendingBooks.length}</span></div>
          {pendingBooks.length === 0 ? <Empty ok text="ไม่มีใบค้างเซ็นรับ" /> : (
            <ul className="dash-list">
              {pendingBooks.slice(0, 6).map((k) => (
                <li key={k.id}><button onClick={() => onOpen('report', k.bar_id)}>
                  <span><b>{k.ref_no}</b><small>{barName(k.bar_id)} · {dmy(k.book_date)}</small></span>
                  <span className="dash-flag warn"><Icon name="clock" size={12} />ค้าง {daysBetween(k.book_date, todayBkk())} วัน</span>
                </button></li>
              ))}
            </ul>
          )}
          {pendingBooks.length > 0 && <p className="dash-note">ค้างนานสุด {oldest} วัน</p>}
        </section>

        <section className="dash-card">
          <div className="dash-card-head"><h3>ต่ำกว่า Min ใน BAR REPORT</h3><span className={'dash-count' + (lowMin.length ? ' bad' : '')}>{lowMin.length}</span></div>
          {lowMin.length === 0 ? <Empty ok text="ไม่มีรายการต่ำกว่า Min" /> : (
            <ul className="dash-list">
              {lowMin.slice(0, 6).map((x, i) => (
                <li key={i}><button onClick={() => onOpen('report', x.barId)}>
                  <span><b>{x.name}</b><small>{x.bar}</small></span>
                  <span className="dash-flag bad"><Icon name="alert" size={12} />{x.have}/{x.min} {x.unit}</span>
                </button></li>
              ))}
            </ul>
          )}
          {lowMin.length > 6 && <p className="dash-note">และอีก {lowMin.length - 6} รายการ — ดูทั้งหมดใน BAR REPORT</p>}
        </section>

        <section className="dash-card">
          <div className="dash-card-head"><h3>ส่วนต่างสต็อกสูงสุด</h3><span className={'dash-count' + (topVar.length ? ' bad' : '')}>{tot.varCount}</span></div>
          {topVar.length === 0 ? <Empty ok text="ไม่มีรายการที่ยอดไม่ตรง" /> : (
            <ul className="dash-list">
              {topVar.map((x) => (
                <li key={x.id}><div>
                  <span><b>{x.name}</b><small>{x.bar}</small></span>
                  <span className={'dash-flag ' + (x.variance < 0 ? 'bad' : 'warn')}>{x.variance > 0 ? '+' : ''}{x.variance} · {baht(x.value)}</span>
                </div></li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* ---------- คลังกลาง ---------- */}
      <div className="dash-grid">
        <section className="dash-card span2">
          <div className="dash-card-head"><h3><Icon name="warehouse" size={17} />คลังกลาง · สินค้าใกล้หมด</h3><button className="dash-link" onClick={() => onOpen('stock')}>ดูคลังทั้งหมด <Icon name="arrow" size={13} /></button></div>
          {stock.list.length === 0 ? <Empty ok text="สต็อกทุกรายการเกิน 10" /> : (
            <div className="dash-scroll"><table className="dash-tbl small">
              <thead><tr><th>สินค้า</th><th>หมวด</th><th className="r">คงเหลือ</th><th>สถานะ</th></tr></thead>
              <tbody>{stock.list.map((i) => (
                <tr key={i.code}><td><b>{i.name}</b><small>{i.code}</small></td><td>{i.grp}</td><td className="r mono">{i.soh} {i.unit}</td>
                  <td>{i.soh <= 0 ? <span className="dash-flag bad"><Icon name="alert" size={12} />หมด</span> : <span className="dash-flag warn"><Icon name="alert" size={12} />ต่ำ</span>}</td></tr>
              ))}</tbody></table></div>
          )}
        </section>

        <section className="dash-card">
          <div className="dash-card-head"><h3><Icon name="database" size={17} />ปริมาณข้อมูลในระบบ</h3></div>
          <dl className="dash-facts">
            <div><dt>ใบเบิก {unitWord}</dt><dd>{tot.docs} ใบ</dd></div>
            <div><dt>รายการเบิก</dt><dd>{tot.reqLines}</dd></div>
            <div><dt>ผลเช็คสต็อก</dt><dd>{tot.checkLines}</dd></div>
            <div><dt>BAR REPORT ที่กรอก</dt><dd>{reports.filter((r) => inSel(r.bar_id) && Object.values(r.rows || {}).some(filledRow)).length} ฉบับ</dd></div>
            <div><dt>Book ทั้งหมด / ค้าง</dt><dd>{books.filter((k) => inSel(k.bar_id)).length} / {pendingBooks.length}</dd></div>
            <div><dt>คลัง: รับเข้า · ตัดออก · ปรับ</dt><dd>{mv.receive} · {mv.writeoff} · {mv.adjust}</dd></div>
            <div><dt>มูลค่าสต็อกคลังกลาง</dt><dd>{baht(stock.value)}</dd></div>
            <div><dt>สินค้าในคลัง</dt><dd>{stock.count} รายการ</dd></div>
          </dl>
          <button className="dash-link" onClick={() => onOpen('compare')}>เปรียบเทียบยอดเบิก <Icon name="arrow" size={13} /></button>
        </section>
      </div>

      {detail && <DetailModal bars={bars} items={items} reqs={reqs} checks={checks} barId={detail.bar} date={date} period={range} initVar={detail.onlyVar} onClose={() => setDetail(null)} />}
    </div>
  )
}

/* ================= ชิ้นส่วนย่อย ================= */
function Kpi({ icon, tint, label, value, unit, sub, note, delta, prevWord, progress, tone }: { icon: IconName; tint: string; label: string; value: string; unit?: string; sub?: string; note?: string; delta?: number | null; prevWord?: string; progress?: number; tone?: 'bad' | 'warn' }) {
  return (
    <div className={'dk ' + tint + (tone ? ' ' + tone : '')}>
      <span className="dk-ico"><Icon name={icon} size={22} /></span>
      <div className="dk-body">
        <span className="dk-l">{label}</span>
        <b>{value}{unit && <small className="u"> {unit}</small>}</b>
        {progress !== undefined && <div className="dk-prog"><i><u style={{ width: `${progress}%` }} /></i><em>{Math.round(progress)}%</em></div>}
        {delta !== undefined && (delta === null
          ? <small className="dk-sub">{note || `ยังไม่มีข้อมูล${prevWord || ''}เทียบ`}</small>
          : <small className="dk-sub"><Delta v={delta} />เทียบกับ{prevWord}{note ? ` · ${note}` : ''}</small>)}
        {sub && <small className="dk-sub">{tone === 'bad' && <Icon name="alert" size={12} />}{sub}</small>}
      </div>
    </div>
  )
}
const Delta = ({ v }: { v: number }) => <span className={'dx-delta ' + (v >= 0 ? 'up' : 'down')}>{v >= 0 ? '▲ +' : '▼ '}{v}%</span>
const Ana = ({ icon, tint, label, value, sub }: { icon: IconName; tint: string; label: string; value: string; sub: string }) => (
  <div className={'dx-an dk ' + tint}><span className="dk-ico"><Icon name={icon} size={20} /></span><div><small>{label}</small><b>{value}</b><em>{sub}</em></div></div>
)

const Empty = ({ text, ok }: { text: string; ok?: boolean }) => <div className={'dash-empty' + (ok ? ' ok' : '')}>{ok && <Icon name="checkCircle" size={18} />}{text}</div>

/** โดนัทแสดงสัดส่วนยอดขาย · ตัวเลขและเปอร์เซ็นต์อยู่ในคำอธิบายด้านข้าง */
function Donut({ rows }: { rows: { l: string; v: number; c: string }[] }) {
  const total = rows.reduce((s, r) => s + r.v, 0) || 1
  const [hi, setHi] = useState<number | null>(null)
  const r = 54, C = 2 * Math.PI * r
  let acc = 0
  return (
    <div className="dx-donut">
      <div className="dx-donut-chart">
        <svg viewBox="0 0 140 140" role="img" aria-label="สัดส่วนยอดขาย">
          <circle cx="70" cy="70" r={r} className="trk" />
          {rows.map((x, i) => {
            const len = (x.v / total) * C, off = acc; acc += len
            return <circle key={x.l} cx="70" cy="70" r={r} fill="none" stroke={x.c} strokeWidth={hi === i ? 20 : 16} strokeDasharray={`${Math.max(0, len - (rows.length > 1 ? 2 : 0))} ${C}`} strokeDashoffset={-off} transform="rotate(-90 70 70)" onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)}><title>{x.l}: ฿{money(x.v)} ({round2((x.v / total) * 100)}%)</title></circle>
          })}
        </svg>
        <div className="dx-donut-c"><small>{hi === null ? 'รวม' : rows[hi].l}</small><b>{hi === null ? '฿' + money(total) : '฿' + money(rows[hi].v)}</b></div>
      </div>
      <ul className="dx-legend">
        {rows.map((x, i) => (
          <li key={x.l} className={hi === i ? 'on' : ''} onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)}>
            <i style={{ background: x.c }} /><span>{x.l}</span><em>{round2((x.v / total) * 100)}%</em>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** แท่งแนวนอน: สีเดียว เรียงจากมากไปน้อย ตัวเลขอยู่ท้ายแท่ง */
function Bars({ rows, max, wide }: { rows: { k: string; l: string; v: number; note?: string }[]; max: number; wide?: boolean }) {
  return (
    <div className={'dash-bars' + (wide ? ' wide' : '')}>
      {rows.map((r) => (
        <div className="dash-bar" key={r.k} title={`${r.l}: ฿${money(r.v)}${r.note ? ' · ' + r.note : ''}`}>
          <span className="dash-bar-l">{r.l}</span>
          <div className="dash-bar-t"><div style={{ width: `${r.v > 0 ? Math.max(1.5, (r.v / Math.max(1, max)) * 100) : 0}%` }} /></div>
          <span className="dash-bar-v">{r.v ? money(r.v) : '–'}</span>
        </div>
      ))}
    </div>
  )
}

/** เส้น 2 ชุด (หน่วยเดียวกัน ฿) · เลื่อนเมาส์ดูค่ารายวัน · กดเพื่อเปลี่ยนวันที่ที่ดู */
function TrendChart({ data, current, onPick }: { data: { d: string; sales: number; req: number }[]; current: string; onPick: (d: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(760)
  const k = typeof document === 'undefined' ? 1 : parseFloat(getComputedStyle(document.documentElement).fontSize) / 16
  const H = Math.round(230 * k), L = Math.round(46 * k), R = Math.round(14 * k), T = Math.round(12 * k), B = Math.round(28 * k)
  useEffect(() => {
    const el = box.current; if (!el) return
    const ro = new ResizeObserver(() => setW(Math.max(280, Math.round(el.clientWidth))))
    ro.observe(el); setW(Math.max(280, Math.round(el.clientWidth)))
    return () => ro.disconnect()
  }, [])
  const [hi, setHi] = useState<number | null>(null)
  const maxV = Math.max(1, ...data.flatMap((d) => [d.sales, d.req]))
  const step = (() => { const raw = maxV / 4; const p = Math.pow(10, Math.floor(Math.log10(raw))); const f = raw / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p })()
  const top = step * 4
  const x = (i: number) => L + (i * (W - L - R)) / (data.length - 1)
  const y = (v: number) => T + (1 - v / top) * (H - T - B)
  const path = (k: 'sales' | 'req') => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join(' ')
  const any = data.some((d) => d.sales || d.req)
  const idxAt = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W
    return Math.max(0, Math.min(data.length - 1, Math.round(((px - L) / (W - L - R)) * (data.length - 1))))
  }
  const h = hi === null ? null : data[hi]
  const ci = data.findIndex((d) => d.d === current)
  return (
    <div className="dash-trend" ref={box}>
      {!any && <div className="dash-trend-empty">ยังไม่มีข้อมูลใน 14 วันนี้</div>}
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="แนวโน้มยอดขายและมูลค่าใบเบิก 14 วัน" onMouseMove={(e) => setHi(idxAt(e))} onMouseLeave={() => setHi(null)} onClick={(e) => onPick(data[idxAt(e)].d)} style={{ cursor: 'pointer' }}>
        <defs><linearGradient id="dxArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0891a8" stopOpacity=".22" /><stop offset="1" stopColor="#0891a8" stopOpacity="0" /></linearGradient></defs>
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}><line x1={L} x2={W - R} y1={y(step * i)} y2={y(step * i)} className="g" /><text x={L - 8 * k} y={y(step * i) + 4 * k} textAnchor="end" className="t" style={{ fontSize: 11.5 * k }}>{step * i >= 1000 ? Math.round((step * i) / 1000) + 'k' : step * i}</text></g>
        ))}
        {data.map((d, i) => (i % 2 === 1 || i === data.length - 1) && <text key={d.d} x={x(i)} y={H - 7 * k} textAnchor="middle" className={'t' + (d.d === current ? ' cur' : '')} style={{ fontSize: 11.5 * k }}>{d.d.slice(8)}/{d.d.slice(5, 7)}</text>)}
        {ci >= 0 && <line x1={x(ci)} x2={x(ci)} y1={T} y2={H - B} className="curline" />}
        <path d={`${path('sales')} L${x(data.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill="url(#dxArea)" />
        <path d={path('req')} className="ln s2" style={{ strokeWidth: 2 * k }} /><path d={path('sales')} className="ln s1" style={{ strokeWidth: 2.4 * k }} />
        {data.map((d, i) => <circle key={d.d} cx={x(i)} cy={y(d.sales)} r={3.2 * k} className="pt s1" />)}
        {h && hi !== null && <line x1={x(hi)} x2={x(hi)} y1={T} y2={H - B} className="cross" />}
        {h && hi !== null && <><circle cx={x(hi)} cy={y(h.req)} r={4.5 * k} className="dot s2" /><circle cx={x(hi)} cy={y(h.sales)} r={4.5 * k} className="dot s1" /></>}
      </svg>
      {h && hi !== null && (
        <div className="dash-tip" style={{ left: `${(x(hi) / W) * 100}%` }}>
          <b>{dmy(h.d)}</b>
          <span><i style={{ background: 'var(--s1)' }} />ยอดขาย <em>฿{money(h.sales)}</em></span>
          <span><i style={{ background: 'var(--s2)' }} />ใบเบิก <em>฿{money(h.req)}</em></span>
        </div>
      )}
    </div>
  )
}
