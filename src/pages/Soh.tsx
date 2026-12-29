import { tr } from '../i18n/core'
import { useEffect, useMemo, useState } from 'react'
import Icon from '../components/Icon'
import Select from '../components/Select'
import { toast } from '../components/Toast'
import { Segmented } from '../components/ui'
import { useApp } from '../lib/data'
import { readXlsx, exportXlsx, fileName } from '../lib/excel'
import { useLive } from '../lib/live'
import { parseSoh, summarizeSoh, type SohReport } from '../lib/soh'
import { supabase } from '../lib/supabase'
import { todayBkk } from '../lib/util'

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dmy = (d: string) => d.split('-').reverse().join('/')
type Filter = 'have' | 'neg' | 'all'

export default function Soh() {
  const { bars, profile } = useApp()
  const [barId, setBarId] = useState(bars[0]?.id || '')
  const [reports, setReports] = useState<SohReport[] | null>(null)
  const [date, setDate] = useState('')
  const [newDate, setNewDate] = useState(todayBkk())
  const [filter, setFilter] = useState<Filter>('have')
  const [group, setGroup] = useState('')
  const [q, setQ] = useState('')
  const [error, setError] = useState('')
  const [ver, setVer] = useState(0)
  const [busy, setBusy] = useState(false)
  const tick = useLive()
  const bar = bars.find((b) => b.id === barId)

  useEffect(() => {
    let live = true
    supabase.from('soh_reports').select('*').eq('bar_id', barId).order('report_date', { ascending: false }).limit(60).then(({ data, error }: { data: SohReport[] | null; error: { message: string } | null }) => {
      if (!live) return
      setError(error ? (/does not exist/i.test(error.message) ? 'ยังไม่ได้สร้างตาราง soh_reports ในฐานข้อมูล' : error.message) : '')
      if (!error) setReports(data || [])
    })
    return () => { live = false }
  }, [barId, ver, tick])

  const report = reports?.find((r) => r.report_date === date) || reports?.[0]
  const rows = report?.rows || []
  const sum = useMemo(() => summarizeSoh(rows), [report])
  const top = sum.groups[0]?.value || 1
  const list = rows.filter((r) => (filter === 'all' || (filter === 'have' ? r.q > 0 : r.q < 0)) && (!group || r.g === group) && (r.c + ' ' + r.n).toLowerCase().includes(q.trim().toLowerCase()))

  const importFile = async (file: File) => {
    setBusy(true)
    try {
      const parsed = parseSoh(await readXlsx(file))
      if (!parsed.length) throw new Error('ไม่พบรายการสินค้าในไฟล์')
      if (reports?.some((r) => r.report_date === newDate) && !window.confirm(tr(`${bar?.name} วันที่ ${dmy(newDate)} มีรายงานแล้ว นำเข้าทับหรือไม่`))) return
      const { error } = await supabase.from('soh_reports').upsert([{ bar_id: barId, report_date: newDate, rows: parsed, imported_by: profile?.full_name || '' }], { onConflict: 'bar_id,report_date' })
      if (error) throw new Error(error.message)
      setDate(newDate); setVer((v) => v + 1)
      toast(`นำเข้าแล้ว ${parsed.length} รายการ`)
    } catch (e) { toast((e as Error).message, false) } finally { setBusy(false) }
  }

  const excel = () => report && exportXlsx(fileName('SOH', bar?.name, report.report_date), [{
    name: 'SOH',
    cols: [{ header: 'Article No.' }, { header: 'Article' }, { header: 'Item Group' }, { header: 'ACT SOH', fmt: 'money' }, { header: 'Base Unit' }, { header: 'Unit Price', fmt: 'money' }, { header: 'Total', fmt: 'money' }],
    rows: report.rows.map((r) => [r.c, r.n, r.g, r.q, r.u, r.p, r.t]),
  }])

  return (
    <div className="soh">
      <div className="soh-bar">
        <Select value={barId} onChange={(v) => { setBarId(v); setDate(''); setGroup(''); setReports(null) }} options={bars.map((b) => ({ value: b.id, label: b.name }))} />
        {!!reports?.length && <Select value={report?.report_date || ''} onChange={setDate} options={reports.map((r) => ({ value: r.report_date, label: 'รายงาน ' + dmy(r.report_date) }))} />}
        <span className="soh-gap" />
        <label className="soh-date">วันที่ในรายงาน<input className="input" type="date" value={newDate} max={todayBkk()} onChange={(e) => setNewDate(e.target.value)} /></label>
        <label className={'btn btn-primary' + (busy || error ? ' off' : '')}><Icon name="upload" size={15} /> นำเข้าจาก Excel<input type="file" accept=".xlsx" hidden disabled={busy || !!error} onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = '' }} /></label>
        <button className="btn btn-ghost" disabled={!report} onClick={excel}><Icon name="download" size={15} /> Excel</button>
      </div>

      {error ? <div className="empty-box">{error}</div> : !reports ? <div className="empty-box">กำลังโหลด...</div> : !report ? (
        <div className="soh-empty"><Icon name="upload" size={28} /><b>ยังไม่มีรายงาน SOH ของ {bar?.name}</b><span>เลือกวันที่ตามหัวรายงาน แล้วกด "นำเข้าจาก Excel"</span></div>
      ) : (
        <>
          <div className="soh-top">
            <section className="soh-hero">
              <span>มูลค่าคงเหลือ</span>
              <b>฿{money(sum.total)}</b>
              <small>{bar?.name} · ณ วันที่ {dmy(report.report_date)}</small>
              <div className="soh-counts">
                <button onClick={() => setFilter('have')}><strong>{sum.have}</strong>มีของ</button>
                <button onClick={() => setFilter('neg')} className={sum.negative.length ? 'bad' : ''}><strong>{sum.negative.length}</strong>ติดลบ</button>
                <button onClick={() => setFilter('all')}><strong>{rows.length}</strong>ทั้งหมด</button>
              </div>
            </section>
            <section className="soh-card">
              <h3>มูลค่าแยกตามหมวด</h3>
              <div className="soh-groups">
                {sum.groups.map((g) => (
                  <button key={g.name} className={group === g.name ? 'on' : ''} onClick={() => setGroup(group === g.name ? '' : g.name)}>
                    <span>{g.name}</span><i><u style={{ width: Math.max(2, (g.value / top) * 100) + '%' }} /></i><em>{money(g.value)}</em>
                  </button>
                ))}
              </div>
            </section>
            <section className="soh-card">
              <h3>ติดลบ ต้องตรวจสอบ {sum.negative.length > 0 && <span className="soh-neg">{money(sum.negativeValue)}</span>}</h3>
              <p>ระบบบัญชีตัดออกมากกว่าที่มี มักเกิดจากลืมคีย์เบิกหรือโอน หรือคีย์ขายผิดรายการ</p>
              <div className="soh-negs">
                {sum.negative.length === 0 && <div className="soh-ok"><Icon name="check" size={16} /> ไม่มีรายการติดลบ</div>}
                {sum.negative.map((r) => <div key={r.c}><span>{r.n}<small>{r.c}</small></span><b>{money(r.q)} <small>{r.u}</small></b></div>)}
              </div>
            </section>
          </div>

          <div className="soh-tools">
            <input className="input search" placeholder="ค้นหาชื่อหรือรหัส..." value={q} onChange={(e) => setQ(e.target.value)} />
            <Segmented value={filter} onChange={setFilter} options={[{ id: 'have', label: 'มีของ' }, { id: 'neg', label: 'ติดลบ' }, { id: 'all', label: 'ทั้งหมด' }]} />
            {group && <button className="btn btn-ghost btn-sm" onClick={() => setGroup('')}>{group} ✕</button>}
            <span className="soh-count">{list.length} รายการ</span>
          </div>
          <div className="table-wrap soh-table">
            <table>
              <thead><tr><th>รหัส</th><th>รายการ</th><th>หมวด</th><th className="r">คงเหลือ</th><th>หน่วย</th><th className="r">ราคา/หน่วย</th><th className="r">มูลค่า</th></tr></thead>
              <tbody>
                {list.length === 0 && <tr><td colSpan={7} className="empty">ไม่พบรายการ</td></tr>}
                {list.map((r) => (
                  <tr key={r.c} className={r.q < 0 ? 'neg' : ''}>
                    <td className="mono c-code">{r.c}</td><td className="c-name"><b>{r.n}</b></td><td className="c-grp">{r.g}</td>
                    <td className="r mono c-q">{money(r.q)}</td><td className="c-u">{r.u}</td><td className="r mono c-p">{money(r.p)}</td><td className="r mono c-t">{money(r.t)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={6}><b>รวมที่แสดง</b></td><td className="r mono"><b>{money(list.reduce((s, r) => s + r.t, 0))}</b></td></tr></tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
