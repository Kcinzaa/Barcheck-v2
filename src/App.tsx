import { useEffect, useState } from 'react'
import { Logo } from './components/ui'
import Icon from './components/Icon'
import BarRail, { type BarStatus } from './components/BarRail'
import { ToastHost, toast } from './components/Toast'
import { useApp } from './lib/data'
import { configured, demo, supabase } from './lib/supabase'
import { thaiDate, todayBkk } from './lib/util'
import Login from './pages/Login'
import StaffBarcheck from './pages/StaffBarcheck'
import StaffRequisition from './pages/StaffRequisition'
import SupervisorHub from './pages/SupervisorHub'
import type { Role } from './types'

/** ตัวอักษรแรกแบบครบกลุ่มอักขระ (ไม่ตัดสระ/วรรณยุกต์ไทยหาย) */
const firstLetter = (s: string) => {
  const t = (s || '?').trim()
  // Intl.Segmenter อยู่นอก lib ES2020 ของ TypeScript จึงเข้าถึงผ่าน any
  const Seg = (Intl as any).Segmenter
  try { return String([...new Seg('th', { granularity: 'grapheme' }).segment(t)][0].segment).toUpperCase() } catch { return t[0].toUpperCase() }
}

const ROLE_LABEL: Record<Role, string> = { staff: 'พนักงานบาร์', supervisor: 'ผู้ดูแล', admin: 'ผู้ดูแลระบบ' }

