import { useEffect, useMemo, useState } from 'react'
import Icon, { type IconName } from '../components/Icon'
import DetailModal from '../components/DetailModal'
import { rangeOf } from '../lib/hooks'
import { useApp } from '../lib/data'
import { exportOverview } from '../lib/overviewExport'
import { formFor, isPcs } from '../lib/reportTemplate'
import { supabase } from '../lib/supabase'
import { metrics, money, round2, shiftDate, thaiDate, todayBkk } from '../lib/util'
import type { Barcheck, Requisition, TransferBook } from '../types'

type Range = 'day' | 'week' | 'month'
type Status = 'none' | 'nocheck' | 'var' | 'ok'
interface ReportRow { bar_id: string; report_date: string; rows: Record<string, { ob?: number | null; oo?: number | null; ds?: number | null; ti?: number | null; to?: number | null; sale?: number | null; cb?: number | null; co?: number | null }> }
interface Movement { id: string; item_code: string; kind: 'receive' | 'writeoff' | 'adjust'; qty: number; created_at: string }

const baht = (n: number) => (n < 0 ? '-฿' : '฿') + money(Math.abs(n))
const dmy = (d: string) => d.split('-').reverse().join('.')
const daysBetween = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000))
const filledRow = (r: ReportRow['rows'][string]) => !!r && (r.sale != null || r.cb != null || r.co != null)
const STATUS_LABEL: Record<Status, string> = { none: 'ยังไม่มีข้อมูล', nocheck: 'ยังไม่เช็คสต็อก', var: 'มียอดต่าง', ok: 'ปกติ' }
/** สีตามหมวดสินค้า (ผ่าน validate_palette แล้ว) — ชิ้นที่ 6 ขึ้นไปรวมเป็น "อื่นๆ" */
const CAT_COLORS = ['#883832', '#2a7fb8', '#e08a1e', '#2e9e82', '#8a6bc0']
const OTHER_COLOR = '#b9ad9a'

