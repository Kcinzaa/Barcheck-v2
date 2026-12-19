import { useCallback, useEffect, useMemo, useState } from 'react'
import Icon from './Icon'
import { Modal } from './ui'
import Select from './Select'
import SignPad from './SignPad'
import { toast } from './Toast'
import { useApp } from '../lib/data'
import { supabase } from '../lib/supabase'
import { round2, shiftDate, todayBkk } from '../lib/util'
import type { ReportGroup } from '../lib/reportTemplate'
import type { BookLine, Requisition, TransferBook } from '../types'

const dmy = (d: string) => d.split('-').reverse().join('.')
const stamp = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/\//g, '.').replace(',', '')

/* ---------- จับคู่ชื่อสินค้าในใบเบิก กับรายการใน BAR REPORT (เพื่อเทียบ Par Stock) ---------- */
const GENERIC = new Set(['BS', 'BEER', 'SMALL', 'LARGE', 'ML', 'EACH', 'WATER', 'SOFT', 'DRINK', 'THE', 'BTL', 'CAN', 'BOTTLE', 'OZ'])
const tokens = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').split(' ').filter((t) => t.length >= 2 && !/^\d+$/.test(t) && !/^\d+ML$/.test(t))
function suggest(name: string, pars: { name: string }[]): string {
  const t = tokens(name); let best = ''; let bestScore = 0
  for (const p of pars) {
    const pt = tokens(p.name)
    // ขวดกับกระป๋องเป็นคนละรายการ
    if ((t.includes('CAN') && pt.includes('BTL') && !pt.includes('CAN')) || (t.includes('BTL') && pt.includes('CAN') && !pt.includes('BTL'))) continue
    const strong = pt.filter((x) => !GENERIC.has(x) && t.includes(x)).length
    if (!strong) continue
    const score = strong * 2 + pt.filter((x) => (x === 'BTL' || x === 'CAN') && t.includes(x)).length
    if (score > bestScore) { best = p.name; bestScore = score }
  }
  return best
}

interface Props {
  barId: string
  canWrite: boolean
  /** กลุ่มรายการของบาร์ที่มี Par (Max) — ว่าง = บาร์นี้ไม่ตรวจ Par */
  parGroups: ReportGroup[] | null
  /** สต็อกในบาร์ตอนนี้ของรายการใน BAR REPORT (หน่วยขวด/ชิ้น) */
  onHand: (name: string) => number | null
}

