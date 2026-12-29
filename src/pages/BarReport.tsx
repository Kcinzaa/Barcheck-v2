import { useLive } from '../lib/live'
import { mergeRows } from '../lib/mergeRows'
import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../components/Icon'
import BookPanel from '../components/BookPanel'
import { Logo } from '../components/ui'
import { exportXlsx, fileName } from '../lib/excel'
import { useApp } from '../lib/data'
import { formFor, isPcs, type ReportData, type ReportRow } from '../lib/reportTemplate'
import { supabase } from '../lib/supabase'
import { round2, thaiDate } from '../lib/util'

const num = (v: string): number | null => { if (v.trim() === '') return null; const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null }
const show = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(round2(v)))
const hasValue = (r: ReportRow) => Object.values(r).some((v) => v !== null && v !== undefined && v !== '')
/** oz รวม → [ขวด, oz] */
const split = (oz: number, size: number): [number, number] => { const b = Math.floor(oz / size + 1e-9); return [b, round2(oz - b * size)] }
const ozOf = (btl: number | null | undefined, oz: number | null | undefined, size: number) => (btl || 0) * size + (oz || 0)

type Save = 'idle' | 'saving' | 'saved' | 'error'

/**
 * BAR REPORT: ฟอร์มรายงานบาร์ประจำวันตามแบบกระดาษ (REV 1.01.2020) — กรอกในระบบได้เลย
 * Open ดึงจาก Closed ของรายงานวันก่อนหน้าให้อัตโนมัติ (แก้ได้) / Total และส่วนต่างคำนวณให้ / บันทึกอัตโนมัติ
 */
