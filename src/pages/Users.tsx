import { tr } from '../i18n/core'
import { useLive } from '../lib/live'
import Select from '../components/Select'
import Icon from '../components/Icon'
import { useEffect, useState } from 'react'
import { Modal } from '../components/ui'
import { toast } from '../components/Toast'
import { useApp } from '../lib/data'
import { supabase } from '../lib/supabase'
import AutoBackups from '../components/AutoBackups'
import { fetchRows } from '../lib/fetchAll'
import type { Profile, Role } from '../types'

/** ชื่อ (slug) ของ Edge Function ที่ติดตั้งไว้ — ตั้งใน .env ได้ด้วย VITE_ADMIN_FN (Supabase ตั้ง slug สุ่มให้ตอนสร้างและแก้ภายหลังไม่ได้) */
const ADMIN_FN = (import.meta.env.VITE_ADMIN_FN as string | undefined) || 'admin-users'

/** เรียก Edge Function แล้วคืนข้อความผิดพลาดจริง (supabase-js ซ่อนเนื้อหาเมื่อสถานะไม่ใช่ 2xx) */
async function callAdmin(body: Record<string, unknown>): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke(ADMIN_FN, { body })
  if (!error && !data?.error) return null
  if (data?.error) return data.error
  const ctx = (error as { context?: Response }).context
  if (ctx && typeof ctx.clone === 'function') {
    try { const j = await ctx.clone().json(); if (j?.error) return j.error } catch { /* ignore */ }
    if (ctx.status === 404) return 'ไม่พบฟังก์ชันบนเซิร์ฟเวอร์ — ตรวจ VITE_ADMIN_FN ใน .env.local ให้ตรงกับ slug ของ Edge Function'
    if (ctx.status === 401) return 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่'
  }
  return error?.message?.includes('Failed to send') ? 'เชื่อมต่อฟังก์ชันไม่ได้ (ตรวจว่า Deploy แล้ว และ VITE_ADMIN_FN ถูกต้อง)' : (error?.message || 'ไม่สำเร็จ')
}