/** Book / ใบเบิกรอเซ็นรับ (Booked Transfer) — วางไว้ใต้ BAR REPORT */
export default function BookPanel({ barId, canWrite, parGroups, onHand }: Props) {
  const { profile } = useApp()
  const [books, setBooks] = useState<TransferBook[] | null>(null)
  const [missing, setMissing] = useState(false)
  const [gen, setGen] = useState(false)
  const [rcv, setRcv] = useState<TransferBook | null>(null)
  const [view, setView] = useState<TransferBook | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('transfer_books').select('*').eq('bar_id', barId).order('book_date', { ascending: false }).order('created_at', { ascending: false }).limit(30)
    if (error) { setMissing(true); setBooks([]); return }
    setMissing(false); setBooks((data as TransferBook[]) || [])
  }, [barId])
  useEffect(() => { load() }, [load])

  const pars = useMemo(() => (parGroups || []).flatMap((g) => g.items.filter(([, , p]) => p?.max != null).map(([name, size, p]) => ({ name, size, max: p!.max as number, grp: g.name }))), [parGroups])

  /** รายการที่ "สต็อกปัจจุบัน + ยอดรอเซ็นรับ" เกิน Max */
  const over = useMemo(() => {
    const pending = new Map<string, number>()
    ;(books || []).filter((b) => b.status === 'booked').forEach((b) => b.lines.forEach((l) => { if (l.rep) pending.set(l.rep, (pending.get(l.rep) || 0) + l.qty) }))
    return pars.flatMap((p) => {
      const wait = pending.get(p.name); if (!wait) return []
      const have = onHand(p.name) ?? 0
      const total = round2(have + wait)
      return total > p.max ? [{ name: p.name, have: round2(have), wait: round2(wait), total, max: p.max }] : []
    })
  }, [books, pars, onHand])
  const overSet = useMemo(() => new Set(over.map((o) => o.name)), [over])

  const pendingCount = (books || []).filter((b) => b.status === 'booked').length

  const receive = async (v: { name: string; recv: number[]; note: string; sign: string }) => {
    if (!rcv) return
    const received_lines = rcv.lines.map((l, i) => ({ code: l.code, name: l.name, sent: l.qty, recv: v.recv[i] }))
    const base = { status: 'received', received_by: v.name, received_at: new Date().toISOString() }
    let { error } = await supabase.from('transfer_books').update({ ...base, signature: v.sign, received_lines, receive_note: v.note || null }).eq('id', rcv.id)
    if (error && /column|schema cache/i.test(error.message)) {
      // ฐานข้อมูลยังไม่มีคอลัมน์ลายเซ็น — บันทึกการเซ็นรับแบบเดิมไปก่อน
      const r2 = await supabase.from('transfer_books').update(base).eq('id', rcv.id)
      error = r2.error
      if (!error) toast('เซ็นรับแล้ว แต่ยังเก็บลายเซ็นไม่ได้ — ให้แอดมินรัน supabase/migration_book_signature.sql', true)
    } else if (!error) toast('เซ็นรับ ' + rcv.ref_no + ' แล้ว')
    if (error) { toast('เซ็นรับไม่สำเร็จ: ' + error.message, true); return }
    setRcv(null); load()
  }

  return (
    <section className="bk no-print" aria-label="Book / ใบเบิกรอเซ็นรับ">
      {over.length > 0 && (
        <div className="bk-alert" role="alert">
          <Icon name="alert" size={20} />
          <div>
            <b>แจ้งเตือน: ยอดสะสมเกิน Par Stock (Max)</b> — รายการเบิกรวมกับสต็อกปัจจุบันเกินกว่ายอดสูงสุดที่กำหนด
            <ul>{over.map((o) => <li key={o.name}><b>{o.name}</b> · มีอยู่ {o.have} + รอรับ {o.wait} = <b>{o.total}</b> (Max {o.max})</li>)}</ul>
          </div>
        </div>
      )}

      <div className="bk-card">
        <div className="bk-head">
          <div>
            <h3>รายการ Book / ใบเบิกรอเซ็นรับ (Booked Transfer)</h3>
            <p>ติดตามใบเบิกจากคลัง KAT Beverage Store {pendingCount > 0 ? <b className="bk-pend">· ค้างเซ็นรับ {pendingCount} ใบ</b> : '· ไม่มีใบค้าง'}</p>
          </div>
          {canWrite && !missing && <button className="btn btn-primary" onClick={() => setGen(true)}><Icon name="plus" size={15} /> กด Book / Generate ใบเบิก</button>}
        </div>

        {missing ? (
          <div className="bk-empty">ยังไม่ได้สร้างตารางเก็บข้อมูล Book ในฐานข้อมูล — ให้แอดมินรันไฟล์ <code>supabase/migration_transfer_books.sql</code> ใน Supabase SQL Editor หนึ่งครั้ง</div>
        ) : books === null ? <div className="bk-empty">กำลังโหลด...</div>
        : books.length === 0 ? <div className="bk-empty">ยังไม่มีรายการ Book — กด “Book / Generate ใบเบิก” เพื่อสร้างจากใบเบิกที่ส่งแล้ว</div>
        : (
          <div className="bk-scroll">
            <table className="bk-tbl">
              <thead><tr><th>Ref. No.</th><th>วันที่</th><th>รายการ</th><th className="r">จำนวน</th><th>สถานะ</th><th className="r">จัดการ</th></tr></thead>
              <tbody>
                {books.map((b) => {
                  const risk = b.status === 'booked' && b.lines.some((l) => l.rep && overSet.has(l.rep))
                  const sum = round2(b.lines.reduce((s, l) => s + l.qty, 0))
                  const units = [...new Set(b.lines.map((l) => l.unit))]
                  return (
                    <tr key={b.id} className={risk ? 'warn' : undefined}>
                      <td data-l="Ref. No." className="bk-ref">{b.ref_no}</td>
                      <td data-l="วันที่">{dmy(b.book_date)}</td>
                      <td data-l="รายการ" className="bk-lines">{b.lines.map((l) => `${l.name} (${l.qty})`).join(', ')}</td>
                      <td data-l="จำนวน" className="r bk-qty">{sum}{units.length === 1 ? ' ' + units[0] : ''}</td>
                      <td data-l="สถานะ">
                        {b.status === 'booked'
                          ? <><span className="bk-pill bad"><i />ยังไม่เซ็นรับ (ค้างสะสม)</span>{risk && <small className="bk-risk">เสี่ยงสต็อกเกิน Max</small>}</>
                          : <><span className="bk-pill ok"><i />เซ็นรับแล้ว</span><small>โดย {b.received_by}{b.received_at ? ` (${stamp(b.received_at)})` : ''}</small>{b.received_lines?.some((l) => l.recv !== l.sent) && <small className="bk-risk">รับไม่ตรงใบ</small>}</>}
                      </td>
                      <td className="r bk-act">
                        {b.status === 'booked'
                          ? <button className="btn btn-primary" disabled={!canWrite} onClick={() => setRcv(b)}><Icon name="check" size={15} /> เซ็นรับของ</button>
                          : <button className="bk-done bk-view" onClick={() => setView(b)} title="ดูรายละเอียดการเซ็นรับ"><Icon name="check" size={15} /> เซ็นรับแล้ว{b.signature ? ' · ดูลายเซ็น' : ''}</button>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="bk-foot">แสดง {books?.length ?? 0} รายการล่าสุด · ใบที่ยังไม่เซ็นรับจะถูกนับรวมเป็นยอดสะสมตอนเทียบกับ Par Stock (Max)</div>
      </div>

      {gen && <GenerateModal barId={barId} pars={pars} books={books || []} onClose={() => setGen(false)} onDone={() => { setGen(false); load() }} />}

      {rcv && <ReceiveModal book={rcv} defName={profile?.full_name || profile?.username || ''} onClose={() => setRcv(null)} onSave={receive} />}
      {view && (
        <Modal title={'ใบ ' + view.ref_no + ' · เซ็นรับแล้ว'} onClose={() => setView(null)} footer={<button className="btn btn-ghost" onClick={() => setView(null)}>ปิด</button>}>
          <ul className="bk-conf">{view.lines.map((l, i) => { const r = view.received_lines?.find((x) => x.code === l.code); return <li key={i}><span>{l.name}</span><b>{r && r.recv !== l.qty ? <><s style={{ opacity: .55 }}>{l.qty}</s> → {r.recv}</> : l.qty} {l.unit}</b></li> })}</ul>
          {view.receive_note && <p className="bk-note">หมายเหตุ: {view.receive_note}</p>}
          {view.signature ? <div className="rc-sig"><img src={view.signature} alt="ลายเซ็นผู้รับของ" /></div> : <p className="bk-note">ใบนี้เซ็นรับก่อนมีระบบเก็บลายเซ็น</p>}
          <p className="bk-note">ผู้เซ็นรับ: {view.received_by}{view.received_at ? ` · ${stamp(view.received_at)}` : ''}</p>
        </Modal>
      )}
    </section>
  )
}

/* ---------- Generate: สร้าง Book จากใบเบิกที่ส่งแล้วของบาร์นี้ ---------- */
function GenerateModal({ barId, pars, books, onClose, onDone }: { barId: string; pars: { name: string; grp: string; max: number }[]; books: TransferBook[]; onClose: () => void; onDone: () => void }) {
  const { items } = useApp()
  const [reqs, setReqs] = useState<Requisition[] | null>(null)
  const [pick, setPick] = useState('')
  const [ref, setRef] = useState('')
  const [rep, setRep] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const byCode = useMemo(() => new Map(items.map((i) => [i.code, i])), [items])

  useEffect(() => {
    supabase.from('requisitions').select('*').eq('bar_id', barId).gte('req_date', shiftDate(todayBkk(), -14)).order('created_at', { ascending: false })
      .then((r: any) => setReqs(r.data || []))
  }, [barId])

  const booked = useMemo(() => new Set(books.map((b) => b.requisition_batch).filter(Boolean)), [books])
  const batches = useMemo(() => {
    const m = new Map<string, Requisition[]>()
    ;(reqs || []).forEach((r) => m.set(r.batch_id, [...(m.get(r.batch_id) || []), r]))
    return [...m.values()].filter((b) => !booked.has(b[0].batch_id))
  }, [reqs, booked])
  useEffect(() => { if (!pick && batches[0]) setPick(batches[0][0].batch_id) }, [batches, pick])

  const cur = batches.find((b) => b[0].batch_id === pick) || []
  const lines: BookLine[] = cur.map((r) => { const it = byCode.get(r.item_code); return { code: r.item_code, name: it?.name || r.item_code, qty: r.qty, unit: it?.unit || '', rep: rep[r.item_code] ?? suggest(it?.name || '', pars) } })
  useEffect(() => { setRef(cur[0]?.doc_no || '') }, [pick]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!cur.length) return
    setBusy(true)
    const { error } = await supabase.from('transfer_books').insert([{ bar_id: barId, book_date: todayBkk(), status: 'booked', ref_no: ref.trim() || cur[0].doc_no, requisition_batch: pick, lines: lines.map((l) => (l.rep ? l : { ...l, rep: undefined })) }])
    setBusy(false)
    if (error) { toast('Book ไม่สำเร็จ: ' + error.message, true); return }
    toast('Book ใบเบิกแล้ว — รอเซ็นรับ'); onDone()
  }

  const parOpts = useMemo(() => [{ value: '', label: 'ไม่เทียบ Par' }, ...pars.map((p) => ({ value: p.name, label: p.name, sub: `${p.grp} · Max ${p.max}` }))], [pars])
  const matched = lines.filter((l) => l.rep).length
  const total = round2(lines.reduce((t, l) => t + l.qty, 0))
  const pickOpts = batches.map((bt) => ({ value: bt[0].batch_id, label: bt[0].doc_no, sub: `${dmy(bt[0].req_date)} · ${bt.length} รายการ` }))

  return (
    <Modal wide title="Book / Generate ใบเบิก" onClose={onClose} footer={<>
      {cur.length > 0 && <span className="gn-sum">{cur.length} รายการ · รวม {total}{pars.length > 0 ? ` · จับคู่ Par ${matched}/${cur.length}` : ''}</span>}
      <button className="btn btn-ghost" onClick={onClose}>ยกเลิก</button>
      <button className="btn btn-primary" disabled={!cur.length || busy} onClick={submit}><Icon name="check" size={15} /> {busy ? 'กำลังบันทึก...' : 'Book ใบเบิกนี้'}</button>
    </>}>
      {reqs === null ? <div className="bk-empty">กำลังโหลดใบเบิก...</div>
      : batches.length === 0 ? <div className="bk-empty">ไม่มีใบเบิกที่ยังไม่ได้ Book (ย้อนหลัง 14 วัน) — ส่งใบเบิกที่หน้า “เบิกของบาร์” ก่อน</div>
      : (
        <>
          <div className="gn-top">
            <div className="gn-f"><span><i>1</i>เลือกใบเบิกที่ส่งแล้ว</span><Select value={pick} onChange={setPick} options={pickOpts} minWidth={300} /></div>
            <label className="gn-f"><span><i>2</i>Ref. No. จากระบบคลัง <small>เช่น TR1226-131786</small></span><input className="input" value={ref} onChange={(e) => setRef(e.target.value)} placeholder={cur[0]?.doc_no} /></label>
          </div>
          <div className="gn-lines">
            <div className="gn-lh"><span>3 · ตรวจรายการและจับคู่กับ BAR REPORT</span>{pars.length > 0 && <small>ระบบจับคู่ชื่อให้อัตโนมัติ — แก้ได้</small>}</div>
            {lines.map((l) => {
              const auto = !!l.rep && rep[l.code] === undefined
              return (
                <div className="gn-line" key={l.code}>
                  <div className="gn-name"><b>{l.name}</b><small>{l.code}</small></div>
                  <div className="gn-qty"><b>{l.qty}</b><small>{l.unit}</small></div>
                  {pars.length > 0 && (
                    <div className="gn-par">
                      <Select value={l.rep || ''} onChange={(v) => setRep((m) => ({ ...m, [l.code]: v }))} options={parOpts} minWidth={300} placeholder="ไม่เทียบ Par" />
                      {l.rep ? <span className={'gn-tag' + (auto ? ' auto' : '')}><Icon name="check" size={11} />{auto ? 'จับคู่อัตโนมัติ' : 'เลือกเอง'}</span> : <span className="gn-tag none">ไม่เทียบ Par</span>}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          <p className="bk-note">หลัง Book ใบจะขึ้นสถานะ “ยังไม่เซ็นรับ” จนกว่าบาร์จะกดเซ็นรับของ และถูกนับเป็นยอดค้างสะสมเทียบ Par Stock (Max)</p>
        </>
      )}
    </Modal>
  )
}

/** เซ็นรับของ: ตรวจจำนวนที่รับจริงทีละรายการ + ชื่อผู้รับ + ลายเซ็น */
function ReceiveModal({ book, defName, onClose, onSave }: { book: TransferBook; defName: string; onClose: () => void; onSave: (v: { name: string; recv: number[]; note: string; sign: string }) => Promise<void> }) {
  const [name, setName] = useState(defName)
  const [recv, setRecv] = useState<string[]>(book.lines.map((l) => String(l.qty)))
  const [note, setNote] = useState('')
  const [sign, setSign] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const nums = recv.map((x) => (x.trim() === '' ? NaN : Number(x)))
  const bad = nums.some((n) => !Number.isFinite(n) || n < 0)
  const diff = nums.some((n, i) => n !== book.lines[i].qty)
  const ready = !bad && !!name.trim() && !!sign && (!diff || !!note.trim())
  const why = !name.trim() ? 'กรอกชื่อผู้รับ' : bad ? 'จำนวนรับจริงไม่ถูกต้อง' : diff && !note.trim() ? 'จำนวนไม่ตรงใบ — ใส่หมายเหตุ' : !sign ? 'เซ็นชื่อในกรอบ' : ''
  const go = async () => { setBusy(true); await onSave({ name: name.trim(), recv: nums, note: note.trim(), sign: sign! }); setBusy(false) }
  return (
    <Modal wide title="เซ็นรับของ" onClose={onClose} footer={<>
      {why && <span className="rc-why">{why}</span>}
      <button className="btn btn-ghost" onClick={onClose}>ยกเลิก</button>
      <button className="btn btn-primary" disabled={!ready || busy} onClick={go}><Icon name="check" size={15} /> {busy ? 'กำลังบันทึก...' : 'ยืนยันเซ็นรับ'}</button>
    </>}>
      <div className="rc-head"><div><small>ใบ Book</small><b>{book.ref_no}</b></div><div><small>วันที่ Book</small><b>{dmy(book.book_date)}</b></div><div><small>จาก</small><b>{book.source || 'KAT Beverage Store'}</b></div></div>
      <p className="rc-help">ตรวจของที่ได้รับจริงทีละรายการ — ถ้าตรงใบไม่ต้องแก้ตัวเลข</p>
      <table className="rc-tbl">
        <thead><tr><th>รายการ</th><th className="r">ตามใบ</th><th className="r">รับจริง</th><th /></tr></thead>
        <tbody>{book.lines.map((l, i) => {
          const n = nums[i]; const ok = n === l.qty
          return (
            <tr key={i} className={ok ? '' : 'diff'}>
              <td>{l.name}</td>
              <td className="r mono">{l.qty} <small>{l.unit}</small></td>
              <td className="r"><input className="input rc-in" inputMode="decimal" value={recv[i]} onChange={(e) => setRecv(recv.map((x, k) => (k === i ? e.target.value : x)))} aria-label={'จำนวนรับจริง ' + l.name} /></td>
              <td className="rc-st">{!Number.isFinite(n) ? '' : ok ? <span className="ok"><Icon name="check" size={14} />ตรง</span> : <span className="bad"><Icon name="alert" size={14} />{n < l.qty ? 'ขาด ' + round2(l.qty - n) : 'เกิน ' + round2(n - l.qty)}</span>}</td>
            </tr>
          )
        })}</tbody>
      </table>
      {diff && <label className="rc-f"><span>หมายเหตุ (จำเป็นเมื่อจำนวนไม่ตรงใบ)</span><textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ของขาด 2 แพ็ค แจ้งคลังแล้ว" /></label>}
      <label className="rc-f"><span>ชื่อผู้รับของ</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <SignPad onChange={setSign} />
      <p className="bk-note">เซ็นรับแล้วแก้ไขไม่ได้ · ใบนี้จะเลิกนับเป็นยอดค้างสะสมเทียบ Par Stock (Max)</p>
    </Modal>
  )
}
