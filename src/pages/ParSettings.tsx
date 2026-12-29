import { useLive } from '../lib/live'
import { useEffect, useMemo, useState } from 'react'
import Select from '../components/Select'
import { Segmented } from '../components/ui'
import { toast } from '../components/Toast'
import { useApp } from '../lib/data'
import { loadPars, overridesOf, parTableMissing } from '../lib/par'
import { PRODUCE_PAR, PRODUCE_TEMPLATE } from '../lib/produceTemplate'
import { baseForm, type ItemPar } from '../lib/reportTemplate'
import { supabase } from '../lib/supabase'

interface Row { key: string; name: string; unit: string; group: string; def: ItemPar; cur: ItemPar }
type Edit = { max: string; min: string }
const str = (v: number | undefined) => (v === undefined ? '' : String(v))
const toNum = (s: string) => (s.trim() === '' ? null : Number(s))

/** แก้ Par Stock ของแต่ละบาร์ — ผลไม้/วัตถุดิบสดได้ทุกบาร์ เครื่องดื่มได้เฉพาะบาร์ที่ BAR REPORT มีคอลัมน์ Max/Min */
export default function ParSettings() {
  const { bars } = useApp()
  const [barId, setBarId] = useState(bars[0]?.id || '')
  const [kind, setKind] = useState<'produce' | 'report'>('produce')
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const [ver, setVer] = useState(0)
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  const bar = bars.find((b) => b.id === barId)
  const form = baseForm(bar)
  const tab = form.par ? kind : 'produce'

  const tick = useLive()
  useEffect(() => { loadPars().then(() => setVer((v) => v + 1)) }, [tick])
  useEffect(() => setEdits({}), [barId, tab])

  const rows: Row[] = useMemo(() => {
    const over = overridesOf(barId, tab)
    const make = (key: string, name: string, unit: string, group: string, def: ItemPar): Row => {
      const o = over.get(key)
      return { key, name, unit, group, def, cur: o ? { max: o.max === null ? undefined : Number(o.max), min: o.min === null ? undefined : Number(o.min) } : def }
    }
    return tab === 'produce'
      ? PRODUCE_TEMPLATE.flatMap((g) => g.items.map(([no, name, unit]) => make(no, name, unit, g.name, { max: PRODUCE_PAR[barId]?.[no] })))
      : form.groups.flatMap((g) => g.items.map(([name, size, p]) => make(name, name, size > 1 ? `Max ขวด · Min oz (${size} oz)` : 'ชิ้น', g.name, p || {})))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barId, tab, ver])

  const value = (r: Row): Edit => edits[r.key] || { max: str(r.cur.max), min: str(r.cur.min) }
  const isChanged = (r: Row) => !!edits[r.key] && (edits[r.key].max !== str(r.cur.max) || edits[r.key].min !== str(r.cur.min))
  const changed = rows.filter(isChanged)
  const set = (r: Row, patch: Partial<Edit>) => setEdits((e) => ({ ...e, [r.key]: { ...value(r), ...patch } }))

  const save = async () => {
    const bad = changed.find((r) => [edits[r.key].max, edits[r.key].min].some((s) => s.trim() !== '' && !(Number(s) >= 0)))
    if (bad) return toast('ตัวเลขไม่ถูกต้อง: ' + bad.name, true)
    setBusy(true)
    const upserts: object[] = [], backToDefault: string[] = []
    changed.forEach((r) => {
      const max = toNum(edits[r.key].max), min = tab === 'report' ? toNum(edits[r.key].min) : null
      if (max === (r.def.max ?? null) && min === (r.def.min ?? null)) backToDefault.push(r.key)
      else upserts.push({ bar_id: barId, kind: tab, item_key: r.key, max, min })
    })
    let error: { message: string } | null = null
    if (upserts.length) error = (await supabase.from('par_settings').upsert(upserts, { onConflict: 'bar_id,kind,item_key' })).error
    for (const key of backToDefault) {
      if (error) break
      error = (await supabase.from('par_settings').delete().eq('bar_id', barId).eq('kind', tab).eq('item_key', key)).error
    }
    setBusy(false)
    if (error) return toast('บันทึกไม่สำเร็จ: ' + error.message, true)
    await loadPars(); setEdits({}); setVer((v) => v + 1)
    toast(`บันทึก Par ${changed.length} รายการแล้ว`)
  }

  const needle = q.trim().toLowerCase()
  const shown = rows.filter((r) => !needle || r.name.toLowerCase().includes(needle) || r.key.toLowerCase().includes(needle))
  const groups = [...new Set(shown.map((r) => r.group))]
  const input = (r: Row, f: 'max' | 'min', label: string) => (
    <input className="num-cell" type="number" inputMode="decimal" step="any" min="0" aria-label={label + ' ' + r.name} value={value(r)[f]} placeholder="–" onChange={(e) => set(r, { [f]: e.target.value })} />
  )

  return (
    <>
      {parTableMissing && <div className="date-lock warn">ยังไม่ได้สร้างตาราง Par — ให้แอดมินรันไฟล์ supabase/migration_par.sql ใน Supabase SQL Editor หนึ่งครั้ง</div>}
      <div className="cr-bar">
        <Select value={barId} onChange={setBarId} minWidth={220} options={bars.map((b) => ({ value: b.id, label: b.name }))} />
        {form.par && <Segmented value={tab} onChange={setKind} options={[{ id: 'produce', label: 'ผลไม้และวัตถุดิบ' }, { id: 'report', label: 'เครื่องดื่ม' }]} />}
        <input className="input search" style={{ maxWidth: 240 }} placeholder="ค้นหารายการ" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="cr-gap" />
        <button className="btn btn-primary" disabled={!changed.length || busy || parTableMissing} onClick={save}>{busy ? 'กำลังบันทึก...' : `บันทึก (${changed.length})`}</button>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>รายการ</th><th>หน่วย</th>{tab === 'produce' ? <th className="r">Par</th> : <><th className="r">Max</th><th className="r">Min</th></>}</tr></thead>
          <tbody>
            {groups.map((g) => [
              <tr key={'g' + g} className="grp-row"><td colSpan={tab === 'produce' ? 3 : 4}>{g}</td></tr>,
              ...shown.filter((r) => r.group === g).map((r) => (
                <tr key={r.key} className={isChanged(r) ? 'flag' : undefined}>
                  <td><b>{r.name}</b></td><td className="muted small">{r.unit}</td>
                  <td className="r">{input(r, 'max', tab === 'produce' ? 'Par' : 'Max')}</td>
                  {tab === 'report' && <td className="r">{input(r, 'min', 'Min')}</td>}
                </tr>
              )),
            ])}
          </tbody>
        </table>
      </div>
      <p className="bk-note">ช่องว่าง = ไม่กำหนด Par · เครื่องอื่นจะเห็นค่าใหม่เองภายในไม่กี่วินาที</p>
    </>
  )
}
