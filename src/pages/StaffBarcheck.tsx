import Icon from '../components/Icon'
import { useCallback, useEffect, useMemo, useState } from 'react'
import ItemPicker from '../components/ItemPicker'
import ScanModal from '../components/ScanModal'
import { insertChecks, isNetworkError, queueChecks, readOutbox } from '../lib/outbox'
import { Chips, Modal, Segmented } from '../components/ui'
import { toast } from '../components/Toast'
import { useApp } from '../lib/data'
import { supabase } from '../lib/supabase'
import { fetchRows } from '../lib/fetchAll'
import { fmtQty, metrics, money, round2, sizeOf, todayBkk } from '../lib/util'
import type { Barcheck, Item, Requisition } from '../types'

interface Entry { spoil: string; sale: string; physBtl: string; physOz: string; reason?: string }
const REASONS = ['แตก', 'หมดอายุ', 'ชงผิด', 'แจกฟรี', 'โอนออก']
const blank: Entry = { spoil: '', sale: '', physBtl: '', physOz: '' }
const n = (s: string) => parseFloat(s) || 0

export default function StaffBarcheck({ barId, date, canWrite }: { barId: string; date: string; canWrite: boolean }) {
  const { items, profile } = useApp()
  const draftKey = `bc_draft_${profile?.id}_${barId}_${date}`
  const readDraft = (): { entries: Record<string, Entry>; extra: string[] } => { try { return { entries: {}, extra: [], ...JSON.parse(localStorage.getItem(draftKey) || '{}') } } catch { return { entries: {}, extra: [] } } }
  const [scan, setScan] = useState(false)
  const [queued, setQueued] = useState<Set<string>>(new Set())
  const [stale, setStale] = useState(false)
  const [prevClose, setPrevClose] = useState<Map<string, number>>(new Map())
  const [reqToday, setReqToday] = useState<Map<string, number>>(new Map())
  const [done, setDone] = useState<Map<string, Barcheck>>(new Map())
  const [extra, setExtra] = useState<string[]>(() => readDraft().extra)
  const [entries, setEntries] = useState<Record<string, Entry>>(() => readDraft().entries)
  const [filter, setFilter] = useState<'todo' | 'done' | 'all'>('todo')
  const [review, setReview] = useState(false)
  const [cat, setCat] = useState('ALL')
  const [q, setQ] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [varOnly, setVarOnly] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [prev, req, today] = await Promise.all([
      fetchRows(() => supabase.from('barchecks').select('item_code,close_qty,check_date').eq('bar_id', barId).lt('check_date', date).order('check_date', { ascending: false }).order('id'), 3000),
      supabase.from('requisitions').select('item_code,qty').eq('bar_id', barId).eq('req_date', date),
      supabase.from('barchecks').select('*').eq('bar_id', barId).eq('check_date', date),
    ])
    const p = new Map<string, number>()
    ;((prev.data as Barcheck[]) || []).forEach((r) => { if (!p.has(r.item_code)) p.set(r.item_code, r.close_qty) })
    setPrevClose(p)
    const rq = new Map<string, number>()
    ;((req.data as Requisition[]) || []).forEach((r) => rq.set(r.item_code, (rq.get(r.item_code) || 0) + r.qty))
    setReqToday(rq)
    // ชุดที่ยังรอส่ง (เน็ตหลุด) ให้ขึ้นเป็นล็อกไว้ จะได้ไม่ส่งซ้ำ
    const waiting = readOutbox().flatMap((x) => x.rows).filter((r) => r.bar_id === barId && r.check_date === date)
    setQueued(new Set(waiting.map((r) => r.item_code)))
    setDone(new Map([...waiting.map((r) => ({ ...r, id: r.item_code, created_by: '', created_at: '' })), ...((today.data as Barcheck[]) || [])].map((r) => [r.item_code, r])))
    setStale(!!(prev.error || req.error || today.error))
  }, [barId, date])
  useEffect(() => { load() }, [load])
  // โหลดตัวอ่านบาร์โค้ดไว้ล่วงหน้า จะได้สแกนได้ตอนเน็ตหลุด
  useEffect(() => { if (navigator.onLine) import('@zxing/browser').catch(() => {}) }, [])
  useEffect(() => { window.addEventListener('bc-outbox', load); return () => window.removeEventListener('bc-outbox', load) }, [load])
  // ตัวเลขที่กำลังนับไม่หายแม้ปิดหน้าหรือเน็ตหลุด
  useEffect(() => {
    try {
      if (Object.keys(entries).length || extra.length) localStorage.setItem(draftKey, JSON.stringify({ entries, extra })); else localStorage.removeItem(draftKey)
    } catch { /* ignore */ }
  }, [entries, extra, draftKey])
  // ส่งใบเบิกจากหน้าอื่นแล้วต้องเห็นทันที (ไม่ล้างตัวเลขที่กำลังนับ)
  useEffect(() => { window.addEventListener('bc-refresh', load); return () => window.removeEventListener('bc-refresh', load) }, [load])

  const rows: Item[] = useMemo(() => {
    const codes = new Set<string>([...prevClose.entries()].filter(([, v]) => v > 0).map(([k]) => k))
    reqToday.forEach((_, k) => codes.add(k)); done.forEach((_, k) => codes.add(k)); extra.forEach((k) => codes.add(k))
    Object.entries(entries).forEach(([k, e]) => { if (e.spoil !== '' || e.sale !== '' || e.physBtl !== '' || e.physOz !== '') codes.add(k) })
    return items.filter((i) => codes.has(i.code))
  }, [items, prevClose, reqToday, done, extra, entries])

  const set = (code: string, patch: Partial<Entry>) => setEntries((e) => ({ ...e, [code]: { ...(e[code] || blank), ...patch } }))

  const build = (it: Item) => {
    const e = entries[it.code] || blank
    const sz = sizeOf(it)
    const hasPhys = e.physBtl !== '' || e.physOz !== ''
    const rec = {
      open_qty: prevClose.get(it.code) || 0,
      req_qty: round2((reqToday.get(it.code) || 0) * sz),
      spoil_qty: round2(n(e.spoil) * sz),
      sale_qty: n(e.sale),
      phys_qty: hasPhys ? round2(n(e.physBtl) * sz + n(e.physOz)) : null,
      close_qty: 0,
    }
    const m = metrics(it, rec)
    rec.close_qty = m.close
    return { rec, m, hasPhys }
  }

  const baseSet = new Set(rows.map((r) => r.code))
  const touched = (it: Item) => { const e = entries[it.code]; return !!e && (e.spoil !== '' || e.sale !== '' || e.physBtl !== '' || e.physOz !== '') }
  const list = showAll ? items.filter((i) => i.active) : rows
  const pending = list.filter((it) => !done.has(it.code) && (baseSet.has(it.code) || touched(it)))
  const counted = pending.filter((it) => build(it).hasPhys).length
  const rowCats = [...new Set(list.map((i) => i.grp))]
  const shownAll = list.filter((it) => (filter === 'all' || (filter === 'done') === done.has(it.code)) && (cat === 'ALL' || it.grp === cat) &&
    (!q || it.name.toLowerCase().includes(q.toLowerCase()) || it.code.includes(q)) &&
    (!varOnly || (() => { const m = done.get(it.code) ? metrics(it, done.get(it.code)!) : build(it).m; return m.sysClose < 0 || m.variance !== 0 })()))
  const shown = showAll ? shownAll.slice(0, 80) : shownAll

  const noReason = pending.filter((it) => n(entries[it.code]?.spoil || '') > 0 && !entries[it.code]?.reason)

  const submit = async () => {
    const payload = pending.map((it) => {
      const { rec, m } = build(it)
      return { check_date: date, bar_id: barId, item_code: it.code, ...rec, close_qty: m.close, ...(rec.spoil_qty > 0 ? { spoil_reason: entries[it.code]?.reason } : {}) }
    })
    if (noReason.length) return toast(`เลือกเหตุผลของช่องเสียให้ครบก่อน (${noReason.length} รายการ)`, true)
    const sendLater = () => {
      queueChecks(profile!.id, payload)
      toast('เน็ตหลุด — เก็บผลเช็คไว้ในเครื่องแล้ว จะส่งให้เองเมื่อเน็ตกลับมา')
      setEntries({}); setExtra([]); setReview(false); setFilter('done')
    }
    if (!navigator.onLine) return sendLater()
    setBusy(true)
    const { error, lostReason } = await insertChecks(payload)
    setBusy(false)
    if (error) return isNetworkError(error.message) ? sendLater() : toast('บันทึกไม่สำเร็จ: ' + error.message, true)
    if (lostReason) toast('บันทึกผลเช็คแล้ว แต่ยังเก็บเหตุผลของเสียไม่ได้ — ให้แอดมินรัน supabase/migration_round1.sql', true)
    else toast('บันทึกผลเช็คสต็อกเรียบร้อย')
    window.dispatchEvent(new Event('bc-refresh'))
    setEntries({}); setExtra([]); setReview(false); setFilter('done')
    await load()
  }

  const reviewRows = pending.map((it) => ({ it, ...build(it) }))
  const notCounted = reviewRows.filter((r) => !r.hasPhys).length

  return (
    <>
      {!canWrite && <div className="date-lock">ดูย้อนหลังวันที่ {date} — พนักงานส่งผลเช็คได้เฉพาะวันนี้ (แอดมินบันทึกย้อนหลังได้)</div>}
      {canWrite && date !== todayBkk() && <div className="date-lock warn">กำลังบันทึกผลเช็คย้อนหลังของวันที่ {date}</div>}
      <div className="page-head">
        <div><h1>เช็คสต็อก</h1><p className="sub hide-m">ยอดเปิดมาจากยอดปิดเมื่อวาน · เบิกเข้าอัตโนมัติจากใบเบิกวันนี้</p></div>
        <Segmented value={filter} onChange={setFilter} options={[{ id: 'todo', label: `ต้องนับ (${pending.length})` }, { id: 'done', label: `ส่งแล้ว (${done.size})` }, { id: 'all', label: 'ทั้งหมด' }]} />
      </div>

      {pending.length > 0 && (
        <div className="progress-card">
          <div className="row-between"><b>นับแล้ว {counted} / {pending.length} รายการ</b><span className="muted small">{Math.round((counted / pending.length) * 100)}%</span></div>
          <div className="bar-track"><div className="bar-fill" style={{ width: `${(counted / pending.length) * 100}%` }} /></div>
        </div>
      )}

      <div className="toolbar row">
        <input className="input search d-only" style={{ maxWidth: 260 }} placeholder="กรองรายการที่นับ" value={q} onChange={(e) => setQ(e.target.value)} />
        <div style={{ flex: 1, minWidth: 240, maxWidth: 420 }}><ItemPicker items={items} onPick={(it) => setExtra((x) => (x.includes(it.code) ? x : [...x, it.code]))} placeholder="เพิ่มสินค้าที่ต้องการนับ (ค้นหา)" /></div>
        <button className="btn btn-soft" onClick={() => setScan(true)}><Icon name="scan" size={16} /> สแกน</button>
      </div>
      {scan && <ScanModal items={items} onClose={() => setScan(false)} onFound={(it) => {
        setScan(false); setExtra((x) => (x.includes(it.code) ? x : [...x, it.code])); setQ(it.code); setCat('ALL'); setVarOnly(false); setFilter('all')
        toast('พบ ' + it.name)
      }} />}
      {stale && <div className="date-lock">โหลดข้อมูลล่าสุดไม่ได้ (เน็ตหลุด) — ยอดเปิดอาจไม่ครบ รอเน็ตแล้วลองใหม่ก่อนส่ง</div>}
      {rowCats.length > 1 && <Chips value={cat} onChange={setCat} options={rowCats} />}
      <div className="filter-bar">
        <label className="check"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> แสดงสินค้าทั้งหมดในระบบ</label>
        <label className="check"><input type="checkbox" checked={varOnly} onChange={(e) => setVarOnly(e.target.checked)} /> เฉพาะรายการที่ยอดต่าง / ติดลบ</label>
        <span className="muted small">{shownAll.length} รายการ{showAll && shownAll.length > 80 ? ' (แสดง 80 แรก — ใช้ค้นหา/หมวดหมู่เพื่อกรอง)' : ''}</span>
        {(q || cat !== 'ALL' || varOnly || showAll) && <button className="link" onClick={() => { setQ(''); setCat('ALL'); setVarOnly(false); setShowAll(false) }}>ล้างตัวกรอง</button>}
      </div>

      <div className="check-list">
        {shown.length === 0 && <div className="empty-box">{filter === 'todo' && rows.length > 0 && rows.every((r) => done.has(r.code)) ? 'ส่งผลเช็คครบทุกรายการแล้ว' : rows.length === 0 ? 'ยังไม่มีรายการให้นับ — เบิกของก่อน หรือเพิ่มสินค้าด้านบน' : 'ไม่มีรายการในมุมมองนี้'}</div>}
        {shown.map((it) => {
          const locked = done.get(it.code)
          const e = entries[it.code] || blank
          const view = locked ? { rec: locked, m: metrics(it, locked), hasPhys: locked.phys_qty !== null } : build(it)
          const m = view.m
          const pour = it.size > 1
          const state = m.sysClose < 0 ? 'err' : view.hasPhys && m.variance !== 0 ? 'warn' : view.hasPhys ? 'ok' : 'idle'
          return (
            <div key={it.code} className={'check-card ' + state + (locked ? ' locked' : '')}>
              <div className="check-head">
                <div><div className="item-name">{it.name}</div><div className="item-meta">{it.code} · {it.unit}</div></div>
                {locked ? <span className="badge neutral"><Icon name="lock" size={12} /> {queued.has(it.code) ? 'รอส่ง' : 'ส่งแล้ว'}</span>
                  : state === 'err' ? <span className="badge err">ติดลบ</span>
                  : state === 'warn' ? <span className="badge warn">ต่าง {m.variance > 0 ? '+' : ''}{m.variance}</span>
                  : state === 'ok' ? <span className="badge ok">ตรง ✓</span>
                  : <span className="badge neutral">ยังไม่นับ</span>}
              </div>
              <div className="stat-row">
                <div><span>ยอดเปิด</span><b>{fmtQty(it, m.open)}</b></div>
                <div><span>เบิกเข้า</span><b>{fmtQty(it, m.req)}</b></div>
                <div><span>เสีย</span><b>{fmtQty(it, m.spoil)}</b></div>
                <div><span>ขาย</span><b>{m.sale}</b></div>
                <div className="hl"><span>ในระบบ</span><b>{fmtQty(it, m.sysClose)}</b></div>
              </div>
              {locked?.spoil_reason && <div className="sp-was">เหตุผลของเสีย: {locked.spoil_reason}</div>}
              {locked ? (
                <div className="stat-row result">
                  <div><span>นับจริง</span><b>{view.hasPhys ? fmtQty(it, m.close) : 'ไม่ได้นับ'}</b></div>
                  <div><span>ส่วนต่าง</span><b className={m.variance < 0 ? 'neg' : ''}>{m.variance || '-'}</b></div>
                  <div><span>ยอดขาย ฿</span><b>{money(m.rev)}</b></div>
                </div>
              ) : (
                <>
                <div className="inputs">
                  <label>เสีย/โอนออก ({it.unit})<input type="number" inputMode="decimal" step="any" min="0" value={e.spoil} onChange={(x) => set(it.code, { spoil: x.target.value })} /></label>
                  <label>ขาย POS ({pour ? 'oz' : it.unit})<input type="number" inputMode="decimal" step="any" min="0" value={e.sale} onChange={(x) => set(it.code, { sale: x.target.value })} /></label>
                  <label>นับจริง ({pour ? 'ขวด' : it.unit})<input className="strong" type="number" inputMode="decimal" step="any" min="0" value={e.physBtl} onChange={(x) => set(it.code, { physBtl: x.target.value })} /></label>
                  {pour && <label>นับจริง (oz)<input className="strong" type="number" inputMode="decimal" step="any" min="0" value={e.physOz} onChange={(x) => set(it.code, { physOz: x.target.value })} /></label>}
                </div>
                {n(e.spoil) > 0 && (
                  <div className={'sp-reason' + (e.reason ? '' : ' need')} role="group" aria-label="เหตุผลของเสีย">
                    <span>เหตุผล{!e.reason && ' (เลือก 1 ข้อ)'}</span>
                    {REASONS.map((x) => <button type="button" key={x} className={e.reason === x ? 'on' : ''} aria-pressed={e.reason === x} onClick={() => set(it.code, { reason: x })}>{x}</button>)}
                  </div>
                )}
                </>
              )}
            </div>
          )
        })}
      </div>

      {pending.length > 0 && (
        <div className="cart-bar">
          <div><b>{counted}/{pending.length}</b><span className="muted"> นับแล้ว</span></div>
          <button className="btn btn-primary" disabled={!canWrite || stale} onClick={() => noReason.length ? toast(`เลือกเหตุผลของช่องเสียให้ครบก่อน (${noReason[0].name})`, true) : setReview(true)}>ตรวจสอบและส่งผลเช็ค →</button>
        </div>
      )}

      {review && (
        <Modal title="ตรวจสอบผลเช็คสต็อก" onClose={() => setReview(false)}
          footer={<><button className="btn btn-ghost" onClick={() => setReview(false)}>กลับไปแก้ไข</button><button className="btn btn-primary" disabled={busy} onClick={submit}>{busy ? 'กำลังส่ง...' : 'ยืนยันส่งผลเช็ค'}</button></>}>
          <div className="notice"><Icon name="alert" size={16} /> เมื่อส่งแล้วจะ<b>แก้ไขไม่ได้</b>{notCounted > 0 && <> · มี <b>{notCounted}</b> รายการที่ยังไม่ได้นับ (จะใช้ยอดในระบบเป็นยอดปิด)</>}</div>
          <div className="list">
            {reviewRows.map(({ it, m, hasPhys }) => (
              <div className="list-row" key={it.code}>
                <div><b>{it.name}</b><div className="muted small">ระบบ {fmtQty(it, m.sysClose)} → ปิด {fmtQty(it, m.close)}{m.spoil > 0 && ` · เสีย ${fmtQty(it, m.spoil)} (${entries[it.code]?.reason})`}</div></div>
                {hasPhys ? (m.variance ? <span className="badge warn">ต่าง {m.variance > 0 ? '+' : ''}{m.variance}</span> : <span className="badge ok">ตรง</span>) : <span className="badge neutral">ไม่ได้นับ</span>}
              </div>
            ))}
          </div>
        </Modal>
      )}
    </>
  )
}