export default function Users() {
  const { bars } = useApp()
  const [users, setUsers] = useState<Profile[]>([])
  const [edit, setEdit] = useState<Record<string, Partial<Profile>>>({})
  const [adding, setAdding] = useState(false)
  const [nu, setNu] = useState({ username: '', password: '', full_name: '', role: 'staff' as Role, bar_id: '' })
  const [busy, setBusy] = useState(false)

  const createUser = async () => {
    setBusy(true)
    const err = await callAdmin({ action: 'create', ...nu })
    setBusy(false)
    if (err) return toast(err, true)
    toast('เพิ่มผู้ใช้แล้ว: ' + nu.username)
    setAdding(false); setNu({ username: '', password: '', full_name: '', role: 'staff', bar_id: '' }); await load()
  }
  const resetPassword = async (u: Profile) => {
    const p = prompt(tr('ตั้งรหัสผ่านใหม่ให้') + ' ' + u.username + ' ' + tr('(อย่างน้อย 6 ตัวอักษร)'))
    if (!p) return
    const err = await callAdmin({ action: 'reset_password', id: u.id, password: p })
    if (err) return toast(err, true)
    toast('ตั้งรหัสผ่านใหม่ให้ ' + u.username + ' แล้ว')
  }

  const load = async () => {
    const { data } = await supabase.from('profiles').select('*').order('username')
    setUsers((data as Profile[]) || [])
  }
  const tick = useLive()
  useEffect(() => { load() }, [tick])

  const patch = (id: string, p: Partial<Profile>) => setEdit((e) => ({ ...e, [id]: { ...e[id], ...p } }))
  const save = async (id: string) => {
    const { error } = await supabase.from('profiles').update(edit[id]).eq('id', id)
    if (error) return toast(error.message, true)
    setEdit(({ [id]: _, ...rest }) => rest); await load(); toast('บันทึกแล้ว')
  }

  const backup = async () => {
    const out: Record<string, unknown> = { exported_at: new Date().toISOString() }
    const failed: string[] = []
    for (const [t, key] of [['bars', 'id'], ['profiles', 'id'], ['items', 'code'], ['requisitions', 'id'], ['barchecks', 'id'], ['stock_movements', 'id'], ['bar_reports', 'id'], ['produce_reports', 'id'], ['transfer_books', 'id'], ['requisition_signatures', 'batch_id'], ['audit_log', 'id'], ['item_barcodes', 'barcode'], ['par_settings', 'id']]) {
      const r = await fetchRows(() => supabase.from(t).select('*').order(key))
      out[t] = r.data
      if (r.error) failed.push(t)
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' }))
    a.download = `Barcheck_สำรองข้อมูลทั้งหมด_${new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' })}.json`
    a.click()
    if (failed.length) toast('สำรองข้อมูลแล้ว แต่ดึงบางตารางไม่ได้: ' + failed.join(', '), true)
    else toast('สำรองข้อมูลแล้ว')
  }

  return (
    <>
      <div className="page-head"><div><h1>ผู้ใช้งาน</h1><p className="sub">กำหนดบทบาทและบาร์เริ่มต้นของแต่ละบัญชี (พนักงานสลับไปบาร์อื่นได้)</p></div><div className="row"><button className="btn btn-ghost" onClick={backup}><Icon name="database" size={15} /> สำรองข้อมูล (JSON)</button><button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" size={15} /> เพิ่มผู้ใช้</button></div></div>
      <AutoBackups />
      <div className="panel"><div className="table-wrap">
        <table className="rtable">
          <thead><tr><th>Username</th><th>ชื่อ</th><th>บทบาท</th><th>บาร์ประจำ</th><th>ใช้งาน</th><th /></tr></thead>
          <tbody>
            {users.map((u) => {
              const v = { ...u, ...edit[u.id] }
              return (
                <tr key={u.id}>
                  <td className="mono c-name" data-label="Username"><b>{u.username}</b></td>
                  <td data-label="ชื่อ"><input className="input" value={v.full_name} onChange={(e) => patch(u.id, { full_name: e.target.value })} /></td>
                  <td data-label="บทบาท">
                    <Select value={v.role} onChange={(r) => patch(u.id, { role: r as Role })} minWidth={170} options={[{ value: 'staff', label: 'Bar Staff', sub: 'เบิก/เช็คสต็อก' }, { value: 'supervisor', label: 'Supervisor', sub: 'ดูข้อมูล' }, { value: 'admin', label: 'Admin', sub: 'จัดการทั้งหมด' }]} />
                  </td>
                  <td data-label="บาร์เริ่มต้น">
                    <Select value={v.bar_id || ''} onChange={(b) => patch(u.id, { bar_id: b || null })} minWidth={200} options={[{ value: '', label: 'ทุกบาร์' }, ...bars.map((b) => ({ value: b.id, label: b.name, sub: b.code }))]} />
                  </td>
                  <td data-label="ใช้งาน"><input type="checkbox" checked={v.active} onChange={(e) => patch(u.id, { active: e.target.checked })} /></td>
                  <td className="nowrap c-act">{edit[u.id] && <button className="btn btn-primary btn-sm" onClick={() => save(u.id)}>บันทึก</button>} <button className="btn btn-ghost btn-sm" onClick={() => resetPassword(u)}><Icon name="key" size={13} /> ตั้งรหัสผ่านใหม่</button></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div></div>

      {adding && (
        <Modal title="เพิ่มผู้ใช้ใหม่" onClose={() => setAdding(false)}
          footer={<><button className="btn btn-ghost" onClick={() => setAdding(false)}>ยกเลิก</button><button className="btn btn-primary" disabled={busy || !nu.username || nu.password.length < 6} onClick={createUser}>{busy ? 'กำลังสร้าง...' : 'เพิ่มผู้ใช้'}</button></>}>
          <div className="form-grid">
            <label>ชื่อผู้ใช้ (Username)<input className="input mono" autoComplete="off" value={nu.username} onChange={(e) => setNu({ ...nu, username: e.target.value.toLowerCase() })} placeholder="เช่น coconut1" /></label>
            <label>รหัสผ่าน (อย่างน้อย 6 ตัว)<input className="input" type="text" autoComplete="new-password" value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} /></label>
            <label className="span2">ชื่อ-นามสกุล / ตำแหน่ง<input className="input" value={nu.full_name} onChange={(e) => setNu({ ...nu, full_name: e.target.value })} /></label>
            <label>บทบาท<Select value={nu.role} onChange={(r) => setNu({ ...nu, role: r as Role })} minWidth={200} options={[{ value: 'staff', label: 'Bar Staff', sub: 'เบิก/เช็คสต็อก' }, { value: 'supervisor', label: 'Supervisor', sub: 'ดูข้อมูล' }, { value: 'admin', label: 'Admin', sub: 'จัดการทั้งหมด' }]} /></label>
            <label>บาร์เริ่มต้น<Select value={nu.bar_id} onChange={(b) => setNu({ ...nu, bar_id: b })} minWidth={200} options={[{ value: '', label: 'ทุกบาร์' }, ...bars.map((b) => ({ value: b.id, label: b.name, sub: b.code }))]} /></label>
          </div>
          <p className="muted small" style={{ marginTop: 12 }}>ผู้ใช้เข้าระบบด้วยชื่อผู้ใช้และรหัสผ่านนี้ ไม่ต้องใช้อีเมล</p>
        </Modal>
      )}
    </>
  )
}