/** โครงแบบพอดีหน้าจอ: แถบบนคงที่ + แถบบาร์ด้านซ้าย + พื้นที่ทำงาน (เลื่อนเฉพาะในกรอบของมัน) */
export default function App() {
  const { session, profile, bars, loading, signOut } = useApp()
  const [pickedBar, setPickedBar] = useState(() => { try { return localStorage.getItem('bc_bar') || '' } catch { return '' } })
  const chooseBar = (id: string) => { setPickedBar(id); try { localStorage.setItem('bc_bar', id) } catch { /* ignore */ } }
  const [status, setStatus] = useState<Record<string, BarStatus>>({})
  const [tick, setTick] = useState(0)
  const [barTab, setBarTab] = useState<'req' | 'check'>('req')
  const [mode, setMode] = useState<'work' | 'sup'>('work')

  useEffect(() => { const f = () => setTick((t) => t + 1); window.addEventListener('bc-refresh', f); return () => window.removeEventListener('bc-refresh', f) }, [])

  const role = profile?.role
  const canWork = role === 'staff' || role === 'admin'
  const canSup = role === 'supervisor' || role === 'admin'

  // สถานะของทุกบาร์วันนี้ (จุดสีบนแถบบาร์ + แถบสรุปงานวันนี้)
  useEffect(() => {
    if (!canWork) return
    const d = todayBkk()
    Promise.all([supabase.from('requisitions').select('bar_id').eq('req_date', d), supabase.from('barchecks').select('bar_id').eq('check_date', d)]).then(([r, c]: any[]) => {
      const m: Record<string, BarStatus> = {}
      ;(r.data || []).forEach((x: any) => { (m[x.bar_id] ||= { req: 0, chk: 0 }).req++ })
      ;(c.data || []).forEach((x: any) => { (m[x.bar_id] ||= { req: 0, chk: 0 }).chk++ })
      setStatus(m)
    })
  }, [canWork, tick])

  if (!configured) {
    return (
      <div className="auth-shell"><div className="auth-card" style={{ textAlign: 'left' }}>
        <h1>ยังไม่ได้ตั้งค่า Supabase</h1>
        <p>สร้างไฟล์ <code>.env</code> จาก <code>.env.example</code> แล้วใส่ VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY</p>
      </div></div>
    )
  }
  if (!session) return <><Login /><ToastHost /></>
  if (loading) return <div className="auth-shell"><div className="spinner" /></div>
  if (!profile || !profile.active) {
    return (
      <div className="auth-shell"><div className="auth-card">
        <h1>บัญชีนี้ยังไม่ได้เปิดใช้งาน</h1>
        <p className="muted">ติดต่อผู้ดูแลระบบ</p>
        <button className="btn btn-ghost" onClick={signOut}>ออกจากระบบ</button>
      </div></div>
    )
  }

  const barId = pickedBar || profile.bar_id || ''
  const bar = bars.find((b) => b.id === barId)
  const st = status[barId] || { req: 0, chk: 0 }
  const view = canWork && canSup ? mode : canWork ? 'work' : 'sup'

  const changePassword = async () => {
    const p = prompt('รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)')
    if (!p) return
    if (p.length < 6) return toast('รหัสผ่านสั้นเกินไป', true)
    const { error } = await supabase.auth.updateUser({ password: p })
    toast(error ? error.message : 'เปลี่ยนรหัสผ่านแล้ว', !!error)
  }

  return (
    <div className="app">
      <header className="bar-top no-print">
        <div className="top-brand"><Logo size={38} /><div><b>Barcheck</b><span>KATATHANI PHUKET BEACH RESORT</span></div></div>
        {canWork && canSup && (
          <div className="mode-sw">
            <button className={view === 'work' ? 'on' : ''} onClick={() => setMode('work')}><Icon name="clipboard" size={15} />งานบาร์</button>
            <button className={view === 'sup' ? 'on' : ''} onClick={() => setMode('sup')}><Icon name="chart" size={15} />ผู้ดูแล</button>
          </div>
        )}
        <div className="top-date"><Icon name="calendar" size={15} /> {thaiDate(todayBkk())}</div>
        <div className="top-user">
          <div className="avatar">{firstLetter(profile.full_name)}</div>
          <div className="top-user-info"><b>{profile.full_name}</b><span>{ROLE_LABEL[profile.role]}</span></div>
          <button className="icon-btn" title="เปลี่ยนรหัสผ่าน" onClick={changePassword}><Icon name="key" size={17} /></button>
          <button className="icon-btn" title="ออกจากระบบ" onClick={signOut}><Icon name="logout" size={17} /></button>
        </div>
      </header>
      {demo && <div className="demo-banner no-print">โหมดเดโม — ข้อมูลเก็บในเบราว์เซอร์นี้เท่านั้น ไม่ได้เชื่อมต่อ Supabase</div>}

      <div className="app-body">
        {view === 'work' && <BarRail bars={bars} value={barId} onChange={chooseBar} status={status} />}
        <main className="app-main">
          {view === 'work' ? (
            !barId ? <div className="empty-box">เลือกบาร์ที่ปฏิบัติงานทางซ้ายก่อน</div> : (
              <>
                <div className="work-bar no-print">
                  <div className="work-who"><span className="chip-ico"><Icon name="pin" size={16} /></span><div><b>{bar?.name}</b><small>{bar?.code}</small></div></div>
                  <nav className="hub-tabs">
                    <button className={barTab === 'req' ? 'on' : ''} onClick={() => setBarTab('req')}><Icon name="box" size={16} />1. เบิกของบาร์</button>
                    <button className={barTab === 'check' ? 'on' : ''} onClick={() => setBarTab('check')}><Icon name="clipboard" size={16} />2. เช็คสต็อก</button>
                  </nav>
                  <div className="work-chips">
                    <span className={'st-chip' + (st.req ? ' ok' : '')}>{st.req ? <Icon name="check" size={13} /> : null} {st.req ? `เบิกแล้ว ${st.req} รายการ` : 'ยังไม่ได้เบิก'}</span>
                    <span className={'st-chip' + (st.chk ? ' ok' : '')}>{st.chk ? <Icon name="check" size={13} /> : null} {st.chk ? `เช็คแล้ว ${st.chk} รายการ` : 'ยังไม่ได้เช็คสต็อก'}</span>
                  </div>
                </div>
                {/* mount ทั้งสองแท็บไว้ เพื่อไม่ให้ใบเบิกที่กำลังกรอกหายตอนสลับแท็บ */}
                <div className="fill" hidden={barTab !== 'req'}><StaffRequisition key={'r' + barId} barId={barId} /></div>
                <div className="fill" hidden={barTab !== 'check'}><StaffBarcheck key={'c' + barId} barId={barId} /></div>
              </>
            )
          ) : (
            <div className="fill"><SupervisorHub /></div>
          )}
        </main>
      </div>
      <ToastHost />
    </div>
  )
}