export default function BarReport({ barId, date, canWrite }: { barId: string; date: string; canWrite: boolean }) {
  const { bars, profile } = useApp()
  const bar = bars.find((b) => b.id === barId)
  const form = useMemo(() => formFor(bar), [bar])
  const groups = form.groups
  const par = form.par
  const [q, setQ] = useState('')
  const [onlyLow, setOnlyLow] = useState(false)
  const [data, setData] = useState<ReportData>({})
  const [reportBy, setReportBy] = useState('')
  const [loading, setLoading] = useState(true)
  const [save, setSave] = useState<Save>('idle')
  const dirty = useRef(false)
  const mine = useRef(new Set<string>()) // แถวที่เครื่องนี้แก้เอง
  const live_ = useLive()
  const latest = useRef({ data, reportBy })
  latest.current = { data, reportBy }

  useEffect(() => {
    let live = true
    Promise.all([
      supabase.from('bar_reports').select('*').eq('bar_id', barId).eq('report_date', date),
      supabase.from('bar_reports').select('*').eq('bar_id', barId).lt('report_date', date).order('report_date', { ascending: false }).limit(1),
    ]).then(([cur, prev]: any[]) => {
      // กำลังกรอกค้างอยู่: ไม่ทับของในหน้าจอ รวมกับของเครื่องอื่นตอนบันทึกแทน
      if (!live || dirty.current) return
      const saved: ReportData = cur.data?.[0]?.rows || {}
      const merged: ReportData = { ...saved }
      // Open = Closed ของรายงานวันก่อนหน้า (เฉพาะรายการที่ยังไม่มีข้อมูลวันนี้)
      const pv: ReportData = prev.data?.[0]?.rows || {}
      groups.forEach((g) => g.items.forEach(([name, size]) => {
        if (merged[name] && hasValue(merged[name])) return
        const p = pv[name]
        if (p && (p.cb != null || p.co != null)) {
          const [b, o] = split(ozOf(p.cb, p.co, size), size)
          if (b || o) merged[name] = { ob: b || null, oo: o || null }
        }
      }))
      setData(merged)
      setReportBy(cur.data?.[0]?.report_by || '')
      setLoading(false)
    })
    return () => { live = false }
  }, [barId, date, groups, live_])

  // บันทึกอัตโนมัติหลังหยุดพิมพ์ 1 วินาที
  useEffect(() => {
    if (!dirty.current || !canWrite) return
    const t = setTimeout(async () => {
      setSave('saving')
      const sent = latest.current
      const now = await supabase.from('bar_reports').select('rows').eq('bar_id', barId).eq('report_date', date)
      if (now.error) { setSave('error'); return }
      const rows: ReportData = {}
      Object.entries(mergeRows(sent.data, now.data?.[0]?.rows || {}, mine.current)).forEach(([k, v]) => { if (hasValue(v)) rows[k] = v })
      const by = latest.current.reportBy || profile?.full_name || ''
      const { error } = await supabase.from('bar_reports').upsert(
        [{ report_date: date, bar_id: barId, rows, report_by: by, created_by: profile?.id, updated_at: new Date().toISOString() }],
        { onConflict: 'report_date,bar_id' },
      )
      if (error) { setSave('error'); console.error(error.message) } else {
        // พิมพ์ต่อระหว่างบันทึก: ยังถือว่าค้าง รอบถัดไปจะบันทึกให้
        if (latest.current.data === sent.data && latest.current.reportBy === sent.reportBy) { dirty.current = false; mine.current.clear() }
        setSave('saved'); window.dispatchEvent(new Event('bc-refresh'))
      }
    }, 1000)
    return () => clearTimeout(t)
  }, [data, reportBy, canWrite, date, barId, profile])

  const edit = (name: string, patch: ReportRow) => {
    dirty.current = true; mine.current.add(name); setSave('idle')
    setData((d) => ({ ...d, [name]: { ...d[name], ...patch } }))
  }
  const num_ = (name: string, key: keyof ReportRow) => (e: React.ChangeEvent<HTMLInputElement>) => edit(name, { [key]: num(e.target.value) } as ReportRow)

  const calc = (name: string, size: number, minOz?: number) => {
    const r = data[name] || {}
    const open = ozOf(r.ob, r.oo, size)
    const t1 = open + ((r.ds || 0) + (r.ti || 0)) * size
    const t2 = t1 - (r.to || 0) * size
    const active = hasValue(r) && (r.ob != null || r.oo != null || r.ds != null || r.ti != null || r.to != null)
    const closed = r.cb == null && r.co == null ? null : ozOf(r.cb, r.co, size)
    const expected = r.sale != null && active ? round2(t2 - r.sale) : null
    const diff = closed !== null && expected !== null ? round2(closed - expected) : null
    const low = closed !== null && minOz != null && closed < minOz
    return { t1: active ? split(t1, size) : null, t2: active ? split(t2, size) : null, diff, low }
  }

  const isFilled = (name: string) => { const r = data[name]; return !!r && (r.sale != null || r.cb != null || r.co != null) }
  const filled = useMemo(() => groups.reduce((n, g) => n + g.items.filter(([name]) => isFilled(name)).length, 0), [data, groups])
  const total = groups.reduce((n, g) => n + g.items.length, 0)
  /** รายการที่ Closed ต่ำกว่า Min (ต้องเบิกเพิ่ม) */
  const lowList = useMemo(() => par ? groups.flatMap((g) => g.items.filter(([name, size, p]) => calc(name, size, p?.min).low).map(([name]) => name)) : [], [data, groups, par])
  const lowSet = useMemo(() => new Set(lowList), [lowList])

  const needle = q.trim().toLowerCase()
  const shown = useMemo(() => groups.map((g, gi) => ({
    g, gi, items: g.items.filter(([name]) => (!needle || name.toLowerCase().includes(needle)) && (!onlyLow || lowSet.has(name))),
  })).filter((x) => x.items.length > 0), [groups, needle, onlyLow, lowSet])

  /** เลื่อนตารางไปที่หมวด (ให้หัวหมวดอยู่ใต้หัวตารางที่ค้างอยู่พอดี) */
  const jump = (gi: number) => {
    const row = document.getElementById('brc-' + gi); const sc = row?.closest('.br-scroll') as HTMLElement | null
    if (!row || !sc) return
    sc.scrollIntoView({ block: 'start' })
    const head = sc.querySelector('thead')?.getBoundingClientRect().height || 0
    sc.scrollTop += row.getBoundingClientRect().top - sc.getBoundingClientRect().top - head
  }

  const exportExcel = () => exportXlsx(fileName('BarReport', bar?.name, date), [{
    name: 'BAR REPORT',
    cols: [{ header: 'หมวดหมู่', min: 16 }, { header: 'ITEM', min: 30 }, ...(par ? [{ header: 'Max', fmt: 'qty' as const }, { header: 'Min', fmt: 'qty' as const }] : []), { header: 'Size OZ', fmt: 'qty' }, { header: 'Open Btl.', fmt: 'qty' }, { header: 'Open oz', fmt: 'qty' }, { header: 'Daily Store', fmt: 'qty' }, { header: 'Transfer In', fmt: 'qty' }, { header: 'Total Btl.', fmt: 'qty' }, { header: 'Total oz', fmt: 'qty' }, { header: 'Transfer Out', fmt: 'qty' }, { header: 'Total Btl. (หลังโอนออก)', fmt: 'qty' }, { header: 'Total oz (หลังโอนออก)', fmt: 'qty' }, { header: 'SALE', fmt: 'qty' }, { header: 'Closed Btl.', fmt: 'qty' }, { header: 'Closed oz', fmt: 'qty' }, { header: 'Remark', min: 20 }],
    rows: groups.flatMap((g) => g.items.map(([name, size, p]) => {
      const r = data[name] || {}; const c = calc(name, size, p?.min)
      return [g.name, name, ...(par ? [p?.max ?? null, p?.min ?? null] : []), isPcs(size) ? null : size, r.ob ?? null, r.oo ?? null, r.ds ?? null, r.ti ?? null, c.t1?.[0] ?? null, c.t1?.[1] ?? null, r.to ?? null, c.t2?.[0] ?? null, c.t2?.[1] ?? null, r.sale ?? null, r.cb ?? null, r.co ?? null, r.rm || '']
    })),
  }])

  const cell = (name: string, key: keyof ReportRow, na = false) => na
    ? <td className="br-na" />
    : <td className="br-in"><input inputMode="decimal" value={show((data[name] || {})[key] as number | null)} onChange={num_(name, key)} disabled={!canWrite} aria-label={key} /></td>

  const chip = !canWrite ? <span className="st-chip">ดูอย่างเดียว</span>
    : save === 'saving' ? <span className="st-chip">กำลังบันทึก...</span>
    : save === 'saved' ? <span className="st-chip ok"><Icon name="check" size={13} /> บันทึกแล้ว</span>
    : save === 'error' ? <span className="st-chip bad">บันทึกไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วแก้ช่องใดช่องหนึ่งเพื่อลองใหม่</span>
    : <span className="st-chip">{filled ? `กรอกแล้ว ${filled}/${total} รายการ` : 'กรอกได้เลย — ระบบบันทึกให้อัตโนมัติ'}</span>

  /** สต็อกในบาร์ตอนนี้ (หน่วยขวด/ชิ้น): ถ้านับ Closed แล้วใช้ Closed ไม่งั้นใช้ Total − SALE — ใช้เทียบ Par Stock ในส่วน Book */
  const onHand = (name: string): number | null => {
    const it = groups.flatMap((g) => g.items).find((x) => x[0] === name); if (!it) return null
    const size = it[1]; const r = data[name] || {}
    if (r.cb != null || r.co != null) return round2(ozOf(r.cb, r.co, size) / size)
    const c = calc(name, size)
    return c.t2 ? round2((ozOf(c.t2[0], c.t2[1], size) - (r.sale || 0)) / size) : null
  }

  const cols = par ? 17 : 15
  const widths = par ? [16, 3.5, 5, 4, 5, 5, 5.5, 5.5, 4.5, 4.5, 5, 4.5, 4.5, 5.5, 5, 5, 9] : [17, 4, 5.5, 5.5, 6, 6, 5, 5, 6, 5, 5, 7, 6, 6, 10]

  return (
    <>
      <div className="br-tools no-print">
        {chip}
        {par && (
          <button className={'br-lowchip' + (lowList.length ? ' on' : '') + (onlyLow ? ' sel' : '')} onClick={() => setOnlyLow((v) => !v)} disabled={!lowList.length && !onlyLow}
            title="รายการที่ Closed ต่ำกว่า Min — ควรเบิกเพิ่ม">
            <Icon name="alert" size={14} /> {lowList.length ? `ต่ำกว่า Min ${lowList.length} รายการ` : 'ไม่มีรายการต่ำกว่า Min'}{onlyLow && ' · ดูทั้งหมด'}
          </button>
        )}
        <label className="br-search">
          <Icon name="search" size={15} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหารายการ เช่น GIN, HEINEKEN" aria-label="ค้นหารายการ" />
          {q && <button onClick={() => setQ('')} aria-label="ล้างคำค้น"><Icon name="x" size={14} /></button>}
        </label>
        <div className="row br-actions">
          <button className="btn btn-ghost" onClick={exportExcel}><Icon name="download" size={15} /> Excel</button>
          <button className="btn btn-primary" onClick={() => window.print()}><Icon name="printer" size={15} /> พิมพ์ A4</button>
        </div>
      </div>

      {par && !loading && (
        <nav className="br-jump no-print" aria-label="ไปที่หมวดหมู่">
          {groups.map((g, gi) => {
            const done = g.items.filter(([n]) => isFilled(n)).length
            const lows = g.items.filter(([n]) => lowSet.has(n)).length
            return (
              <button key={g.name} onClick={() => jump(gi)} className={(done === g.items.length ? 'done' : '') + (lows ? ' low' : '')}>
                {g.name}<small>{lows ? `${lows} ต่ำ` : `${done}/${g.items.length}`}</small>
              </button>
            )
          })}
        </nav>
      )}

      <div className="br-sheet">
        <div className="br-head">
          <div className="br-logo"><Logo size={40} /><div><b>KATATHANI</b><span>PHUKET BEACH RESORT</span></div></div>
          <h2 className="br-title">{form.title}{par && bar ? <small>{bar.name}</small> : null}</h2>
          <div className="br-meta">
            <div><span>DATE :</span><b>{thaiDate(date)}</b></div>
            <div><span>OUTLET :</span><b>{bar?.name}</b></div>
            <div><span>REPORT BY :</span><b>{canWrite
              ? <input className="br-by" value={reportBy} placeholder={profile?.full_name || ''} onChange={(e) => { dirty.current = true; setSave('idle'); setReportBy(e.target.value) }} />
              : (reportBy || ' ')}</b></div>
          </div>
        </div>

        {loading ? <div className="br-empty">กำลังโหลด...</div> : (
          <div className={'br-scroll' + (par ? ' tall' : '')}>
            <table className={'br' + (par ? ' br-par' : '')}>
              <colgroup>{widths.map((w, i) => <col key={i} style={{ width: w + '%' }} />)}</colgroup>
              <thead>
                <tr>
                  <th rowSpan={2} className="br-item">ITEM</th>
                  {par && <><th rowSpan={2} className="br-parh" title="จำนวนสูงสุดที่ควรมีในบาร์ (ขวด/ชิ้น)">Max</th><th rowSpan={2} className="br-parh" title="ต่ำสุดก่อนต้องเบิก (oz หรือชิ้น)">Min</th></>}
                  <th rowSpan={2}>Size<br />OZ</th>
                  <th colSpan={2}>Open</th><th rowSpan={2}>Daily<br />Store</th><th rowSpan={2}>Transfer<br />In</th>
                  <th colSpan={2}>Total</th><th rowSpan={2}>Transfer<br />Out</th><th colSpan={2}>Total</th>
                  <th rowSpan={2}>SALE</th><th colSpan={2}>Closed</th><th rowSpan={2} className="br-remark">Remark</th>
                </tr>
                <tr><th>Btl.</th><th>oz</th><th>Btl.</th><th>oz</th><th>Btl.</th><th>oz</th><th>Btl.</th><th>oz</th></tr>
              </thead>
              <tbody>
                {shown.length === 0 && <tr><td colSpan={cols} className="br-none">ไม่พบรายการ{q ? ` "${q}"` : ''}</td></tr>}
                {shown.map(({ g, gi, items }) => [
                  <tr key={'g' + g.name} className="br-cat" id={'brc-' + gi}><td colSpan={cols}>{g.name}{par && <small>{g.items.filter(([n]) => isFilled(n)).length}/{g.items.length}</small>}</td></tr>,
                  ...items.map(([name, size, p]) => {
                    const pcs = isPcs(size)
                    const c = calc(name, size, p?.min)
                    const r = data[name] || {}
                    return (
                      <tr key={name} className={c.low ? 'br-lowrow' : undefined}>
                        <td className="br-item">{name}</td>
                        {par && <><td className="br-par-c">{p?.max ?? ''}</td><td className={'br-par-c br-min' + (c.low ? ' br-low' : '')} title={c.low ? 'Closed ต่ำกว่า Min — ควรเบิกเพิ่ม' : undefined}>{p?.min != null ? (pcs ? p.min : p.min + '/oz') : ''}</td></>}
                        <td>{pcs ? '' : size}</td>
                        {cell(name, 'ob')}{cell(name, 'oo', pcs)}{cell(name, 'ds')}{cell(name, 'ti')}
                        <td className="br-calc">{c.t1 ? show(c.t1[0]) : ''}</td>{pcs ? <td className="br-na" /> : <td className="br-calc">{c.t1 ? show(c.t1[1]) : ''}</td>}
                        {cell(name, 'to')}
                        <td className="br-calc">{c.t2 ? show(c.t2[0]) : ''}</td>{pcs ? <td className="br-na" /> : <td className="br-calc">{c.t2 ? show(c.t2[1]) : ''}</td>}
                        {cell(name, 'sale')}
                        <td className={'br-in' + (c.diff ? ' br-diff' : '')} title={c.diff ? `ผลต่างจากที่ควรเหลือ ${c.diff > 0 ? '+' : ''}${c.diff} ${pcs ? 'ชิ้น' : 'oz'}` : undefined}><input inputMode="decimal" value={show(r.cb)} onChange={num_(name, 'cb')} disabled={!canWrite} aria-label="cb" /></td>
                        {pcs ? <td className="br-na" /> : <td className={'br-in' + (c.diff ? ' br-diff' : '')}><input inputMode="decimal" value={show(r.co)} onChange={num_(name, 'co')} disabled={!canWrite} aria-label="co" /></td>}
                        <td className="br-remark br-in">
                          <input className="br-text" value={r.rm || ''} onChange={(e) => edit(name, { rm: e.target.value })} disabled={!canWrite} placeholder={c.diff ? `${c.diff < 0 ? 'ขาด' : 'เกิน'} ${Math.abs(c.diff)} ${pcs ? 'ชิ้น' : 'oz'}` : c.low ? 'ควรเบิกเพิ่ม' : ''} aria-label="remark" />
                        </td>
                      </tr>
                    )
                  }),
                ])}
              </tbody>
            </table>
          </div>
        )}

        <div className="br-foot">
          <span>{total} รายการ · กรอก SALE/Closed แล้ว {filled}{canWrite && <> · Closed ที่ไม่ตรงกับ (Total − SALE) จะขึ้นสีส้ม{par && ' · Closed ต่ำกว่า Min จะขึ้นสีแดง'}</>}</span>
          <span className="br-rev">REV 1.01.2020 · พิมพ์จากระบบ Barcheck</span>
        </div>
        <div className="br-sign"><div>ผู้จัดทำรายงาน<br /><br />____________________</div><div>ผู้ตรวจสอบ<br /><br />____________________</div></div>
      </div>

      {!loading && <BookPanel barId={barId} canWrite={profile?.role !== 'supervisor'} parGroups={par ? groups : null} onHand={onHand} />}
    </>
  )
}
