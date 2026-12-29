import { useLive } from '../lib/live'
import { mergeRows } from '../lib/mergeRows'
import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../components/Icon'
import { Logo } from '../components/ui'
import { exportXlsx, fileName } from '../lib/excel'
import { useApp } from '../lib/data'
import { producePar } from '../lib/par'
import { PRODUCE_TEMPLATE } from '../lib/produceTemplate'
import { supabase } from '../lib/supabase'
import { round2, thaiDate } from '../lib/util'

/** ค่าที่กรอกต่อ 1 รายการ: Open / ซื้อ / รับเข้า / โอนออก / ทิ้ง / ขาย / คงเหลือจริง / Remark */
export interface ProduceRow { op?: number | null; pu?: number | null; ti?: number | null; to?: number | null; sp?: number | null; sa?: number | null; cl?: number | null; rm?: string }
export type ProduceData = Record<string, ProduceRow>
type Save = 'idle' | 'saving' | 'saved' | 'error'

const num = (v: string): number | null => { if (v.trim() === '') return null; const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null }
const show = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(round2(v)))
const has = (r: ProduceRow) => Object.values(r).some((v) => v !== null && v !== undefined && v !== '')
const NUMERIC = ['op', 'pu', 'ti', 'to', 'sp', 'sa', 'cl'] as const

/**
 * รายงานผลไม้และวัตถุดิบสดของแต่ละเอาท์เล็ต (ตามไฟล์ Bar Centrals): ตารางเดียวกันทุกบาร์ ต่างกันที่ Par Stock
 * Open ดึงจากคงเหลือจริงของวันก่อน · คำนวณส่วนต่างและยอดที่ต้องเบิกให้ถึง Par · บันทึกอัตโนมัติ
 */
