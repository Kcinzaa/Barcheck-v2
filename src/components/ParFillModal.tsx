import { useEffect, useMemo, useState } from 'react'
import Select from './Select'
import { Modal } from './ui'
import { loadParLines, type ParResult } from '../lib/parFill'
import { round2 } from '../lib/util'
import type { Item } from '../types'

const dmy = (d: string) => d.split('-').reverse().join('.')

/** ตรวจรายการที่ต่ำกว่า Par ก่อนเติมลงใบเบิก (ไม่ส่งใบเบิกเอง) */
export default function ParFillModal({ barId, barName, date, items, draft, onFill, onClose }: {
  barId: string; barName: string; date: string; items: Item[]; draft: Record<string, number>
  onFill: (add: Record<string, number>) => void; onClose: () => void
}) {
  const [res, setRes] = useState<ParResult | null>(null)
  const [pick, setPick] = useState<Record<string, string>>({})
  const [off, setOff] = useState<Record<string, boolean>>({})
  const byCode = useMemo(() => new Map(items.map((i) => [i.code, i])), [items])
  useEffect(() => { loadParLines(barId, barName, date, items).then(setRes) }, [barId, barName, date, items])

  const rows = (res?.lines || []).map((l) => {
    const code = pick[l.key] || l.codes.find((c) => (byCode.get(c)?.soh || 0) > 0 && !draft[c]) || l.codes[0] || ''
    const it = byCode.get(code)
    const qty = it ? round2(Math.min(l.need, it.soh)) : 0
    const why = !it ? 'ไม่พบสินค้าในคลังที่ชื่อตรงกัน — เลือกเองจาก "เลือกสินค้า"' : draft[code] ? 'มีในใบเบิกแล้ว' : qty <= 0 ? 'คลังหมด' : ''
    return { l, code, it, qty, why, on: !why && !off[l.key] }
  })
  const chosen = rows.filter((r) => r.on)

  return (
    <Modal title="เติมตาม Par" onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>ยกเลิก</button><button className="btn btn-primary" disabled={!chosen.length}
        onClick={() => { const add: Record<string, number> = {}; chosen.forEach((r) => { add[r.code] = round2((add[r.code] || 0) + r.qty) }); Object.keys(add).forEach((c) => { add[c] = Math.min(add[c], byCode.get(c)!.soh) }); onFill(add) }}>เติมลงใบเบิก ({chosen.length})</button></>}>
      {!res ? <div className="bk-empty">กำลังคำนวณ...</div> : (
        <>
          <p className="bk-note">
            {!res.hasPar ? 'บาร์นี้ยังไม่ได้กำหนด Par'
              : rows.length ? 'คำนวณจากยอดคงเหลือที่นับล่าสุด ตรวจรายการก่อนเติม — เติมแล้วยังแก้จำนวนได้ และยังไม่ส่งใบเบิก'
              : 'ไม่มีรายการที่ต่ำกว่า Par'}
            {res.uncounted > 0 && ` · อีก ${res.uncounted} รายการยังไม่เคยนับ จึงไม่ได้คำนวณ`}
          </p>
          {rows.map(({ l, code, it, qty, why, on }) => (
            <div className="pf-row" key={l.key}>
              <label className="pf-main">
                <input type="checkbox" checked={on} disabled={!!why} onChange={(e) => setOff((o) => ({ ...o, [l.key]: !e.target.checked }))} />
                <span><b>{l.label}</b><small>มี {l.have} / Par {l.target} · นับเมื่อ {dmy(l.countDate)}{why && <em> · {why}</em>}{!why && qty < l.need && <em> · คลังเหลือไม่พอ (ต้องการ {l.need})</em>}</small></span>
                <strong>{qty > 0 ? '+' + qty : '–'}<small>{it?.unit}</small></strong>
              </label>
              {l.byName && l.codes.length > 0 && (l.codes.length > 1
                ? <Select value={code} onChange={(v: string) => setPick((p) => ({ ...p, [l.key]: v }))} options={l.codes.map((c) => ({ value: c, label: byCode.get(c)!.name, sub: `${c} · คลัง ${byCode.get(c)!.soh}` }))} />
                : <span className="pf-match">สินค้าที่จะเบิก: {it?.name}</span>)}
            </div>
          ))}
        </>
      )}
    </Modal>
  )
}
