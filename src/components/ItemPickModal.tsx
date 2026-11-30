import Select from './Select'
import { useEffect, useMemo, useState } from 'react'
import type { Item } from '../types'
import Icon from './Icon'
import { Chips, Modal, Stepper } from './ui'

interface Props {
  title: string
  items: Item[]
  selected: Record<string, number>
  onSet: (code: string, qty: number) => void
  onClose: () => void
  /** qty = ใส่จำนวน (ใบเบิก) | toggle = เลือก/ไม่เลือก (เพิ่มรายการนับสต็อก) */
  mode?: 'qty' | 'toggle'
  hideEmptyStock?: boolean
}

/** ป๊อปอัพเลือกสินค้า: ค้นหา / หมวดหมู่ / ตัวกรองสต็อก / เรียง */
export default function ItemPickModal({ title, items, selected, onSet, onClose, mode = 'qty' }: Props) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('ALL')
  const [sf, setSf] = useState<'all' | 'in' | 'low' | 'out' | 'picked'>('all')
  const [sort, setSort] = useState<'name' | 'stock' | 'code'>('name')
  const [shown, setShown] = useState(60)
  const cats = useMemo(() => [...new Set(items.filter((i) => i.active).map((i) => i.grp))], [items])
  const picked = Object.keys(selected).length

  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return items.filter((i) => i.active && (cat === 'ALL' || i.grp === cat) && (!s || i.name.toLowerCase().includes(s) || i.code.toLowerCase().includes(s)) &&
      (sf === 'all' || (sf === 'in' && i.soh > 0) || (sf === 'low' && i.soh > 0 && i.soh < 10) || (sf === 'out' && i.soh <= 0) || (sf === 'picked' && !!selected[i.code])))
      .sort((a, b) => sort === 'stock' ? b.soh - a.soh : sort === 'code' ? a.code.localeCompare(b.code) : a.name.localeCompare(b.name))
  }, [items, cat, q, sf, sort, selected])
  useEffect(() => setShown(60), [q, cat, sf, sort])

  return (
    <Modal wide title={title} onClose={onClose}
      footer={<><span className="muted" style={{ marginRight: 'auto' }}>เลือกแล้ว <b>{picked}</b> รายการ</span><button className="btn btn-primary" onClick={onClose}>เสร็จสิ้น ({picked})</button></>}>
      <div className="pick-top">
        <input className="input search" autoFocus placeholder="ค้นหาชื่อหรือรหัสสินค้า" value={q} onChange={(e) => setQ(e.target.value)} />
        <Chips value={cat} onChange={setCat} options={cats} />
        <div className="filter-bar" style={{ marginBottom: 0 }}>
          <div className="seg sm">
            {([['all', 'ทั้งหมด'], ['in', 'มีสต็อก'], ['low', 'สต็อกต่ำ'], ['out', 'หมด'], ['picked', `เลือกแล้ว (${picked})`]] as const).map(([id, l]) => <button key={id} className={sf === id ? 'on' : ''} onClick={() => setSf(id)}>{l}</button>)}
          </div>
          <label className="sel-label">เรียง
            <Select value={sort} onChange={setSort} minWidth={170} options={[{ value: 'name', label: 'ชื่อ A–Z' }, { value: 'stock', label: 'สต็อกมากสุด' }, { value: 'code', label: 'รหัสสินค้า' }]} />
          </label>
          <span className="muted small">{list.length} รายการ</span>
          {(sf !== 'all' || cat !== 'ALL' || q) && <button className="link" onClick={() => { setSf('all'); setCat('ALL'); setQ('') }}>ล้างตัวกรอง</button>}
        </div>
      </div>
      <div className="item-grid pick-grid">
        {list.length === 0 && <div className="empty-box">ไม่พบสินค้า</div>}
        {list.slice(0, shown).map((it) => {
          const v = selected[it.code] || 0
          const out = mode === 'qty' && it.soh <= 0
          return (
            <div key={it.code} className={'item-card' + (v ? ' picked' : '') + (out ? ' out' : '')}>
              <div className="item-top"><div className="item-name">{it.name}</div>
                <span className={'badge ' + (it.soh <= 0 ? 'err' : it.soh < 10 ? 'warn' : 'ok')}>{it.soh <= 0 ? 'หมด' : `คลัง ${it.soh}`}</span></div>
              <div className="item-meta">{it.code} · {it.grp} · {it.unit}</div>
              {mode === 'qty'
                ? (v > 0 ? <Stepper value={v} max={it.soh} onChange={(x) => onSet(it.code, x)} />
                  : <button className="btn btn-soft btn-block" disabled={out} onClick={() => onSet(it.code, 1)}>+ เบิก</button>)
                : <button className={'btn btn-block ' + (v ? 'btn-primary' : 'btn-soft')} onClick={() => onSet(it.code, v ? 0 : 1)}>{v ? <><Icon name="check" size={15} /> เลือกแล้ว</> : '+ เพิ่มเข้าตาราง'}</button>}
            </div>
          )
        })}
      </div>
      {list.length > shown && <div className="center-row"><button className="btn btn-ghost" onClick={() => setShown(shown + 60)}>แสดงเพิ่ม ({list.length - shown})</button></div>}
    </Modal>
  )
}