export default function ProduceReport({ barId, date, canWrite }: { barId: string; date: string; canWrite: boolean }) {
  const { bars, profile } = useApp()
  const bar = bars.find((b) => b.id === barId)
  const par = producePar(barId)
  const hasPar = Object.keys(par).length > 0
  const [data, setData] = useState<ProduceData>({})
  const [reportBy, setReportBy] = useState('')
  const [loading, setLoading] = useState(true)
  const [missing, setMissing] = useState(false)
  const [save, setSave] = useState<Save>('idle')
  const [q, setQ] = useState('')
  const [onlyNeed, setOnlyNeed] = useState(false)
  const dirty = useRef(false)
  const mine = useRef(new Set<string>()) // แถวที่เครื่องนี้แก้เอง
  const live_ = useLive()
  const latest = useRef({ data, reportBy })
  latest.current = { data, reportBy }

  useEffect(() => {
    let live = true
    Promise.all([
      supabase.from('produce_reports').select('*').eq('bar_id', barId).eq('report_date', date),
      supabase.from('produce_reports').select('*').eq('bar_id', barId).lt('report_date', date).order('report_date', { ascending: false }).limit(1),
    ]).then(([cur, prev]: any[]) => {
      // กำลังกรอกค้างอยู่: ไม่ทับของในหน้าจอ รวมกับของเครื่องอื่นตอนบันทึกแทน
      if (!live || dirty.current) return
      if (cur.error) { setMissing(true); setLoading(false); return }
      const merged: ProduceData = { ...(cur.data?.[0]?.rows || {}) }
      const pv: ProduceData = prev.data?.[0]?.rows || {}
      // Open = คงเหลือจริงของรายงานวันก่อน (เฉพาะรายการที่ยังไม่มีข้อมูลวันนี้)
      PRODUCE_TEMPLATE.forEach((g) => g.items.forEach(([no]) => {
        if (merged[no] && has(merged[no])) return
        const p = pv[no]; if (p && p.cl != null) merged[no] = { op: p.cl }
      }))
      setData(merged); setReportBy(cur.data?.[0]?.report_by || ''); setLoading(false)
    })
    return () => { live = false }
  }, [barId, date, live_])

  useEffect(() => {
    if (!dirty.current || !canWrite) return
    const t = setTimeout(async () => {
      setSave('saving')
      const sent = latest.current
      const now = await supabase.from('produce_reports').select('rows').eq('bar_id', barId).eq('report_date', date)
      if (now.error) { setSave('error'); return }
      const rows: ProduceData = {}
      Object.entries(mergeRows(sent.data, now.data?.[0]?.rows || {}, mine.current)).forEach(([k, v]) => { if (has(v)) rows[k] = v })
      const { error } = await supabase.from('produce_reports').upsert(
        [{ report_date: date, bar_id: barId, rows, report_by: latest.current.reportBy || profile?.full_name || '', created_by: profile?.id, updated_at: new Date().toISOString() }],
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

  const edit = (no: string, patch: ProduceRow) => { mine.current.add(no); dirty.current = true; setSave('idle'); setData((d) => ({ ...d, [no]: { ...d[no], ...patch } })) }

  /** ที่ควรเหลือ = Open + ซื้อ + รับเข้า − โอนออก − ทิ้ง − ขาย · ส่วนต่าง = คงเหลือจริง − ที่ควรเหลือ · ต้องเบิก = Par − คงเหลือจริง */
  const calc = (no: string) => {
    const r = data[no] || {}
    const touched = r.op != null || r.pu != null || r.ti != null || r.to != null || r.sp != null || r.sa != null
    const expected = touched ? round2((r.op || 0) + (r.pu || 0) + (r.ti || 0) - (r.to || 0) - (r.sp || 0) - (r.sa || 0)) : null
    const diff = r.cl != null && expected !== null ? round2(r.cl - expected) : null
    const p = par[no]
    const need = r.cl != null && p != null && r.cl < p ? round2(p - r.cl) : null
    return { expected, diff, need }
  }

  const total = PRODUCE_TEMPLATE.reduce((n, g) => n + g.items.length, 0)
  const filled = PRODUCE_TEMPLATE.reduce((n, g) => n + g.items.filter(([no]) => data[no]?.cl != null).length, 0)
  const needList = useMemo(() => PRODUCE_TEMPLATE.flatMap((g) => g.items.filter(([no]) => calc(no).need != null).map(([no]) => no)), [data, barId]) // eslint-disable-line react-hooks/exhaustive-deps
  const needSet = useMemo(() => new Set(needList), [needList])

  const needle = q.trim().toLowerCase()
  const shown = PRODUCE_TEMPLATE.map((g, gi) => ({ g, gi, items: g.items.filter(([no, name]) => (!needle || name.toLowerCase().includes(needle) || no.includes(needle)) && (!onlyNeed || needSet.has(no))) })).filter((x) => x.items.length)

  const exportExcel = () => exportXlsx(fileName('FreshProduceReport', bar?.name, date), [{
    name: 'Produce Report',
    cols: [{ header: 'Item Group', min: 16 }, { header: 'Article No.', min: 12 }, { header: 'Article', min: 38 }, { header: 'Unit', min: 14 }, { header: 'Par Stock', fmt: 'qty' }, { header: 'ยอดยกมา (Open)', fmt: 'qty' }, { header: 'ซื้อ', fmt: 'qty' }, { header: 'รับเข้า (TRF IN)', fmt: 'qty' }, { header: 'โอนออก (TRF OUT)', fmt: 'qty' }, { header: 'ทิ้ง (SPOIL)', fmt: 'qty' }, { header: 'ขาย (SALE)', fmt: 'qty' }, { header: 'คงเหลือจริง (CLOSE)', fmt: 'qty' }, { header: 'ที่ควรเหลือ', fmt: 'qty' }, { header: 'ส่วนต่าง', fmt: 'qty' }, { header: 'ต้องเบิกเพิ่ม', fmt: 'qty' }, { header: 'Remark', min: 20 }],
    rows: PRODUCE_TEMPLATE.flatMap((g) => g.items.map(([no, name, unit]) => {
      const r = data[no] || {}; const c = calc(no)
      return [g.name, no, name, unit, par[no] ?? null, r.op ?? null, r.pu ?? null, r.ti ?? null, r.to ?? null, r.sp ?? null, r.sa ?? null, r.cl ?? null, c.expected, c.diff, c.need, r.rm || '']
    })),
  }])

  const cell = (no: string, key: typeof NUMERIC[number]) => (
    <td className="br-in"><input inputMode="decimal" value={show(data[no]?.[key])} disabled={!canWrite} aria-label={key}
      onChange={(e) => edit(no, { [key]: num(e.target.value) } as ProduceRow)} /></td>
  )

  const chip = !canWrite ? <span className="st-chip">ดูอย่างเดียว</span>
    : save === 'saving' ? <span className="st-chip">กำลังบันทึก...</span>
    : save === 'saved' ? <span className="st-chip ok"><Icon name="check" size={13} /> บันทึกแล้ว</span>
    : save === 'error' ? <span className="st-chip bad">บันทึกไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วแก้ช่องใดช่องหนึ่งเพื่อลองใหม่</span>
    : <span className="st-chip">{filled ? `นับแล้ว ${filled}/${total} รายการ` : 'กรอกได้เลย — ระบบบันทึกให้อัตโนมัติ'}</span>

  if (missing) return <div className="br-empty">ยังไม่ได้สร้างตาราง <code>produce_reports</code> ในฐานข้อมูล — ให้แอดมินรันไฟล์ <code>supabase/migration_produce_reports.sql</code> ใน Supabase SQL Editor หนึ่งครั้ง</div>

  return (
    <>
      <div className="br-tools no-print">
        {chip}
        {hasPar && (
          <button className={'br-lowchip' + (needList.length ? ' on' : '') + (onlyNeed ? ' sel' : '')} onClick={() => setOnlyNeed((v) => !v)} disabled={!needList.length && !onlyNeed} title="รายการที่คงเหลือจริงต่ำกว่า Par Stock">
            <Icon name="alert" size={14} /> {needList.length ? `ต้องเบิกเพิ่ม ${needList.length} รายการ` : 'ไม่มีรายการต่ำกว่า Par'}{onlyNeed && ' · ดูทั้งหมด'}
          </button>
        )}
        <label className="br-search">
          <Icon name="search" size={15} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหารายการ เช่น Lime, มะพร้าว" aria-label="ค้นหารายการ" />
          {q && <button onClick={() => setQ('')} aria-label="ล้างคำค้น"><Icon name="x" size={14} /></button>}
        </label>
        <div className="row br-actions">
          <button className="btn btn-ghost" onClick={exportExcel}><Icon name="download" size={15} /> Excel</button>
          <button className="btn btn-primary" onClick={() => window.print()}><Icon name="printer" size={15} /> พิมพ์ A4</button>
        </div>
      </div>
      {!hasPar && <div className="date-lock warn no-print">บาร์นี้ยังไม่มี Par Stock ในไฟล์ Bar Centrals (ชีตยังว่าง) — กรอกรายงานได้ตามปกติ แต่จะยังไม่คำนวณยอดที่ต้องเบิกเพิ่ม</div>}

      <div className="br-sheet">
        <div className="br-head">
          <div className="br-logo"><Logo size={40} /><div><b>KATATHANI</b><span>PHUKET BEACH RESORT</span></div></div>
          <h2 className="br-title">BAR REPORT<small>{bar?.name}</small></h2>
          <div className="br-meta">
            <div><span>DATE :</span><b>{thaiDate(date)}</b></div>
            <div><span>OUTLET :</span><b>{bar?.name}</b></div>
            <div><span>REPORT BY :</span><b>{canWrite
              ? <input className="br-by" value={reportBy} placeholder={profile?.full_name || ''} onChange={(e) => { dirty.current = true; setSave('idle'); setReportBy(e.target.value) }} />
              : (reportBy || ' ')}</b></div>
          </div>
        </div>

        {loading ? <div className="br-empty">กำลังโหลด...</div> : (
          <div className="br-scroll tall">
            <table className="br br-par pr">
              <colgroup>{[9, 25, 8, 5, 6, 6, 6, 6, 6, 6, 7, 7, 8].map((w, i) => <col key={i} style={{ width: w + '%' }} />)}</colgroup>
              <thead>
                <tr>
                  <th rowSpan={2}>Article<br />No.</th><th rowSpan={2} className="br-item">Article</th><th rowSpan={2}>Unit</th><th rowSpan={2} className="br-parh">Par<br />Stock</th>
                  <th>ยอดยกมา</th><th>ซื้อ</th><th>รับเข้า</th><th>โอนออก</th><th>ทิ้ง</th><th>ขาย</th><th>คงเหลือจริง</th>
                  <th rowSpan={2} className="pr-need">ต้องเบิก<br />เพิ่ม</th><th rowSpan={2} className="br-remark">Remark</th>
                </tr>
                <tr><th>Open</th><th>PURCHASE</th><th>TRF IN</th><th>TRF OUT</th><th>SPOIL</th><th>SALE</th><th>CLOSE</th></tr>
              </thead>
              <tbody>
                {shown.length === 0 && <tr><td colSpan={13} className="br-none">ไม่พบรายการ{q ? ` "${q}"` : ''}</td></tr>}
                {shown.map(({ g, gi, items }) => [
                  <tr key={'g' + g.name} className="br-cat"><td colSpan={13}>{g.name}<small>{g.items.filter(([no]) => data[no]?.cl != null).length}/{g.items.length}</small></td></tr>,
                  ...items.map(([no, name, unit]) => {
                    const c = calc(no); const r = data[no] || {}; const p = par[no]
                    return (
                      <tr key={no} className={c.need != null ? 'br-lowrow' : undefined} data-gi={gi}>
                        <td className="pr-no">{no}</td>
                        <td className="br-item">{name}</td>
                        <td className="pr-unit">{unit}</td>
                        <td className="br-par-c">{p ?? ''}</td>
                        {cell(no, 'op')}{cell(no, 'pu')}{cell(no, 'ti')}{cell(no, 'to')}{cell(no, 'sp')}{cell(no, 'sa')}
                        <td className={'br-in' + (c.diff ? ' br-diff' : '')} title={c.diff ? `ผลต่างจากที่ควรเหลือ (${c.expected}) ${c.diff > 0 ? '+' : ''}${c.diff}` : undefined}>
                          <input inputMode="decimal" value={show(r.cl)} disabled={!canWrite} aria-label="cl" onChange={(e) => edit(no, { cl: num(e.target.value) })} />
                        </td>
                        <td className={'pr-need' + (c.need != null ? ' br-low' : '')}>{c.need ?? ''}</td>
                        <td className="br-remark br-in"><input className="br-text" value={r.rm || ''} disabled={!canWrite} aria-label="remark" onChange={(e) => edit(no, { rm: e.target.value })}
                          placeholder={c.diff ? `${c.diff < 0 ? 'ขาด' : 'เกิน'} ${Math.abs(c.diff)}` : ''} /></td>
                      </tr>
                    )
                  }),
                ])}
              </tbody>
            </table>
          </div>
        )}

        <div className="br-foot">
          <span>{total} รายการ · นับ CLOSE แล้ว {filled}{canWrite && <> · CLOSE ที่ไม่ตรงกับ (Open + ซื้อ + รับเข้า − โอนออก − ทิ้ง − ขาย) จะขึ้นสีส้ม{hasPar && ' · ต่ำกว่า Par จะขึ้นสีแดง'}</>}</span>
          <span className="br-rev">พิมพ์จากระบบ Barcheck</span>
        </div>
        <div className="br-sign"><div>ผู้จัดทำรายงาน<br /><br />____________________</div><div>ผู้ตรวจสอบ<br /><br />____________________</div></div>
      </div>
    </>
  )
}
