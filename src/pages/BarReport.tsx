import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../components/Icon'
import { Logo } from '../components/ui'
import { exportXlsx, fileName } from '../lib/excel'
import { useApp } from '../lib/data'
import { REPORT_TEMPLATE, type ReportData, type ReportRow } from '../lib/reportTemplate'
import { supabase } from '../lib/supabase'
import { round2, thaiDate } from '../lib/util'

const num = (v: string): number | null => { if (v.trim() === '') return null; const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null }
const show = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(round2(v)))
const hasValue = (r: ReportRow) => Object.values(r).some((v) => v !== null && v !== undefined && v !== '')
/** oz รวม → [ขวด, oz] */
const split = (oz: number, size: number): [number, number] => { const b = Math.floor(oz / size + 1e-9); return [b, round2(oz - b * size)] }
const ozOf = (btl: number | null | undefined, oz: number | null | undefined, size: number) => (btl || 0) * size + (oz || 0)

type Save = 'idle' | 'saving' | 'saved' | 'error'
type ParRow = { par_max: number | null; par_min: string }

/**
- BAR REPORT: ฟอร์มรายงานบาร์ประจำวันตามแบบกระดาษ (REV 1.01.2020) — กรอกในระบบได้เลย
- Open ดึงจาก Closed ของรายงานวันก่อนหน้าให้อัตโนมัติ (แก้ได้) / Total และส่วนต่างคำนวณให้ / บันทึกอัตโนมัติ
 */
