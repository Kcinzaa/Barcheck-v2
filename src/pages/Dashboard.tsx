import { useEffect, useMemo, useState } from 'react'
import Icon, { type IconName } from '../components/Icon'
import { Segmented } from '../components/ui'
import { rangeOf } from '../lib/hooks'
import { useApp } from '../lib/data'
import { formFor, isPcs } from '../lib/reportTemplate'
import { supabase } from '../lib/supabase'
import { metrics, money, round2, shiftDate, thaiDate, todayBkk } from '../lib/util'
import type { Barcheck, Requisition, TransferBook } from '../types'

type Range = 'day' | 'week' | 'month'
interface ReportRow { bar_id: string; report_date: string; rows: Record<string, { ob?: number | null; oo?: number | null; ds?: number | null; ti?: number | null; to?: number | null; sale?: number | null; cb?: number | null; co?: number | null }> }
interface Movement { id: string; item_code: string; kind: 'receive' | 'writeoff' | 'adjust'; qty: number; created_at: string }

const baht = (n: number) => (n < 0 ? '-฿' : '฿') + money(Math.abs(n))
const dmy = (d: string) => d.split('-').reverse().join('.')
const daysBetween = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000))
const filledRow = (r: ReportRow['rows'][string]) => !!r && (r.sale != null || r.cb != null || r.co != null)

