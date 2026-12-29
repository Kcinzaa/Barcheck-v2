import { locale } from '../i18n/core'
import { useLive } from '../lib/live'
import Select from '../components/Select'
import Icon from '../components/Icon'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Pager from '../components/Pager'
import CountImport from '../components/CountImport'
import { Chips, Modal } from '../components/ui'
import { toast } from '../components/Toast'
import { useApp } from '../lib/data'
import { supabase } from '../lib/supabase'
import { exportXlsx, fileName, readXlsx, type CellValue } from '../lib/excel'
import { money, round2, todayBkk } from '../lib/util'
import type { Item, StockMovement } from '../types'

const empty: Partial<Item> = { unit: 'Each', size: 1, soh: 0, cost: 0, price: 0 }
const KIND: Record<string, string> = { receive: 'รับเข้า', writeoff: 'ตัดออก', adjust: 'ปรับยอด' }

/** คลังสินค้า: supervisor ดูได้อย่างเดียว, admin รับเข้า/ตัดออก/ปรับยอด/แก้ราคา/เพิ่ม/นำเข้า */
export default function Stock({ editable }: { editable: boolean }) {
  const { items, reloadItems } = useApp()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('ALL')
  const [sf, setSf] = useState<'all' | 'low' | 'out' | 'noprice'>('all')
  const [sort, setSort] = useState<'name' | 'stock' | 'value' | 'code'>('name')
  const [price, setPrice] = useState<Record<string, Partial<Item>>>({})
  const [nw, setNw] = useState<Partial<Item> | null>(null)
  const [hist, setHist] = useState<Item | null>(null)
  const [moves, setMoves] = useState<StockMovement[]>([])
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(50)

  const cats = useMemo(() => [...new Set(items.map((i) => i.grp))], [items])
  const list = items.filter((i) => (cat === 'ALL' || i.grp === cat) &&
    (sf === 'all' || (sf === 'low' && i.soh > 0 && i.soh < 10) || (sf === 'out' && i.soh <= 0) || (sf === 'noprice' && (!i.price || !i.cost))) &&
    (!q || i.name.toLowerCase().includes(q.toLowerCase()) || i.code.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => sort === 'stock' ? b.soh - a.soh : sort === 'value' ? b.soh * b.price - a.soh * a.price : sort === 'code' ? a.code.localeCompare(b.code) : a.name.localeCompare(b.name))
  const value = items.reduce((s, i) => s + i.soh * i.cost, 0)
  const retail = items.reduce((s, i) => s + i.soh * i.price, 0)
  const lowCount = items.filter((i) => i.active && i.soh < 10).length

  const loadMoves = useCallback(async (code: string) => {
    const { data } = await supabase.from('stock_movements').select('*').eq('item_code', code).order('created_at', { ascending: false }).limit(50)
    setMoves((data as StockMovement[]) || [])
  }, [])
  const tick = useLive()
  useEffect(() => { if (hist) loadMoves(hist.code) }, [hist, loadMoves, tick])
  useEffect(() => setPage(1), [q, cat, sf, sort])

  const move = async (it: Item, kind: 'receive' | 'writeoff' | 'adjust', qty: number, note = '') => {
    if (!qty) return
    const { error } = await supabase.from('stock_movements').insert({ item_code: it.code, kind, qty, note })
    if (error) return toast(error.message, true)
    await reloadItems()
    toast(`${KIND[kind]} ${it.name}: ${qty > 0 ? '+' : ''}${qty} ${it.unit}`)
  }

  const savePrice = async (code: string) => {
    const { error } = await supabase.from('items').update(price[code]).eq('code', code)
    if (error) return toast(error.message, true)
    setPrice(({ [code]: _, ...rest }) => rest); await reloadItems(); toast('อัปเดตราคาแล้ว')
  }
  const add = async () => {
    if (!nw?.code || !nw.name || !nw.grp) return toast('กรอกรหัส ชื่อ และหมวดหมู่ให้ครบ', true)
    const { soh = 0, ...rest } = nw
    const { error } = await supabase.from('items').insert({ ...rest, soh: 0 })
    if (error) return toast(error.message, true)
    if (soh > 0) await supabase.from('stock_movements').insert({ item_code: nw.code, kind: 'receive', qty: soh, note: 'สต็อกเริ่มต้น' })
    setNw(null); await reloadItems(); toast('เพิ่มสินค้าแล้ว')
  }

  const exportExcel = () => exportXlsx(fileName('คลังสินค้า', todayBkk()), [{
    name: 'คลังสินค้า',
    cols: [{ header: 'รหัสสินค้า', min: 12 }, { header: 'หมวดหมู่', min: 16 }, { header: 'ชื่อสินค้า', min: 30 }, { header: 'หน่วย', min: 10 }, { header: 'ขนาด (oz/หน่วย)', fmt: 'qty' }, { header: 'ต้นทุน (฿)', fmt: 'money' }, { header: 'ราคาขาย (฿)', fmt: 'money' }, { header: 'สต็อกคงเหลือ', fmt: 'qty' }, { header: 'มูลค่าตามราคาขาย (฿)', fmt: 'money' }],
    rows: items.map((i) => [i.code, i.grp, i.name, i.unit, i.size, i.cost, i.price, i.soh, round2(i.soh * i.price)]),
  }])

  /** นำเข้าจาก .xlsx (ไฟล์ที่ส่งออกจากหน้านี้) หรือ .csv — คอลัมน์: รหัส, หมวด, ชื่อ, หน่วย, ขนาด, ต้นทุน, ราคาขาย (สต็อกไม่ถูกแก้) */
  const importFile = async (f: File) => {
    let table: CellValue[][]
    if (/\.xlsx$/i.test(f.name)) table = await readXlsx(f)
    else table = (await f.text()).replace(/^\ufeff/, '').split(/\r?\n/).filter(Boolean).map((l) => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"')))
    const rows = table.slice(1).filter((c) => c[0] && c[2]).map((c) => ({ code: String(c[0]).trim(), grp: String(c[1] || 'อื่นๆ'), name: String(c[2]), unit: String(c[3] || 'Each'), size: +(c[4] ?? 1) || 1, cost: +(c[5] ?? 0) || 0, price: +(c[6] ?? 0) || 0 }))
    if (!rows.length) return toast('ไม่พบข้อมูลในไฟล์ (คอลัมน์: รหัส, หมวดหมู่, ชื่อสินค้า, หน่วย, ขนาด, ต้นทุน, ราคาขาย)', true)
    const { error } = await supabase.from('items').upsert(rows)
    if (error) return toast(error.message, true)
    await reloadItems(); toast(`นำเข้า/อัปเดต ${rows.length} รายการแล้ว (สต็อกไม่เปลี่ยน — ใช้ รับเข้า/ปรับยอด)`)
  }

  const pcell = (it: Item, f: 'cost' | 'price') => editable
    ? <input className="num-cell" type="number" step="any" value={(price[it.code]?.[f] ?? it[f]) as number} onChange={(e) => setPrice((p) => ({ ...p, [it.code]: { ...p[it.code], [f]: parseFloat(e.target.value) || 0 } }))} />
    : <span className="mono">{it[f]}</span>

  const commit = (el: HTMLInputElement, fn: (n: number) => void) => { const n = parseFloat(el.value); el.value = ''; if (n > 0) fn(n) }

  return (
    <>
      <div className="page-head">
        <div><h1>คลังสินค้า</h1><p className="sub">{editable ? 'รับของเข้า ตัดสต็อก ปรับยอด และจัดการราคา — ทุกการเคลื่อนไหวมีประวัติ' : 'ดูสต็อกคลังกลาง (อ่านอย่างเดียว)'}</p></div>
        <div className="row">
          <button className="btn btn-ghost" onClick={exportExcel}><Icon name="download" size={15} /> ส่งออก Excel</button>
          {editable && <>
            <CountImport />
            <label className="btn btn-ghost"><Icon name="upload" size={15} /> นำเข้าสินค้า/ราคา<input type="file" accept=".xlsx,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = '' }} /></label>
            <button className="btn btn-primary" onClick={() => setNw({ ...empty })}>+ เพิ่มสินค้า</button>
          </>}
        </div>
      </div>
      <div className="kpis">
        <div className="kpi"><span>จำนวนสินค้า</span><b>{items.length}</b></div>
        <div className="kpi"><span>มูลค่าสต็อก (ต้นทุน)</span><b>฿{money(value)}</b></div>
        <div className="kpi"><span>มูลค่าสต็อก (ราคาขาย)</span><b>฿{money(retail)}</b></div>
        <div className={'kpi' + (lowCount ? ' bad' : '')}><span>สต็อกต่ำ (&lt;10)</span><b>{lowCount}</b></div>
      </div>
      <div className="toolbar row">
        <input className="input search" placeholder="ค้นหาชื่อหรือรหัส..." value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg sm">{([['all', 'ทั้งหมด'], ['low', 'สต็อกต่ำ'], ['out', 'หมด'], ['noprice', 'ยังไม่มีราคา/ต้นทุน']] as const).map(([id, l]) => <button key={id} className={sf === id ? 'on' : ''} onClick={() => setSf(id)}>{l}</button>)}</div>
        <label className="sel-label">เรียง <Select value={sort} onChange={setSort} minWidth={180} options={[{ value: 'name', label: 'ชื่อ A–Z' }, { value: 'code', label: 'รหัส' }, { value: 'stock', label: 'สต็อกมากสุด' }, { value: 'value', label: 'มูลค่ามากสุด' }]} /></label>
        {(sf !== 'all' || cat !== 'ALL' || q) && <button className="link" onClick={() => { setSf('all'); setCat('ALL'); setQ('') }}>ล้างตัวกรอง</button>}
        <span className="muted small">{list.length} รายการ</span>
      </div>
      <Chips value={cat} onChange={setCat} options={cats} />
      <div className="panel"><div className="table-wrap stock-wrap">
        <table className="rtable">
          <thead><tr><th>รหัส</th><th>หมวด</th><th>รายการ</th><th>หน่วย</th><th className="r">สต็อกคลัง</th>
            {editable && <><th className="r">รับเข้า (+)</th><th className="r">ตัดออก (−)</th><th className="r">ตั้งยอดเป็น</th></>}
            <th className="r">ต้นทุน</th><th className="r">ราคาขาย</th><th className="r">มูลค่า (ขาย)</th><th /></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={12} className="empty">ไม่พบสินค้า</td></tr>}
            {list.slice((Math.min(page, Math.max(1, Math.ceil(list.length / size))) - 1) * size, Math.min(page, Math.max(1, Math.ceil(list.length / size))) * size).map((it) => (
              <tr key={it.code} className={it.soh < 10 ? 'flag' : ''}>
                <td className="mono c-code" data-label="รหัส">{it.code}</td><td data-label="หมวด">{it.grp}</td><td className="c-name"><b>{it.name}</b></td><td data-label="หน่วย">{it.unit}</td>
                <td className="r mono c-soh" data-label="สต็อกคลัง"><b className={it.soh <= 0 ? 'neg-t' : ''}>{it.soh}</b></td>
                {editable && <>
                  <td className="r" data-label="รับเข้า (+)"><input className="num-cell ok-b" type="number" step="any" min="0" placeholder="+รับ" onKeyDown={(e) => e.key === 'Enter' && commit(e.currentTarget, (n) => move(it, 'receive', n))} onBlur={(e) => commit(e.currentTarget, (n) => move(it, 'receive', n))} /></td>
                  <td className="r" data-label="ตัดออก (−)"><input className="num-cell err-b" type="number" step="any" min="0" placeholder="−ตัด" onKeyDown={(e) => e.key === 'Enter' && commit(e.currentTarget, (n) => move(it, 'writeoff', -n))} onBlur={(e) => commit(e.currentTarget, (n) => move(it, 'writeoff', -n))} /></td>
                  <td className="r" data-label="ตั้งยอดเป็น"><input className="num-cell" type="number" step="any" min="0" placeholder={String(it.soh)} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.blur())} onBlur={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; if (v !== '' && round2(+v) !== it.soh) move(it, 'adjust', round2(+v - it.soh), 'ปรับยอดตรงๆ') }} /></td>
                </>}
                <td className="r" data-label="ต้นทุน">{pcell(it, 'cost')}</td><td className="r" data-label="ราคาขาย">{pcell(it, 'price')}</td>
                <td className="r mono" data-label="มูลค่า (ขาย)">{money(it.soh * it.price)}</td>
                <td className="nowrap c-act">{price[it.code] && <button className="btn btn-primary btn-sm" onClick={() => savePrice(it.code)}>บันทึกราคา</button>} <button className="icon-btn" title="ประวัติ" onClick={() => setHist(it)}><Icon name="clock" size={16} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager total={list.length} page={page} size={size} onPage={setPage} onSize={setSize} />
      </div>

      {hist && (
        <Modal title={`ประวัติสต็อก · ${hist.name}`} onClose={() => setHist(null)}>
          <div className="muted small" style={{ marginBottom: 8 }}>คงเหลือปัจจุบัน {hist.soh} {hist.unit} · ใบเบิกของบาร์จะตัดสต็อกอัตโนมัติ (ไม่แสดงที่นี่)</div>
          {moves.length === 0 ? <div className="empty-box">ยังไม่มีการเคลื่อนไหวที่บันทึก</div> : (
            <div className="list">{moves.map((m) => (
              <div className="list-row" key={m.id}>
                <div><b>{KIND[m.kind]}</b><div className="muted small">{new Date(m.created_at).toLocaleString(locale())}{m.note && ` · ${m.note}`}</div></div>
                <span className={'var-pill ' + (m.qty < 0 ? 'neg' : 'pos')}>{m.qty > 0 ? '+' : ''}{m.qty}</span>
              </div>))}</div>
          )}
        </Modal>
      )}

      {nw && (
        <Modal title="เพิ่มสินค้าใหม่" onClose={() => setNw(null)} footer={<><button className="btn btn-ghost" onClick={() => setNw(null)}>ยกเลิก</button><button className="btn btn-primary" onClick={add}>บันทึก</button></>}>
          <div className="form-grid">
            <label>รหัสสินค้า<input className="input mono" value={nw.code || ''} onChange={(e) => setNw({ ...nw, code: e.target.value })} /></label>
            <label>หมวดหมู่<input className="input" list="cats" value={nw.grp || ''} onChange={(e) => setNw({ ...nw, grp: e.target.value })} /></label>
            <label className="span2">ชื่อสินค้า<input className="input" value={nw.name || ''} onChange={(e) => setNw({ ...nw, name: e.target.value })} /></label>
            <label>หน่วยนับ<input className="input" value={nw.unit || ''} onChange={(e) => setNw({ ...nw, unit: e.target.value })} /></label>
            <label>ขนาด (oz/หน่วย, 1 = นับเป็นชิ้น)<input className="input" type="number" value={nw.size ?? 1} onChange={(e) => setNw({ ...nw, size: parseFloat(e.target.value) || 1 })} /></label>
            <label>ต้นทุน<input className="input" type="number" value={nw.cost ?? 0} onChange={(e) => setNw({ ...nw, cost: parseFloat(e.target.value) || 0 })} /></label>
            <label>ราคาขาย<input className="input" type="number" value={nw.price ?? 0} onChange={(e) => setNw({ ...nw, price: parseFloat(e.target.value) || 0 })} /></label>
            <label>สต็อกเริ่มต้น<input className="input" type="number" value={nw.soh ?? 0} onChange={(e) => setNw({ ...nw, soh: parseFloat(e.target.value) || 0 })} /></label>
          </div>
          <datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
        </Modal>
      )}
    </>
  )
}