export default function BarReport({ barId, date, canWrite }: { barId: string; date: string; canWrite: boolean }) {
  const { bars, profile } = useApp()
  const bar = bars.find((b) => b.id === barId)
  const isCoconut = barId === 'coconut-bar'
  const [data, setData] = useState<ReportData>({})
  const [parMap, setParMap] = useState<Record<string, ParRow>>({})
  const [reportBy, setReportBy] = useState('')
  const [loading, setLoading] = useState(true)
  const [save, setSave] = useState<Save>('idle')
  const dirty = useRef(false)
  const latest = useRef({ data, reportBy })
  latest.current = { data, reportBy }
  const parTimer = useRef<Record<string, ReturnType<typeof setTimeout>>>({})

  useEffect(() => {
    let live = true
    setLoading(true)
    const reqs: any[] = [
      supabase.from('bar_reports').select('*').eq('bar_id', barId).eq('report_date', date),
      supabase.from('bar_reports').select('*').eq('bar_id', barId).lt('report_date', date).order('report_date', { ascending: false }).limit(1),
    ]
    if (isCoconut) {
      reqs.push(supabase.from('bar_par_settings').select('item_code, par_max, par_min').eq('bar_id', barId))
    }
    Promise.all(reqs).then(([cur, prev, parRes]: any[]) => {
      if (!live) return
      const saved: ReportData = cur.data?.[0]?.rows || {}
      const merged: ReportData = { ...saved }
      // Open = Closed ของรายงานวันก่อนหน้า (เฉพาะรายการที่ยังไม่มีข้อมูลวันนี้)
      const pv: ReportData = prev.data?.[0]?.rows || {}
      REPORT_TEMPLATE.forEach((g) => g.items.forEach(([name, size]) => {
        if (merged[name] && hasValue(merged[name])) return
        const p = pv[name]
        if (p && (p.cb != null || p.co != null)) {
          const [b, o] = split(ozOf(p.cb, p.co, size), size)
          if (b || o) merged[name] = { ob: b || null, oo: o || null }
        }
      }))
      if (isCoconut && parRes?.data) {
        const map: Record<string, ParRow> = {}
        parRes.data.forEach((row: any) => {
          map[row.item_code] = { par_max: row.par_max, par_min: row.par_min || '' }
        })
        setParMap(map)
      } else {
        setParMap({})
      }
      setData(merged)
      setReportBy(cur.data?.[0]?.report_by || '')
      setLoading(false)
    })
    return () => { live = false }
  }, [barId, date, isCoconut])

  // บันทึกอัตโนมัติหลังหยุดพิมพ์ 1 วินาที
  useEffect(() => {
    if (!dirty.current || !canWrite) return
    const t = setTimeout(async () => {
      setSave('saving')
      const rows: ReportData = {}
      Object.entries(latest.current.data).forEach(([k, v]) => { if (hasValue(v)) rows[k] = v })
      const by = latest.current.reportBy || profile?.full_name || ''
      const { error } = await supabase.from('bar_reports').upsert(
        [{ report_date: date, bar_id: barId, rows, report_by: by, created_by: profile?.id, updated_at: new Date().toISOString() }],
        { onConflict: 'report_date,bar_id' },
      )
      if (error) { setSave('error'); console.error(error.message) } else { dirty.current = false; setSave('saved'); window.dispatchEvent(new Event('bc-refresh')) }
    }, 1000)
    return () => clearTimeout(t)
  }, [data, reportBy, canWrite, date, barId, profile])

  // บันทึกค่า MaX / Min/ ของ Coconut Bar ลงตาราง bar_par_settings อัตโนมัติ
  const editPar = (name: string, patch: Partial<ParRow>) => {
    setSave('idle')
    setParMap((prev) => {
      const next: ParRow = { par_max: prev[name]?.par_max ?? null, par_min: prev[name]?.par_min ?? '', ...patch }
      if (parTimer.current[name]) clearTimeout(parTimer.current[name])
      parTimer.current[name] = setTimeout(async () => {
        setSave('saving')
        const { error } = await supabase.from('bar_par_settings').upsert(
          [{ bar_id: barId, item_code: name, par_max: next.par_max, par_min: next.par_min || null }],
          { onConflict: 'bar_id,item_code' },
        )
        if (error) { setSave('error'); console.error(error.message) } else setSave('saved')
      }, 600)
      return { ...prev, [name]: next }
    })
  }

  const edit = (name: string, patch: ReportRow) => {
    dirty.current = true; setSave('idle')
    setData((d) => ({ ...d, [name]: { ...d[name], ...patch } }))
  }
  const num_ = (name: string, key: keyof ReportRow) => (e: React.ChangeEvent<HTMLInputElement>) => edit(name, { [key]: num(e.target.value) } as ReportRow)

  const calc = (name: string, size: number) => {
    const r = data[name] || {}
    const open = ozOf(r.ob, r.oo, size)
    const t1 = open + ((r.ds || 0) + (r.ti || 0)) * size
    const t2 = t1 - (r.to || 0) * size
    const active = hasValue(r) && (r.ob != null || r.oo != null || r.ds != null || r.ti != null || r.to != null)
    const closed = r.cb == null && r.co == null ? null : ozOf(r.cb, r.co, size)
    const expected = r.sale != null && active ? round2(t2 - r.sale) : null
    const diff = closed !== null && expected !== null ? round2(closed - expected) : null
    return { t1: active ? split(t1, size) : null, t2: active ? split(t2, size) : null, diff }
  }

  const filled = useMemo(() => REPORT_TEMPLATE.reduce((n, g) => n + g.items.filter(([name]) => { const r = data[name]; return r && (r.sale != null || r.cb != null || r.co != null) }).length, 0), [data])
  const total = REPORT_TEMPLATE.reduce((n, g) => n + g.items.length, 0)

  const exportExcel = () => exportXlsx(fileName('BarReport', bar?.name, date), [{
    name: 'BAR REPORT',
    cols: [
      { header: 'หมวดหมู่', min: 16 },
      { header: 'ITEM', min: 30 },
      ...(isCoconut ? [{ header: 'MaX', fmt: 'qty' as const }, { header: 'Min/', min: 8 }] : []),
      { header: 'Size OZ', fmt: 'qty' },
      { header: 'Open Btl.', fmt: 'qty' }, { header: 'Open oz', fmt: 'qty' },
      { header: 'Daily Store', fmt: 'qty' }, { header: 'Transfer In', fmt: 'qty' },
      { header: 'Total Btl.', fmt: 'qty' }, { header: 'Total oz', fmt: 'qty' },
      { header: 'Transfer Out', fmt: 'qty' },
      { header: 'Total Btl. (หลังโอนออก)', fmt: 'qty' }, { header: 'Total oz (หลังโอนออก)', fmt: 'qty' },
      { header: 'SALE', fmt: 'qty' },
      { header: 'Closed Btl.', fmt: 'qty' }, { header: 'Closed oz', fmt: 'qty' },
      { header: 'Remark', min: 20 },
    ],
    rows: REPORT_TEMPLATE.flatMap((g) => g.items.map(([name, size]) => {
      const r = data[name] || {}; const c = calc(name, size)
      const p = parMap[name]
      return [
        g.name, name,
        ...(isCoconut ? [p?.par_max ?? null, p?.par_min || ''] : []),
        size, r.ob ?? null, r.oo ?? null, r.ds ?? null, r.ti ?? null, c.t1?.[0] ?? null, c.t1?.[1] ?? null, r.to ?? null, c.t2?.[0] ?? null, c.t2?.[1] ?? null, r.sale ?? null, r.cb ?? null, r.co ?? null, r.rm || '',
      ]
    })),
  }])

  const cell = (name: string, key: keyof ReportRow) => (
    <td className="br-in"><input inputMode="decimal" value={show((data[name] || {})[key] as number | null)} onChange={num_(name, key)} disabled={!canWrite} aria-label={key} /></td>
  )

  const chip = !canWrite ? <span className="st-chip">ดูอย่างเดียว</span>
    : save === 'saving' ? <span className="st-chip">กำลังบันทึก...</span>
    : save === 'saved' ? <span className="st-chip ok"><Icon name="check" size={13} /> บันทึกแล้ว</span>
    : save === 'error' ? <span className="st-chip bad">บันทึกไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วแก้ช่องใดช่องหนึ่งเพื่อลองใหม่</span>
    : <span className="st-chip">{filled ? `กรอกแล้ว ${filled}/${total} รายการ` : 'กรอกได้เลย — ระบบบันทึกให้อัตโนมัติ'}</span>

  const colWidths = isCoconut
    ? [15, 4, 5, 4, 5, 5, 5.5, 5.5, 4.5, 4.5, 5.5, 4.5, 4.5, 6, 5.5, 5.5, 10.5]
    : [17, 4, 5.5, 5.5, 6, 6, 5, 5, 6, 5, 5, 7, 6, 6, 10]
  const totalCols = isCoconut ? 17 : 15

  return (
    <>
      <div className="br-tools no-print">
        {chip}
        <div className="row br-actions">
          <button className="btn btn-ghost" onClick={exportExcel}><Icon name="download" size={15} /> Excel</button>
          <button className="btn btn-primary" onClick={() => window.print()}><Icon name="printer" size={15} /> พิมพ์ A4</button>
        </div>
      </div>

      <div className="br-sheet">
        <div className="br-head">
          <div className="br-logo"><Logo size={40} /><div><b>KATATHANI</b><span>PHUKET BEACH RESORT</span></div></div>
          <h2 className="br-title">BAR REPORT{isCoconut ? ' Coconut Bar' : ''}</h2>
          <div className="br-meta">
            <div><span>DATE :</span><b>{thaiDate(date)}</b></div>
            <div><span>OUTLET :</span><b>{bar?.name}</b></div>
            <div><span>REPORT BY :</span><b>{canWrite
              ? <input className="br-by" value={reportBy} placeholder={profile?.full_name || ''} onChange={(e) => { dirty.current = true; setSave('idle'); setReportBy(e.target.value) }} />
              : (reportBy || ' ')}</b></div>
          </div>
        </div>

        {loading ? <div className="br-empty">กำลังโหลด...</div> : (
          <div className="br-scroll">
            <table className="br">
              <colgroup>{colWidths.map((w, i) => <col key={i} style={{ width: w + '%' }} />)}</colgroup>
              <thead>
                <tr>
                  <th rowSpan={2} className="br-item">ITEM</th>
                  {isCoconut && <th colSpan={2}>Open</th>}
                  <th rowSpan={2}>Size<br />OZ</th>
                  <th colSpan={2}>Open</th><th rowSpan={2}>Daily<br />Store</th><th rowSpan={2}>Transfer<br />In</th>
                  <th colSpan={2}>Total</th><th rowSpan={2}>Transfer<br />Out</th><th colSpan={2}>Total</th>
                  <th rowSpan={2}>SALE</th><th colSpan={2}>Closed</th><th rowSpan={2} className="br-remark">Remark</th>
                </tr>
                <tr>
                  {isCoconut && <><th>MaX</th><th>Min/</th></>}
                  <th>Btl.</th><th>oz</th><th>Btl.</th><th>oz</th><th>Btl.</th><th>oz</th><th>Btl.</th><th>oz</th>
                </tr>
              </thead>
              <tbody>
                {REPORT_TEMPLATE.map((g) => [
                  <tr key={'g' + g.name} className="br-cat"><td colSpan={totalCols}>{g.name}</td></tr>,
                  ...g.items.map(([name, size]) => {
                    const c = calc(name, size)
                    const r = data[name] || {}
                    const p = parMap[name]
                    return (
                      <tr key={name}>
                        <td className="br-item">{name}</td>
                        {isCoconut && (
                          <>
                            <td className="br-in">
                              <input inputMode="decimal" value={show(p?.par_max)} onChange={(e) => editPar(name, { par_max: num(e.target.value) })} disabled={!canWrite} aria-label="max" />
                            </td>
                            <td className="br-in">
                              <input className="br-text" value={p?.par_min || ''} onChange={(e) => editPar(name, { par_min: e.target.value })} disabled={!canWrite} aria-label="min" />
                            </td>
                          </>
                        )}
                        <td>{size}</td>
                        {cell(name, 'ob')}{cell(name, 'oo')}{cell(name, 'ds')}{cell(name, 'ti')}
                        <td className="br-calc">{c.t1 ? show(c.t1[0]) : ''}</td><td className="br-calc">{c.t1 ? show(c.t1[1]) : ''}</td>
                        {cell(name, 'to')}
                        <td className="br-calc">{c.t2 ? show(c.t2[0]) : ''}</td><td className="br-calc">{c.t2 ? show(c.t2[1]) : ''}</td>
                        {cell(name, 'sale')}
                        <td className={'br-in' + (c.diff ? ' br-diff' : '')} title={c.diff ? `ผลต่างจากที่ควรเหลือ ${c.diff > 0 ? '+' : ''}${c.diff} oz` : undefined}><input inputMode="decimal" value={show(r.cb)} onChange={num_(name, 'cb')} disabled={!canWrite} aria-label="cb" /></td>
                        <td className={'br-in' + (c.diff ? ' br-diff' : '')}><input inputMode="decimal" value={show(r.co)} onChange={num_(name, 'co')} disabled={!canWrite} aria-label="co" /></td>
                        <td className="br-remark br-in">
                          <input className="br-text" value={r.rm || ''} onChange={(e) => edit(name, { rm: e.target.value })} disabled={!canWrite} placeholder={c.diff ? `${c.diff < 0 ? 'ขาด' : 'เกิน'} ${Math.abs(c.diff)} oz` : ''} aria-label="remark" />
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
          <span>{total} รายการ · กรอก SALE/Closed แล้ว {filled}{canWrite && <> · Closed ที่ไม่ตรงกับ (Total − SALE) จะขึ้นสีส้ม</>}</span>
          <span className="br-rev">REV 1.01.2020 · พิมพ์จากระบบ Barcheck</span>
        </div>
        <div className="br-sign"><div>ผู้จัดทำรายงาน<br /><br />____________________</div><div>ผู้ตรวจสอบ<br /><br />____________________</div></div>
      </div>
    </>
  )
}
