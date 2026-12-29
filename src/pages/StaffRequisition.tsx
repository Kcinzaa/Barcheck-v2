import { locale } from '../i18n/core'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Icon from '../components/Icon'
import ItemPickModal from '../components/ItemPickModal'
import ParFillModal from '../components/ParFillModal'
import SignPad from '../components/SignPad'
import { Modal, Stepper } from '../components/ui'
import DecimalInput from '../components/DecimalInput'
import { toast } from '../components/Toast'
import { useApp } from '../lib/data'
import { supabase } from '../lib/supabase'
import { round2, todayBkk } from '../lib/util'
import type { Item, Requisition } from '../types'

export default function StaffRequisition({ barId, date, canWrite }: { barId: string; date: string; canWrite: boolean }) {
  const { items, bars, profile, reloadItems } = useApp()
  const bar = bars.find((b) => b.id === barId)
  const draftKey = `bc_req_${profile?.id}_${barId}_${date}`
  const [draft, setDraft] = useState<Record<string, number>>(() => { try { return JSON.parse(localStorage.getItem(draftKey) || '{}') } catch { return {} } })
  const [saved, setSaved] = useState<Requisition[]>([])
  const [approver, setApprover] = useState('')
  const [issuer, setIssuer] = useState('')
  const [picking, setPicking] = useState(false)
  const [parFill, setParFill] = useState(false)
  const [sign, setSign] = useState<string | null>(null)
  const [signs, setSigns] = useState<Record<string, string>>({})
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [fieldsOpen, setFieldsOpen] = useState(false)

  const loadSaved = useCallback(async () => {
    const { data } = await supabase.from('requisitions').select('*').eq('req_date', date).eq('bar_id', barId).order('created_at', { ascending: false })
    const rows = (data as Requisition[]) || []
    setSaved(rows)
    // ลายเซ็นผู้อนุมัติ (ถ้ายังไม่ได้สร้างตาราง จะไม่มีข้อมูลและไม่กระทบใบเบิก)
    const sg = await supabase.from('requisition_signatures').select('*').eq('req_date', date).eq('bar_id', barId)
    setSigns(Object.fromEntries(((sg.data as { batch_id: string; signature: string }[]) || []).map((x) => [x.batch_id, x.signature])))
  }, [date, barId])
  useEffect(() => { loadSaved() }, [loadSaved])
  useEffect(() => {
    try { if (Object.keys(draft).length) localStorage.setItem(draftKey, JSON.stringify(draft)); else localStorage.removeItem(draftKey) } catch { /* ignore */ }
  }, [draft, draftKey])
  // ใบเบิกที่เครื่องอื่นส่งขึ้นเอง (ไม่ล้างใบที่กำลังกรอก)
  useEffect(() => { window.addEventListener('bc-refresh', loadSaved); return () => window.removeEventListener('bc-refresh', loadSaved) }, [loadSaved])

  const byCode = useMemo(() => new Map(items.map((i) => [i.code, i])), [items])
  const lines = Object.entries(draft)
  const totalQty = round2(lines.reduce((s, [, v]) => s + v, 0))
  const batches = useMemo(() => { const m = new Map<string, Requisition[]>(); saved.forEach((r) => m.set(r.batch_id, [...(m.get(r.batch_id) || []), r])); return [...m.values()] }, [saved])
  const nextDoc = `REQ-${date.replace(/-/g, '')}-${bar?.code.replace('BAR-', '') || '00'}-${batches.length + 1}`

  const set = (code: string, v: number) => setDraft((d) => { const n = { ...d }; if (v > 0) n[code] = round2(v); else delete n[code]; return n })

  // จัดกลุ่มตามหมวดหมู่ (เหมือนใบเบิกเดิม)
  const grouped = useMemo(() => {
    const g = new Map<string, { it: Item; qty: number }[]>()
    Object.entries(draft).forEach(([code, qty]) => {
      const it = byCode.get(code); if (!it) return
      g.set(it.grp, [...(g.get(it.grp) || []), { it, qty }])
    })
    return [...g.entries()]
  }, [draft, byCode])

  const submit = async () => {
    setBusy(true)
    const batch = crypto.randomUUID()
    const { error } = await supabase.from('requisitions').insert(
      lines.map(([c, qty]) => ({ req_date: date, bar_id: barId, item_code: c, qty, batch_id: batch, doc_no: nextDoc, approver, issuer })),
    )
    setBusy(false)
    if (error) return toast('บันทึกไม่สำเร็จ: ' + error.message, true)
    toast(`ส่งใบเบิก ${nextDoc} (${lines.length} รายการ) เรียบร้อย`)
    if (sign) {
      const r = await supabase.from('requisition_signatures').insert({ batch_id: batch, req_date: date, bar_id: barId, signature: sign })
      if (r.error) toast('ส่งใบเบิกแล้ว แต่เก็บลายเซ็นไม่ได้ — ให้แอดมินรัน supabase/migration_round1.sql', true)
      setSign(null)
    }
    window.dispatchEvent(new Event('bc-refresh'))
    setDraft({}); setConfirm(false); setApprover(''); setIssuer('')
    await Promise.all([loadSaved(), reloadItems()])
  }

  let n = 0
  return (
    <>
      {!canWrite && <div className="date-lock">ดูย้อนหลังวันที่ {date} — พนักงานบันทึกใบเบิกได้เฉพาะวันนี้ (แอดมินบันทึกย้อนหลังได้)</div>}
      {canWrite && date !== todayBkk() && <div className="date-lock warn">กำลังบันทึกใบเบิกย้อนหลังของวันที่ {date}</div>}
      <div className="req-grid">
        <section className="req-left">
      <div className="doc-head d-only">
        <div className="doc-title"><h3>ใบเบิกของ · <span>{bar?.name} ({bar?.code})</span></h3><span className="badge neutral">ฉบับร่าง</span></div>
        <div className="row d-only">
          <button className="btn btn-soft" onClick={() => setPicking(true)}><Icon name="plus" size={16} /> เลือกสินค้า</button>
          <button className="btn btn-ghost" disabled={!canWrite} onClick={() => setParFill(true)}><Icon name="layers" size={16} /> เติมตาม Par</button>
          {lines.length > 0 && <button className="btn btn-ghost" onClick={() => setDraft({})}>ล้างรายการ</button>}
          <button className="btn btn-primary" disabled={!lines.length || !canWrite} onClick={() => setConfirm(true)}>ยืนยันการเบิก</button>
        </div>
      </div>

      <button className="m-only m-toggle" onClick={() => setFieldsOpen(!fieldsOpen)} aria-expanded={fieldsOpen}>
        <span>เลขที่ <b className="mono">{nextDoc}</b></span>
        <span>ผู้อนุมัติ / ผู้จ่ายของ <Icon name="chevron" size={16} className={fieldsOpen ? 'flip' : ''} /></span>
      </button>
      <div className={'doc-fields' + (fieldsOpen ? ' open' : '')}>
        <label>เลขที่ใบเบิก<input className="input mono" value={nextDoc} readOnly /></label>
        <label>ผู้ขอเบิก<input className="input" value={profile?.full_name || ''} readOnly /></label>
        <label>ผู้อนุมัติ<input className="input" value={approver} onChange={(e) => setApprover(e.target.value)} placeholder="ชื่อผู้อนุมัติ" /></label>
        <label>ผู้จ่ายของ<input className="input" value={issuer} onChange={(e) => setIssuer(e.target.value)} placeholder="ชื่อผู้จ่ายของ" /></label>
      </div>

      <div className="table-wrap d-only">
        <table>
          <thead><tr><th>#</th><th>รหัส</th><th>หมวดหมู่</th><th>รายการสินค้าที่เบิก</th><th>หน่วย</th><th className="r">สต็อกคลังกลาง</th><th className="r">จำนวนเบิก</th><th /></tr></thead>
          <tbody>
            {lines.length === 0 && (
              <tr><td colSpan={8} className="empty">
                ยังไม่มีรายการในใบเบิกนี้<br />
                <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={() => setPicking(true)}><Icon name="plus" size={16} /> เลือกสินค้าที่ต้องการเบิก</button>
              </td></tr>
            )}
            {grouped.map(([g, rows]) => [
              <tr key={'g' + g} className="grp-row"><td colSpan={6}>หมวดหมู่: {g} ({rows.length} รายการ)</td><td className="r mono">รวมหมวด: {round2(rows.reduce((s, r) => s + r.qty, 0))}</td><td /></tr>,
              ...rows.map(({ it, qty }) => { n++; return (
                <tr key={it.code}>
                  <td className="mono">{n}</td><td className="mono">{it.code}</td><td><span className="badge neutral">{it.grp}</span></td>
                  <td><b>{it.name}</b></td><td>{it.unit}</td><td className="r mono"><b>{it.soh}</b></td>
                  <td className="r"><DecimalInput className="num-cell" value={qty} max={it.soh} onValue={(v) => { if (v) set(it.code, v) }} onZero={() => set(it.code, 0)} aria-label={'จำนวนเบิก ' + it.name} /></td>
                  <td><button className="btn btn-danger-outline btn-sm" onClick={() => set(it.code, 0)}>ลบ</button></td>
                </tr>) }),
            ])}
          </tbody>
          {lines.length > 0 && <tfoot><tr><td colSpan={6} className="r"><b>รวมทั้งหมด ({lines.length} รายการ)</b></td><td className="r mono"><b>{totalQty}</b></td><td /></tr></tfoot>}
        </table>
      </div>

      <div className="m-only m-lines">
        {lines.length === 0 && (
          <div className="m-empty">
            <div className="m-empty-ico"><Icon name="box" size={30} /></div>
            <b>ยังไม่มีรายการในใบเบิก</b>
            <span>กด "เลือกสินค้า" ด้านล่างเพื่อเริ่มเบิกของ</span>
          </div>
        )}
        {grouped.map(([g, rows]) => (
          <section key={g} className="m-group">
            <div className="m-grp"><span>{g}</span><em>{rows.length} รายการ · รวม {round2(rows.reduce((a, r) => a + r.qty, 0))}</em></div>
            {rows.map(({ it, qty }) => (
              <div className="m-line" key={it.code}>
                <div className="m-line-main">
                  <b>{it.name}</b>
                  <small>{it.code} · {it.unit} · คลัง {it.soh}</small>
                </div>
                <Stepper value={qty} max={it.soh} onChange={(v) => set(it.code, v)} />
                <button className="m-del" onClick={() => set(it.code, 0)} aria-label={'ลบ ' + it.name}><Icon name="x" size={18} /></button>
              </div>
            ))}
          </section>
        ))}
        {lines.length > 0 && <div className="m-total">รวมทั้งหมด <b>{lines.length}</b> รายการ · จำนวน <b>{totalQty}</b></div>}
      </div>

        </section>
        <aside className="req-right">
        {batches.length === 0 && <div className="empty-box">ยังไม่มีใบเบิกที่ส่งวันนี้</div>}
        {batches.length > 0 && (
        <div className="sent-block">
          <div className="panel-head"><h2>ใบเบิกที่ส่งแล้ววันนี้ ({batches.length})</h2><span className="badge neutral"><Icon name="lock" size={12} /> อ่านอย่างเดียว</span></div>
          {batches.map((b) => (
            <details key={b[0].batch_id} className="sent-doc">
              <summary>
                <span className="mono"><b>{b[0].doc_no}</b></span>
                <span className="muted small">{new Date(b[0].created_at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })} น. · {b.length} รายการ · รวม {round2(b.reduce((s, r) => s + r.qty, 0))}{b[0].approver && ` · อนุมัติ: ${b[0].approver}`}{b[0].issuer && ` · จ่าย: ${b[0].issuer}`}</span>
                <span className="badge ok">ยืนยันแล้ว</span>
              </summary>
              {signs[b[0].batch_id] && <div className="rc-sig"><img src={signs[b[0].batch_id]} alt="ลายเซ็นผู้อนุมัติ" /></div>}
              <div className="list">
                {b.map((r) => { const it = byCode.get(r.item_code); return (
                  <div className="list-row" key={r.id}><div><b>{it?.name || r.item_code}</b><div className="muted small">{r.item_code}</div></div><div className="qty-pill">{r.qty} <span>{it?.unit}</span></div></div>) })}
              </div>
            </details>
          ))}
        </div>
      )}
        </aside>
      </div>

      <div className="m-only m-actionbar no-print">
        <button className="btn btn-soft" onClick={() => setPicking(true)}><Icon name="plus" size={18} /> เลือกสินค้า</button>
        <button className="btn btn-ghost m-clear" disabled={!canWrite} onClick={() => setParFill(true)} aria-label="เติมตาม Par"><Icon name="layers" size={16} /> เติม Par</button>
        {lines.length > 0 && <button className="btn btn-ghost m-clear" onClick={() => setDraft({})} aria-label="ล้างรายการ"><Icon name="x" size={16} /> ล้าง</button>}
        <button className="btn btn-primary" disabled={!lines.length || !canWrite} onClick={() => setConfirm(true)}>ยืนยันการเบิก{lines.length ? ' (' + lines.length + ')' : ''}</button>
      </div>

      {picking && <ItemPickModal title="เลือกสินค้าที่ต้องการเบิก" items={items} selected={draft} onSet={set} onClose={() => setPicking(false)} />}

      {parFill && <ParFillModal barId={barId} barName={bar?.name || ''} date={date} items={items} draft={draft} onClose={() => setParFill(false)}
        onFill={(add) => { setDraft((d) => ({ ...d, ...add })); setParFill(false); toast(`เติม ${Object.keys(add).length} รายการลงใบเบิกแล้ว — ตรวจแล้วกดยืนยัน`) }} />}

      {confirm && (
        <Modal title={`ยืนยันส่งใบเบิก ${nextDoc}`} onClose={() => { setConfirm(false); setSign(null) }}
          footer={<><button className="btn btn-ghost" onClick={() => { setConfirm(false); setSign(null) }}>กลับไปแก้ไข</button><button className="btn btn-primary" disabled={busy} onClick={submit}>{busy ? 'กำลังส่ง...' : 'ยืนยันส่งใบเบิก'}</button></>}>
          <div className="notice"><Icon name="alert" size={16} /><span>เมื่อส่งแล้วจะ<b>แก้ไขหรือลบไม่ได้</b> และระบบจะตัดสต็อกคลังกลางทันที กรุณาตรวจสอบให้ถูกต้อง</span></div>
          <div className="muted small">{bar?.name} · {lines.length} รายการ · รวม {totalQty}{approver && ` · ผู้อนุมัติ ${approver}`}{issuer && ` · ผู้จ่ายของ ${issuer}`}</div>
          <div className="pf-sign"><b>ลายเซ็นผู้อนุมัติ <small>(ไม่บังคับ)</small></b><SignPad onChange={setSign} height="clamp(160px, 26vh, 260px)" label={'ลงชื่อ ' + (approver || 'ผู้อนุมัติ')} /></div>
        </Modal>
      )}
    </>
  )
}