/** แดชบอร์ดภาพรวมทั้งระบบ (รวมหน้าสรุปยอดขายเดิม): ยอดขาย · ใบเบิก · เช็คสต็อก · BAR REPORT · Book · คลังกลาง ของทุกบาร์ */
export default function Dashboard({ date, setDate, onOpen }: { date: string; setDate: (d: string) => void; onOpen: (page: 'report' | 'stock' | 'compare', barId?: string) => void }) {
  const { bars, items } = useApp()
  const [range, setRange] = useState<Range>('day')
  const [loading, setLoading] = useState(true)
  const [reqs, setReqs] = useState<Requisition[]>([])
  const [checks, setChecks] = useState<Barcheck[]>([])
  const [reqT, setReqT] = useState<Requisition[]>([])
  const [chkT, setChkT] = useState<Barcheck[]>([])
  const [reports, setReports] = useState<ReportRow[]>([])
  const [books, setBooks] = useState<TransferBook[]>([])
  const [moves, setMoves] = useState<Movement[]>([])
  const [sfilter, setSfilter] = useState<'all' | Status>('all')
  const [detail, setDetail] = useState<string | null>(null)

  const [a, b] = useMemo<[string, string]>(() => range === 'day' ? [date, date] : range === 'week' ? [shiftDate(date, -6), date] : rangeOf(date, 'month'), [range, date])
  const t0 = shiftDate(date, -13)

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
    ]).then(([r, c, rt, ct, rp, bk, mv]: any[]) => {
      if (!live) return
      setReqs(r.data || []); setChecks(c.data || []); setReqT(rt.data || []); setChkT(ct.data || [])
      setReports(rp.data || []); setBooks(bk.error ? [] : bk.data || []); setMoves(mv.error ? [] : mv.data || [])
      setLoading(false)
    })
    return () => { live = false }
  }, [a, b, t0, date])

  const byCode = useMemo(() => new Map(items.map((i) => [i.code, i])), [items])
  const barName = (id: string) => bars.find((x) => x.id === id)?.name || id

  /* ---------- ต่อบาร์ ---------- */
  const perBar = useMemo(() => bars.map((bar) => {
    const rs = reqs.filter((r) => r.bar_id === bar.id)
    const cs = checks.filter((c) => c.bar_id === bar.id)
    const rp = reports.filter((r) => r.bar_id === bar.id)
    let sales = 0, profit = 0, varValue = 0, varCount = 0
    cs.forEach((c) => { const it = byCode.get(c.item_code); if (!it) return; const m = metrics(it, c); sales += m.rev; profit += m.profit; varValue += m.varValue; if (m.variance !== 0) varCount++ })
    const reqValue = rs.reduce((s, r) => s + r.qty * (byCode.get(r.item_code)?.cost || 0), 0)
    const repLines = rp.reduce((s, r) => s + Object.values(r.rows || {}).filter(filledRow).length, 0)
    const pending = books.filter((k) => k.bar_id === bar.id && k.status === 'booked')
    const docs = new Set(rs.map((r) => r.batch_id)).size
    const done = (docs ? 1 : 0) + (cs.length ? 1 : 0) + (repLines ? 1 : 0)
    const status: Status = rs.length + cs.length === 0 ? 'none' : cs.length === 0 ? 'nocheck' : varCount ? 'var' : 'ok'
    return { bar, docs, reqLines: rs.length, reqValue: round2(reqValue), checkLines: cs.length, repLines, pending: pending.length, sales: round2(sales), profit: round2(profit), varValue: round2(varValue), varCount, done, status }
  }), [bars, reqs, checks, reports, books, byCode])

  const tot = useMemo(() => perBar.reduce((t, p) => ({
    sales: t.sales + p.sales, profit: t.profit + p.profit, reqValue: t.reqValue + p.reqValue, docs: t.docs + p.docs, reqLines: t.reqLines + p.reqLines,
    varValue: t.varValue + p.varValue, varCount: t.varCount + p.varCount, checkLines: t.checkLines + p.checkLines, repLines: t.repLines + p.repLines,
    reqBars: t.reqBars + (p.docs ? 1 : 0), chkBars: t.chkBars + (p.checkLines ? 1 : 0), repBars: t.repBars + (p.repLines ? 1 : 0),
  }), { sales: 0, profit: 0, reqValue: 0, docs: 0, reqLines: 0, varValue: 0, varCount: 0, checkLines: 0, repLines: 0, reqBars: 0, chkBars: 0, repBars: 0 }), [perBar])
  const maxSales = Math.max(1, ...perBar.map((p) => p.sales))
  const statusCount = useMemo(() => perBar.reduce((m, p) => ({ ...m, [p.status]: m[p.status] + 1 }), { none: 0, nocheck: 0, var: 0, ok: 0 } as Record<Status, number>), [perBar])

  /* ---------- สินค้า / หมวด ---------- */
  const { topItems, cats, topVar } = useMemo(() => {
    const im = new Map<string, { name: string; rev: number; qty: number }>()
    const cm = new Map<string, number>()
    const vars: { id: string; bar: string; name: string; variance: number; value: number }[] = []
    checks.forEach((c) => {
      const it = byCode.get(c.item_code); if (!it) return
      const m = metrics(it, c)
      const x = im.get(it.code) || { name: it.name, rev: 0, qty: 0 }; x.rev += m.rev; x.qty += c.sale_qty; im.set(it.code, x)
      cm.set(it.grp, (cm.get(it.grp) || 0) + m.rev)
      if (m.variance !== 0) vars.push({ id: c.id, bar: barName(c.bar_id), name: it.name, variance: m.variance, value: m.varValue })
    })
    const sorted = [...cm.entries()].filter(([, v]) => v > 0).sort((p, q) => q[1] - p[1])
    const head = sorted.slice(0, 5), rest = sorted.slice(5).reduce((s, [, v]) => s + v, 0)
    return {
      topItems: [...im.values()].filter((x) => x.rev > 0).sort((p, q) => q.rev - p.rev).slice(0, 8),
      cats: [...head.map(([l, v], i) => ({ l, v: round2(v), c: CAT_COLORS[i] })), ...(rest > 0 ? [{ l: 'อื่นๆ', v: round2(rest), c: OTHER_COLOR }] : [])],
      topVar: vars.sort((p, q) => Math.abs(q.value) - Math.abs(p.value)).slice(0, 6),
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checks, byCode, bars])

  /* ---------- แนวโน้ม 14 วัน ---------- */
  const trend = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const d = shiftDate(date, i - 13)
    let sales = 0, profit = 0
    chkT.filter((c) => c.check_date === d).forEach((c) => { const it = byCode.get(c.item_code); if (!it) return; const m = metrics(it, c); sales += m.rev; profit += m.profit })
    const req = reqT.filter((r) => r.req_date === d).reduce((s, r) => s + r.qty * (byCode.get(r.item_code)?.cost || 0), 0)
    return { d, sales: round2(sales), profit: round2(profit), req: round2(req) }
  }), [chkT, reqT, date, byCode])

  /* ---------- Book ค้างเซ็นรับ ---------- */
  const pendingBooks = useMemo(() => books.filter((k) => k.status === 'booked').sort((p, q) => p.book_date.localeCompare(q.book_date)), [books])
  const oldest = pendingBooks[0] ? daysBetween(pendingBooks[0].book_date, todayBkk()) : 0

  /* ---------- ของต่ำกว่า Min ใน BAR REPORT (วันที่เลือก) ---------- */
  const lowMin = useMemo(() => {
    const out: { bar: string; barId: string; name: string; have: number; min: number; unit: string }[] = []
    reports.filter((r) => r.report_date === b).forEach((rp) => {
      const bar = bars.find((x) => x.id === rp.bar_id); const form = formFor(bar)
      if (!form.par) return
      form.groups.forEach((g) => g.items.forEach(([name, size, p]) => {
        const r = rp.rows?.[name]; if (!r || p?.min == null || (r.cb == null && r.co == null)) return
        const closed = (r.cb || 0) * size + (r.co || 0)
        if (closed < p.min) out.push({ bar: bar!.name, barId: bar!.id, name, have: round2(closed), min: p.min, unit: isPcs(size) ? 'ชิ้น' : 'oz' })
      }))
    })
    return out
  }, [reports, bars, b])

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
  const shownBars = perBar.filter((p) => sfilter === 'all' || p.status === sfilter)

  return (
    <div className="dash">
      {/* ---------- Hero ---------- */}
      <section className="dx-hero">
        <div className="dx-hero-top no-print">
          <span className="dx-eyebrow"><Icon name="calendar" size={14} />{label}{loading && ' · กำลังโหลด...'}</span>
          <div className="dx-hero-tools">
            <div className="dx-pills">{([['day', 'รายวัน'], ['week', '7 วัน'], ['month', 'รายเดือน']] as const).map(([id, l]) => <button key={id} className={range === id ? 'on' : ''} onClick={() => setRange(id)}>{l}</button>)}</div>
            <button className="dx-ghost" onClick={() => exportOverview(checks, reqs, byCode, barName, range === 'day' ? 'รายวัน' : range === 'week' ? '7วัน' : 'รายเดือน', range === 'month' ? date.slice(0, 7) : range === 'week' ? `${a}_${b}` : date)}><Icon name="download" size={14} />Excel</button>
            <button className="dx-ghost" onClick={() => window.print()}><Icon name="printer" size={14} />พิมพ์</button>
          </div>
        </div>
        <div className="dx-hero-body">
          <div className="dx-hero-main">
            <span className="dx-hero-k">ยอดขาย POS รวมทุกบาร์</span>
            <b className="dx-hero-v">{baht(tot.sales)}</b>
            <span className="dx-hero-sub">
              <span className="dx-up"><Icon name="trend" size={14} />กำไรขั้นต้น {baht(tot.profit)}</span>
              {tot.sales > 0 && <span>· {margin}% ของยอดขาย</span>}
            </span>
            <HeroSpark data={trend.map((t) => t.sales)} />
            <span className="dx-hero-cap">ยอดขายย้อนหลัง 14 วัน</span>
          </div>
          <div className="dx-rings" aria-label="ความคืบหน้าของข้อมูลทุกบาร์">
            <Ring n={tot.reqBars} total={bars.length} label="เบิกของ" icon="box" />
            <Ring n={tot.chkBars} total={bars.length} label="เช็คสต็อก" icon="clipboard" />
            <Ring n={tot.repBars} total={bars.length} label="BAR REPORT" icon="file" />
          </div>
        </div>
      </section>

      {/* ---------- ตัวเลขหลัก ---------- */}
      <div className="dash-kpis">
        <Kpi icon="coins" tint="t1" label="กำไรขั้นต้น" value={baht(tot.profit)} sub={tot.sales ? `${margin}% ของยอดขาย` : 'ยังไม่มียอดขาย'} spark={trend.map((t) => t.profit)} />
        <Kpi icon="box" tint="t2" label="มูลค่าใบเบิก (ต้นทุน)" value={baht(tot.reqValue)} sub={`${tot.docs} ใบ · ${tot.reqLines} รายการ`} spark={trend.map((t) => t.req)} />
        <Kpi icon="compare" tint="t3" label="มูลค่าส่วนต่างสต็อก" value={baht(tot.varValue)} sub={`${tot.varCount} รายการไม่ตรง`} tone={tot.varValue < 0 ? 'bad' : undefined} />
        <Kpi icon="clock" tint="t4" label="Book ค้างเซ็นรับ" value={`${pendingBooks.length} ใบ`} sub={pendingBooks.length ? `ค้างนานสุด ${oldest} วัน` : 'ไม่มีใบค้าง'} tone={pendingBooks.length ? 'warn' : undefined} />
        <Kpi icon="warehouse" tint="t5" label="มูลค่าสต็อกคลังกลาง" value={baht(stock.value)} sub={`${stock.count} รายการ · ต่ำ ${stock.low} · หมด ${stock.out}`} tone={stock.out ? 'bad' : undefined} />
      </div>

      {/* ---------- สถานะแต่ละบาร์ ---------- */}
      <section className="dash-card wide">
        <div className="dash-card-head">
          <h3>สถานะแต่ละบาร์ <small>กดการ์ดเพื่อดูรายละเอียด</small></h3>
          <div className="dx-tools no-print">
            <div className="dash-chips">
              {([['all', 'ทั้งหมด', bars.length], ['ok', 'ปกติ', statusCount.ok], ['var', 'มียอดต่าง', statusCount.var], ['nocheck', 'ยังไม่เช็ค', statusCount.nocheck], ['none', 'ไม่มีข้อมูล', statusCount.none]] as const).map(([id, l, n]) => (
                <button key={id} className={'dash-chip' + (sfilter === id ? ' on' : '')} onClick={() => setSfilter(id)}>{l} <em>{n}</em></button>
              ))}
            </div>
            <button className="dash-link" onClick={() => setDetail('ALL')}><Icon name="layers" size={13} />ดูข้อมูลทุกบาร์</button>
          </div>
        </div>
        {shownBars.length === 0 ? <Empty text="ไม่มีบาร์ในสถานะนี้" /> : (
          <div className="dx-bars">
            {shownBars.map((p) => (
              <div key={p.bar.id} className={'dx-bar ' + p.status} role="button" tabIndex={0} onClick={() => setDetail(p.bar.id)} onKeyDown={(e) => e.key === 'Enter' && setDetail(p.bar.id)}>
                <div className="dx-bar-top"><span className="dx-bar-code">{p.bar.code}</span><span className={'dx-bar-st ' + p.status}>{p.status === 'ok' ? <Icon name="check" size={12} /> : p.status === 'var' ? <Icon name="alert" size={12} /> : <Icon name="clock" size={12} />}{STATUS_LABEL[p.status]}{p.status === 'var' && ` (${p.varCount})`}</span></div>
                <b className="dx-bar-name">{p.bar.name}</b>
                <div className="dx-bar-sales">{p.sales ? <>฿{money(p.sales)}</> : <span className="muted">–</span>}</div>
                <div className="dx-bar-steps" aria-label={`เบิกของ ${p.docs ? 'แล้ว' : 'ยัง'} เช็คสต็อก ${p.checkLines ? 'แล้ว' : 'ยัง'} BAR REPORT ${p.repLines ? 'แล้ว' : 'ยัง'}`}>
                  <Step ok={!!p.docs} icon="box" text="เบิก" />
                  <Step ok={!!p.checkLines} icon="clipboard" text="เช็ค" />
                  <Step ok={!!p.repLines} icon="file" text="REPORT" />
                </div>
                <div className="dx-bar-foot">
                  {p.pending ? <span className="dash-flag warn"><Icon name="clock" size={12} />Book {p.pending}</span> : <span />}
                  <button className="dx-open no-print" onClick={(e) => { e.stopPropagation(); onOpen('report', p.bar.id) }} title="เปิด BAR REPORT ของบาร์นี้">BAR REPORT <Icon name="arrow" size={12} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="dash-note">รวม {unitWord}: เบิก {tot.docs} ใบ · เช็คสต็อก {tot.checkLines} รายการ · BAR REPORT {tot.repLines} รายการ · ยอดขาย {baht(tot.sales)}</p>
      </section>

      {/* ---------- กราฟ ---------- */}
      <div className="dash-grid">
        <section className="dash-card span2">
          <div className="dash-card-head"><h3>แนวโน้ม 14 วัน <small>กดจุดเพื่อไปดูวันนั้น</small></h3>
            <div className="dash-legend"><span><i style={{ background: 'var(--s1)' }} />ยอดขาย POS</span><span><i style={{ background: 'var(--s2)' }} />มูลค่าใบเบิก (ต้นทุน)</span></div></div>
          <TrendChart data={trend} current={date} onPick={setDate} />
          <details className="dash-table-view"><summary>ดูเป็นตาราง</summary>
            <table className="dash-tbl small"><thead><tr><th>วันที่</th><th className="r">ยอดขาย ฿</th><th className="r">มูลค่าใบเบิก ฿</th></tr></thead>
              <tbody>{trend.map((t) => <tr key={t.d}><td>{dmy(t.d)}</td><td className="r mono">{money(t.sales)}</td><td className="r mono">{money(t.req)}</td></tr>)}</tbody></table>
          </details>
        </section>

        <section className="dash-card">
          <div className="dash-card-head"><h3>ยอดขายตามหมวดสินค้า</h3></div>
          {cats.length ? <Donut rows={cats} /> : <Empty text="ยังไม่มียอดขายในช่วงนี้" />}
        </section>

        <section className="dash-card">
          <div className="dash-card-head"><h3>ยอดขายแยกตามบาร์</h3></div>
          <Bars rows={[...perBar].sort((p, q) => q.sales - p.sales).map((p) => ({ k: p.bar.id, l: p.bar.name, v: p.sales }))} max={maxSales} />
        </section>

        <section className="dash-card span2">
          <div className="dash-card-head"><h3>สินค้าขายดี</h3></div>
          {topItems.length ? <Bars rows={topItems.map((x) => ({ k: x.name, l: x.name, v: round2(x.rev), note: `${round2(x.qty)} หน่วย` }))} max={topItems[0].rev} wide /> : <Empty text="ยังไม่มียอดขายในช่วงนี้" />}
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
          <div className="dash-card-head"><h3>คลังกลาง · สินค้าใกล้หมด</h3><button className="dash-link" onClick={() => onOpen('stock')}>ดูคลังทั้งหมด <Icon name="arrow" size={13} /></button></div>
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
          <div className="dash-card-head"><h3>ปริมาณข้อมูลในระบบ</h3></div>
          <dl className="dash-facts">
            <div><dt>ใบเบิก {unitWord}</dt><dd>{tot.docs} ใบ</dd></div>
            <div><dt>รายการเบิก</dt><dd>{tot.reqLines}</dd></div>
            <div><dt>ผลเช็คสต็อก</dt><dd>{tot.checkLines}</dd></div>
            <div><dt>BAR REPORT ที่กรอก</dt><dd>{reports.filter((r) => Object.values(r.rows || {}).some(filledRow)).length} ฉบับ</dd></div>
            <div><dt>Book ทั้งหมด / ค้าง</dt><dd>{books.length} / {pendingBooks.length}</dd></div>
            <div><dt>คลัง: รับเข้า · ตัดออก · ปรับ</dt><dd>{mv.receive} · {mv.writeoff} · {mv.adjust}</dd></div>
            <div><dt>สินค้าในคลัง</dt><dd>{stock.count} รายการ</dd></div>
          </dl>
          <button className="dash-link" onClick={() => onOpen('compare')}>เปรียบเทียบยอดเบิก <Icon name="arrow" size={13} /></button>
        </section>
      </div>

      {detail && <DetailModal bars={bars} items={items} reqs={reqs} checks={checks} barId={detail} date={date} period={range} onClose={() => setDetail(null)} />}
    </div>
  )
}

/* ================= ชิ้นส่วนย่อย ================= */
function Kpi({ icon, tint, label, value, sub, tone, spark }: { icon: IconName; tint: string; label: string; value: string; sub: string; tone?: 'bad' | 'warn'; spark?: number[] }) {
  return (
    <div className={'dash-kpi ' + tint + (tone ? ' ' + tone : '')}>
      <div className="dash-kpi-top"><span className="dash-kpi-ico"><Icon name={icon} size={17} /></span>{spark && spark.some((v) => v) && <Spark data={spark} />}</div>
      <span className="dash-kpi-l">{label}</span>
      <b>{value}</b>
      <small>{tone === 'bad' ? <Icon name="alert" size={12} /> : tone === 'warn' ? <Icon name="clock" size={12} /> : null}{sub}</small>
    </div>
  )
}

const Step = ({ ok, icon, text }: { ok: boolean; icon: IconName; text: string }) => (
  <span className={'dx-step' + (ok ? ' ok' : '')}><Icon name={ok ? 'check' : icon} size={12} />{text}</span>
)
const Empty = ({ text, ok }: { text: string; ok?: boolean }) => <div className={'dash-empty' + (ok ? ' ok' : '')}>{ok && <Icon name="checkCircle" size={18} />}{text}</div>

/** วงแหวนความคืบหน้า (n จาก total บาร์) */
function Ring({ n, total, label, icon }: { n: number; total: number; label: string; icon: IconName }) {
  const r = 27, c = 2 * Math.PI * r, f = total ? n / total : 0
  return (
    <div className="dx-ring" title={`${label}: ${n} จาก ${total} บาร์`}>
      <svg viewBox="0 0 68 68" role="img" aria-label={`${label} ${n} จาก ${total} บาร์`}>
        <circle cx="34" cy="34" r={r} className="trk" />
        <circle cx="34" cy="34" r={r} className="val" strokeDasharray={`${f * c} ${c}`} transform="rotate(-90 34 34)" />
      </svg>
      <div className="dx-ring-c"><b>{n}</b><small>/{total}</small></div>
      <span><Icon name={icon} size={12} />{label}</span>
    </div>
  )
}

/** เส้นย่อในการ์ด (ไม่มีแกน) */
function Spark({ data }: { data: number[] }) {
  const W = 84, H = 30, max = Math.max(1, ...data), min = Math.min(0, ...data)
  const x = (i: number) => (i * W) / (data.length - 1), y = (v: number) => 3 + (1 - (v - min) / (max - min || 1)) * (H - 6)
  const d = data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  return <svg className="dash-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden><path d={`${d} L${W},${H} L0,${H} Z`} className="a" /><path d={d} className="l" /><circle cx={x(data.length - 1)} cy={y(data[data.length - 1])} r="2.5" /></svg>
}

/** เส้นย่อใน Hero (สีขาวบนพื้นแดง) */
function HeroSpark({ data }: { data: number[] }) {
  const W = 420, H = 64, max = Math.max(1, ...data)
  const x = (i: number) => (i * W) / (data.length - 1), y = (v: number) => 6 + (1 - v / max) * (H - 12)
  const d = data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  return (
    <svg className="dx-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      <path d={`${d} L${W},${H} L0,${H} Z`} className="a" /><path d={d} className="l" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** โดนัทแสดงสัดส่วนยอดขายตามหมวด · ตัวเลขและเปอร์เซ็นต์อยู่ในคำอธิบายด้านข้าง */
function Donut({ rows }: { rows: { l: string; v: number; c: string }[] }) {
  const total = rows.reduce((s, r) => s + r.v, 0) || 1
  const [hi, setHi] = useState<number | null>(null)
  const r = 54, C = 2 * Math.PI * r
  let acc = 0
  return (
    <div className="dx-donut">
      <div className="dx-donut-chart">
        <svg viewBox="0 0 140 140" role="img" aria-label="สัดส่วนยอดขายตามหมวดสินค้า">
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
  const W = 640, H = 230, L = 46, R = 14, T = 12, B = 26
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
    <div className="dash-trend">
      {!any && <div className="dash-trend-empty">ยังไม่มีข้อมูลใน 14 วันนี้</div>}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="แนวโน้มยอดขายและมูลค่าใบเบิก 14 วัน" onMouseMove={(e) => setHi(idxAt(e))} onMouseLeave={() => setHi(null)} onClick={(e) => onPick(data[idxAt(e)].d)} style={{ cursor: 'pointer' }}>
        <defs><linearGradient id="dxArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#883832" stopOpacity=".22" /><stop offset="1" stopColor="#883832" stopOpacity="0" /></linearGradient></defs>
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}><line x1={L} x2={W - R} y1={y(step * i)} y2={y(step * i)} className="g" /><text x={L - 8} y={y(step * i) + 4} textAnchor="end" className="t">{step * i >= 1000 ? Math.round((step * i) / 1000) + 'k' : step * i}</text></g>
        ))}
        {data.map((d, i) => (i % 2 === 1 || i === data.length - 1) && <text key={d.d} x={x(i)} y={H - 7} textAnchor="middle" className={'t' + (d.d === current ? ' cur' : '')}>{d.d.slice(8)}/{d.d.slice(5, 7)}</text>)}
        {ci >= 0 && <line x1={x(ci)} x2={x(ci)} y1={T} y2={H - B} className="curline" />}
        <path d={`${path('sales')} L${x(data.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill="url(#dxArea)" />
        <path d={path('req')} className="ln s2" /><path d={path('sales')} className="ln s1" />
        {h && hi !== null && <line x1={x(hi)} x2={x(hi)} y1={T} y2={H - B} className="cross" />}
        {h && hi !== null && <><circle cx={x(hi)} cy={y(h.req)} r="4.5" className="dot s2" /><circle cx={x(hi)} cy={y(h.sales)} r="4.5" className="dot s1" /></>}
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