/** แดชบอร์ดภาพรวมทั้งระบบ: ใบเบิก · เช็คสต็อก · BAR REPORT · Book · คลังกลาง ของทุกบาร์ในหน้าเดียว */
export default function Dashboard({ date, onOpen }: { date: string; onOpen: (page: 'report' | 'stock' | 'overview' | 'compare', barId?: string) => void }) {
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
    const checkDays = new Set(cs.map((c) => c.check_date)).size
    const repDays = rp.filter((r) => Object.values(r.rows || {}).some(filledRow)).length
    const done = (docs ? 1 : 0) + (cs.length ? 1 : 0) + (repLines ? 1 : 0)
    return { bar, docs, reqLines: rs.length, reqValue: round2(reqValue), checkLines: cs.length, checkDays, repLines, repDays, pending: pending.length, sales: round2(sales), profit: round2(profit), varValue: round2(varValue), varCount, done }
  }), [bars, reqs, checks, reports, books, byCode])

  const tot = useMemo(() => perBar.reduce((t, p) => ({
    sales: t.sales + p.sales, profit: t.profit + p.profit, reqValue: t.reqValue + p.reqValue, docs: t.docs + p.docs, reqLines: t.reqLines + p.reqLines,
    varValue: t.varValue + p.varValue, varCount: t.varCount + p.varCount, checkLines: t.checkLines + p.checkLines, repLines: t.repLines + p.repLines,
    reqBars: t.reqBars + (p.docs ? 1 : 0), chkBars: t.chkBars + (p.checkLines ? 1 : 0), repBars: t.repBars + (p.repLines ? 1 : 0),
  }), { sales: 0, profit: 0, reqValue: 0, docs: 0, reqLines: 0, varValue: 0, varCount: 0, checkLines: 0, repLines: 0, reqBars: 0, chkBars: 0, repBars: 0 }), [perBar])
  const maxSales = Math.max(1, ...perBar.map((p) => p.sales))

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
    return {
      topItems: [...im.values()].filter((x) => x.rev > 0).sort((p, q) => q.rev - p.rev).slice(0, 8),
      cats: [...cm.entries()].filter(([, v]) => v > 0).sort((p, q) => q[1] - p[1]).slice(0, 8),
      topVar: vars.sort((p, q) => Math.abs(q.value) - Math.abs(p.value)).slice(0, 6),
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checks, byCode, bars])

  /* ---------- แนวโน้ม 14 วัน ---------- */
  const trend = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const d = shiftDate(date, i - 13)
    const sales = chkT.filter((c) => c.check_date === d).reduce((s, c) => { const it = byCode.get(c.item_code); return it ? s + metrics(it, c).rev : s }, 0)
    const req = reqT.filter((r) => r.req_date === d).reduce((s, r) => s + r.qty * (byCode.get(r.item_code)?.cost || 0), 0)
    return { d, sales: round2(sales), req: round2(req) }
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

  return (
    <div className="dash">
      <div className="dash-head no-print">
        <p className="dash-label"><Icon name="calendar" size={15} />{label}{loading && ' · กำลังโหลด...'}</p>
        <Segmented value={range} onChange={setRange} options={[{ id: 'day', label: 'รายวัน' }, { id: 'week', label: '7 วัน' }, { id: 'month', label: 'รายเดือน' }]} />
      </div>

      {/* ---------- ตัวเลขหลัก ---------- */}
      <div className="dash-kpis">
        <Kpi icon="chart" label="ยอดขาย POS" value={baht(tot.sales)} sub={`${tot.checkLines} รายการที่เช็ค`} />
        <Kpi icon="coins" label="กำไรขั้นต้น" value={baht(tot.profit)} sub={tot.sales ? `${round2((tot.profit / tot.sales) * 100)}% ของยอดขาย` : 'ยังไม่มียอดขาย'} />
        <Kpi icon="box" label="มูลค่าใบเบิก (ต้นทุน)" value={baht(tot.reqValue)} sub={`${tot.docs} ใบ · ${tot.reqLines} รายการ`} />
        <Kpi icon="compare" label="มูลค่าส่วนต่างสต็อก" value={baht(tot.varValue)} sub={`${tot.varCount} รายการไม่ตรง`} tone={tot.varValue < 0 ? 'bad' : undefined} />
        <Kpi icon="clock" label="Book ค้างเซ็นรับ" value={`${pendingBooks.length} ใบ`} sub={pendingBooks.length ? `ค้างนานสุด ${oldest} วัน` : 'ไม่มีใบค้าง'} tone={pendingBooks.length ? 'warn' : undefined} />
        <Kpi icon="warehouse" label="มูลค่าสต็อกคลังกลาง" value={baht(stock.value)} sub={`${stock.count} รายการ · ต่ำ ${stock.low} · หมด ${stock.out}`} tone={stock.out ? 'bad' : undefined} />
      </div>

      {/* ---------- ความครบถ้วนของข้อมูลทุกบาร์ ---------- */}
      <section className="dash-card wide">
        <div className="dash-card-head">
          <h3>ความคืบหน้าและตัวเลขของทุกบาร์</h3>
          <div className="dash-chips">
            <span className="dash-chip"><Icon name="box" size={13} />เบิกของ {tot.reqBars}/{bars.length}</span>
            <span className="dash-chip"><Icon name="clipboard" size={13} />เช็คสต็อก {tot.chkBars}/{bars.length}</span>
            <span className="dash-chip"><Icon name="file" size={13} />BAR REPORT {tot.repBars}/{bars.length}</span>
          </div>
        </div>
        <div className="dash-scroll">
          <table className="dash-tbl">
            <thead><tr><th>บาร์</th><th>เบิกของ</th><th>เช็คสต็อก</th><th>BAR REPORT</th><th className="r">Book ค้าง</th><th className="r">ยอดขาย</th><th className="r">ส่วนต่าง</th><th>ความครบ</th></tr></thead>
            <tbody>
              {perBar.map((p) => (
                <tr key={p.bar.id} onClick={() => onOpen('report', p.bar.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen('report', p.bar.id)}>
                  <td><b>{p.bar.name}</b><small>{p.bar.code}</small></td>
                  <td><Done ok={!!p.docs} text={p.docs ? `${p.docs} ใบ · ${p.reqLines} รายการ` : 'ไม่มี'} /></td>
                  <td><Done ok={!!p.checkLines} text={p.checkLines ? (range === 'day' ? `${p.checkLines} รายการ` : `${p.checkDays} วัน · ${p.checkLines} รายการ`) : 'ยังไม่ส่ง'} /></td>
                  <td><Done ok={!!p.repLines} text={p.repLines ? (range === 'day' ? `${p.repLines} รายการ` : `${p.repDays} ฉบับ · ${p.repLines} รายการ`) : 'ยังไม่กรอก'} /></td>
                  <td className="r">{p.pending ? <span className="dash-flag warn"><Icon name="clock" size={12} />{p.pending} ใบ</span> : <span className="muted">–</span>}</td>
                  <td className="r mono">{p.sales ? money(p.sales) : '–'}</td>
                  <td className="r mono">{p.checkLines ? (p.varCount ? <span className="dash-flag bad"><Icon name="alert" size={12} />{money(p.varValue)}</span> : <span className="dash-flag ok"><Icon name="check" size={12} />ตรง</span>) : '–'}</td>
                  <td><Meter n={p.done} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td>รวม {unitWord}</td><td>{tot.docs} ใบ</td><td>{tot.checkLines} รายการ</td><td>{tot.repLines} รายการ</td><td className="r">{pendingBooks.length} ใบ</td><td className="r mono">{money(tot.sales)}</td><td className="r mono">{money(tot.varValue)}</td><td /></tr></tfoot>
          </table>
        </div>
        <p className="dash-note">กดแถวเพื่อเปิด BAR REPORT ของบาร์นั้น · ความครบนับจาก เบิกของ / เช็คสต็อก / BAR REPORT ที่มีข้อมูลในช่วงที่เลือก</p>
      </section>

      {/* ---------- กราฟ ---------- */}
      <div className="dash-grid">
        <section className="dash-card span2">
          <div className="dash-card-head"><h3>แนวโน้ม 14 วัน</h3>
            <div className="dash-legend"><span><i style={{ background: 'var(--s1)' }} />ยอดขาย POS</span><span><i style={{ background: 'var(--s2)' }} />มูลค่าใบเบิก (ต้นทุน)</span></div></div>
          <TrendChart data={trend} />
          <details className="dash-table-view"><summary>ดูเป็นตาราง</summary>
            <table className="dash-tbl small"><thead><tr><th>วันที่</th><th className="r">ยอดขาย ฿</th><th className="r">มูลค่าใบเบิก ฿</th></tr></thead>
              <tbody>{trend.map((t) => <tr key={t.d}><td>{dmy(t.d)}</td><td className="r mono">{money(t.sales)}</td><td className="r mono">{money(t.req)}</td></tr>)}</tbody></table>
          </details>
        </section>

        <section className="dash-card">
          <div className="dash-card-head"><h3>ยอดขายแยกตามบาร์</h3></div>
          <Bars rows={[...perBar].sort((p, q) => q.sales - p.sales).map((p) => ({ k: p.bar.id, l: p.bar.name, v: p.sales }))} max={maxSales} />
        </section>

        <section className="dash-card">
          <div className="dash-card-head"><h3>ยอดขายตามหมวดสินค้า</h3></div>
          {cats.length ? <Bars rows={cats.map(([l, v]) => ({ k: l, l, v: round2(v) }))} max={cats[0][1]} /> : <Empty text="ยังไม่มียอดขายในช่วงนี้" />}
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
          <button className="dash-link" onClick={() => onOpen('overview')}>ไปหน้าสรุปยอดขายและ Excel <Icon name="arrow" size={13} /></button>
        </section>
      </div>
    </div>
  )
}

/* ================= ชิ้นส่วนย่อย ================= */
function Kpi({ icon, label, value, sub, tone }: { icon: IconName; label: string; value: string; sub: string; tone?: 'bad' | 'warn' }) {
  return (
    <div className={'dash-kpi' + (tone ? ' ' + tone : '')}>
      <span className="dash-kpi-ico"><Icon name={icon} size={17} /></span>
      <div><span>{label}</span><b>{value}</b><small>{sub}</small></div>
    </div>
  )
}
const Done = ({ ok, text }: { ok: boolean; text: string }) => (
  <span className={'dash-done' + (ok ? ' ok' : '')}><Icon name={ok ? 'check' : 'clock'} size={13} />{text}</span>
)
const Meter = ({ n }: { n: number }) => (
  <span className="dash-meter" title={`${n}/3`} aria-label={`ครบ ${n} จาก 3`}>{[0, 1, 2].map((i) => <i key={i} className={i < n ? 'on' : ''} />)}<em>{n}/3</em></span>
)
const Empty = ({ text, ok }: { text: string; ok?: boolean }) => <div className={'dash-empty' + (ok ? ' ok' : '')}>{ok && <Icon name="checkCircle" size={18} />}{text}</div>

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

/** เส้น 2 ชุด (หน่วยเดียวกัน ฿) · เลื่อนเมาส์ดูค่ารายวัน */
function TrendChart({ data }: { data: { d: string; sales: number; req: number }[] }) {
  const W = 640, H = 220, L = 46, R = 14, T = 12, B = 26
  const [hi, setHi] = useState<number | null>(null)
  const maxV = Math.max(1, ...data.flatMap((d) => [d.sales, d.req]))
  const step = (() => { const raw = maxV / 4; const p = Math.pow(10, Math.floor(Math.log10(raw))); const f = raw / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p })()
  const top = step * 4
  const x = (i: number) => L + (i * (W - L - R)) / (data.length - 1)
  const y = (v: number) => T + (1 - v / top) * (H - T - B)
  const path = (k: 'sales' | 'req') => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join(' ')
  const any = data.some((d) => d.sales || d.req)
  const move = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W
    setHi(Math.max(0, Math.min(data.length - 1, Math.round(((px - L) / (W - L - R)) * (data.length - 1)))))
  }
  const h = hi === null ? null : data[hi]
  return (
    <div className="dash-trend">
      {!any && <div className="dash-trend-empty">ยังไม่มีข้อมูลใน 14 วันนี้</div>}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="แนวโน้มยอดขายและมูลค่าใบเบิก 14 วัน" onMouseMove={move} onMouseLeave={() => setHi(null)}>
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}><line x1={L} x2={W - R} y1={y(step * i)} y2={y(step * i)} className="g" /><text x={L - 8} y={y(step * i) + 4} textAnchor="end" className="t">{step * i >= 1000 ? Math.round((step * i) / 1000) + 'k' : step * i}</text></g>
        ))}
        {data.map((d, i) => (i % 2 === 1 || i === data.length - 1) && <text key={d.d} x={x(i)} y={H - 7} textAnchor="middle" className="t">{d.d.slice(8)}/{d.d.slice(5, 7)}</text>)}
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
