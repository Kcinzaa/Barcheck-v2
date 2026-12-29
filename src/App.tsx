import { useEffect, useState, useRef } from 'react'
import { AppLogo } from './components/ui'
import Icon from './components/Icon'
import Alerts from './components/Alerts'
import NetBar from './components/NetBar'
import BarSwitcher, { type BarKind, type BarStatus } from './components/BarSwitcher'
import DatePicker from './components/DatePicker'
import Sheet from './components/Sheet'
import { SkyArt } from './components/Art'
import SideMenu from './components/SideMenu'
import { ToastHost, toast } from './components/Toast'
import { useApp } from './lib/data'
import { DEFAULT_PAGE, MOBILE_PRIMARY, pagesFor, type PageId } from './lib/nav'
import { clearRoute, SyncRoute, useHashPage } from './lib/route'
import { demo, supabase } from './lib/supabase'
import { shiftDate, thaiDate, todayBkk } from './lib/util'

/** หน้าที่ใช้ "วันที่ทำงาน" กลาง (เลือกที่หัวหน้า) */
const DATED = ['req', 'check', 'report', 'produce', 'dashboard', 'compare', 'print']
import BarReport from './pages/BarReport'
import Compare from './pages/Compare'
import CostReport from './pages/CostReport'
import History from './pages/History'
import ParSettings from './pages/ParSettings'
import Soh from './pages/Soh'
import LangSwitch from './i18n/LangSwitch'
import { tr } from './i18n/core'
import Dashboard from './pages/Dashboard'
import Login from './pages/Login'
import PrintDocs from './pages/PrintDocs'
import ProduceReport from './pages/ProduceReport'
import StaffBarcheck from './pages/StaffBarcheck'
import StaffRequisition from './pages/StaffRequisition'
import Stock from './pages/Stock'
import Users from './pages/Users'
import type { Role } from './types'

/** ตัวอักษรแรกแบบครบกลุ่มอักขระ (ไม่ตัดสระ/วรรณยุกต์ไทยหาย) */
const firstLetter = (s: string) => {
  const t = (s || '?').trim()
  // Intl.Segmenter อยู่นอก lib ES2020 ของ TypeScript จึงเข้าถึงผ่าน any
  const Seg = (Intl as any).Segmenter
  try { return String([...new Seg('th', { granularity: 'grapheme' }).segment(t)][0].segment).toUpperCase() } catch { return t[0].toUpperCase() }
}

const ROLE_LABEL: Record<Role, string> = { staff: 'พนักงานบาร์', supervisor: 'ผู้ดูแล', admin: 'ผู้ดูแลระบบ' }

/**
 * เดสก์ท็อป: เมนูด้านซ้าย (งานประจำบาร์ / ผู้ดูแล / ระบบ) + พื้นที่ทำงาน — เลือกบาร์จาก "ในหน้า"
 * มือถือ: แถบบนเล็ก + เมนูล่าง + แผง "เพิ่มเติม"
 */
export default function App() {
  const { session, profile, bars, loading, signOut: endSession } = useApp()
  const signOut = () => { clearRoute(); return endSession() }
  // บาร์/หน้าล่าสุดจำแยกตามผู้ใช้ (เครื่องที่หลายคนใช้ร่วมกัน คนถัดไปต้องไม่ได้บาร์ของคนก่อน)
  const [pickedBar, setPickedBar] = useState<{ uid: string; bar: string }>({ uid: '', bar: '' })
  const chooseBar = (id: string) => {
    if (!profile) return
    setPickedBar({ uid: profile.id, bar: id }); try { localStorage.setItem('bc_bar_' + profile.id, id) } catch { /* ignore */ }
  }
  const [status, setStatus] = useState<Record<string, BarStatus>>({})
  const [tick, setTick] = useState(0)
  const [viewDate, setViewDate] = useState(todayBkk())
  const hashPage = useHashPage()
  const [menuOpen, setMenuOpen] = useState(false)
  const [userOpen, setUserOpen] = useState(false)
  // กดย้อนกลับขณะเมนูเปิดอยู่ ให้เมนูปิดตามไปด้วย
  useEffect(() => { setMenuOpen(false); setUserOpen(false) }, [hashPage])

  useEffect(() => { const f = () => setTick((t) => t + 1); window.addEventListener('bc-refresh', f); return () => window.removeEventListener('bc-refresh', f) }, [])

  const today = useRef(todayBkk())
  useEffect(() => {
    const roll = () => {
      const now = todayBkk(), was = today.current
      if (document.visibilityState !== 'visible' || now === was) return
      today.current = now
      setViewDate((d) => (d === was ? now : d))
    }
    document.addEventListener('visibilitychange', roll); window.addEventListener('focus', roll)
    return () => { document.removeEventListener('visibilitychange', roll); window.removeEventListener('focus', roll) }
  }, [])

  const role = profile?.role
  const canWork = role === 'staff' || role === 'admin'

  // สถานะของทุกบาร์ในวันที่ทำงาน (แสดงบนแถบเลือกบาร์ ให้เห็นว่าบาร์ไหนยังไม่ได้ทำ)
  useEffect(() => {
    if (!profile) return
    let live = true
    Promise.all([
      supabase.from('requisitions').select('bar_id').eq('req_date', viewDate),
      supabase.from('barchecks').select('bar_id').eq('check_date', viewDate),
      supabase.from('bar_reports').select('bar_id,rows').eq('report_date', viewDate),
    ]).then(([r, c, p]: any[]) => {
      if (!live) return
      const m: Record<string, BarStatus> = {}
      const at = (id: string) => (m[id] ||= { req: 0, chk: 0, rep: 0 })
      ;(r.data || []).forEach((x: any) => { at(x.bar_id).req++ })
      ;(c.data || []).forEach((x: any) => { at(x.bar_id).chk++ })
      ;(p.data || []).forEach((x: any) => {
        at(x.bar_id).rep = Object.values(x.rows || {}).filter((v: any) => v && (v.sale != null || v.cb != null || v.co != null)).length
      })
      setStatus(m)
    })
    return () => { live = false }
  }, [profile?.id, viewDate, tick])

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

  const uid = profile.id
  const stored = (key: string) => { try { return localStorage.getItem(key + uid) || '' } catch { return '' } }
  const allowed = pagesFor(profile.role)
  const page = hashPage || stored('bc_page_')
  const cur = allowed.find((p) => p.id === page) || allowed.find((p) => p.id === DEFAULT_PAGE[profile.role]) || allowed[0]
  const go = (id: PageId) => {
    window.location.hash = id; setMenuOpen(false); window.scrollTo(0, 0)
  }
  const canWriteDate = viewDate === todayBkk() || profile.role === 'admin'
  const barId = (pickedBar.uid === uid ? pickedBar.bar : stored('bc_bar_')) || profile.bar_id || ''
  const needBar = !!cur.needsBar && !barId

  const changePassword = async () => {
    const p = prompt(tr('รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)'))
    if (!p) return
    if (p.length < 6) return toast('รหัสผ่านสั้นเกินไป', true)
    const { error } = await supabase.auth.updateUser({ password: p })
    toast(error ? error.message : 'เปลี่ยนรหัสผ่านแล้ว', !!error)
  }

  // มือถือ: ปุ่มหลักในเมนูล่าง + ที่เหลืออยู่ใน "เพิ่มเติม"
  const primary = MOBILE_PRIMARY[profile.role].map((id) => allowed.find((p) => p.id === id)).filter((p): p is NonNullable<typeof p> => !!p)
  const rest = allowed.filter((p) => !primary.some((q) => q.id === p.id))

  return (
    <div className="app">
      <SyncRoute page={cur.id} uid={uid} />
      <header className="bar-top no-print">
        <SkyArt />
        <div className="top-brand"><AppLogo size={52} /><div><b>Barcheck</b><span>KATATHANI PHUKET BEACH RESORT</span></div></div>
        <Alerts barId={barId} tick={tick} onGo={(p, b) => { if (b) chooseBar(b); if (p === 'report' || p === 'check') setViewDate(todayBkk()); go(p) }} />
        <LangSwitch />
        <div className="top-user">
          <button className="top-chip d-only" onClick={() => setUserOpen((v) => !v)} aria-haspopup="menu" aria-expanded={userOpen}>
            <span className="avatar" aria-hidden>{firstLetter(profile.full_name)}</span>
            <span className="top-user-info"><b>{profile.full_name}</b><span>{ROLE_LABEL[profile.role]} · @{profile.username}</span></span>
            <Icon name="chevron" size={16} />
          </button>
          <button className="avatar m-only" onClick={() => setMenuOpen(true)} aria-label="เมนูและบัญชีของฉัน">{firstLetter(profile.full_name)}</button>
          {userOpen && (
            <>
              <div className="top-pop-bg" onClick={() => setUserOpen(false)} />
              <div className="top-pop" role="menu">
                <div className="top-pop-who"><b>{profile.full_name}</b><span>{ROLE_LABEL[profile.role]} · @{profile.username}</span></div>
                <button role="menuitem" onClick={() => { setUserOpen(false); changePassword() }}><Icon name="key" size={17} />เปลี่ยนรหัสผ่าน</button>
                <button role="menuitem" className="danger" onClick={() => { setUserOpen(false); signOut() }}><Icon name="logout" size={17} />ออกจากระบบ</button>
              </div>
            </>
          )}
        </div>
      </header>
      {demo && <div className="demo-banner no-print">โหมดเดโม — ข้อมูลเก็บในเบราว์เซอร์นี้เท่านั้น ไม่ได้เชื่อมต่อฐานข้อมูล</div>}

      <NetBar user={uid} />

      <div className="app-body">
        <SideMenu pages={allowed} page={cur.id} onGo={go} />

        <main className="app-main">
          {<header className="ph no-print">
            <span className="ph-ico"><Icon name={cur.icon} size={22} /></span>
            <div className="ph-text"><h1>{cur.label}</h1>{cur.sub && <p>{cur.sub}</p>}</div>
            {DATED.includes(cur.id)
              ? (
                <div className="ph-date picker">
                  <button onClick={() => setViewDate(shiftDate(viewDate, -1))} aria-label="วันก่อนหน้า"><Icon name="left" size={16} /></button>
                  <DatePicker value={viewDate} max={todayBkk()} onChange={setViewDate} />
                  <button onClick={() => setViewDate(shiftDate(viewDate, 1))} disabled={viewDate >= todayBkk()} aria-label="วันถัดไป"><Icon name="right" size={16} /></button>
                  {viewDate !== todayBkk() && <button className="today-btn" onClick={() => setViewDate(todayBkk())}>วันนี้</button>}
                </div>
              )
              : null}
          </header>}

          {/* เลือกบาร์จากในหน้า (เฉพาะหน้าที่ทำงานกับบาร์) */}
          {cur.needsBar && (barId
            ? <BarSwitcher bars={bars} value={barId} status={status} kind={(cur.id === 'produce' ? 'report' : cur.id) as BarKind} onChange={chooseBar} />
            : <div className="fill"><BarSwitcher bars={bars} value={barId} status={status} kind={(cur.id === 'produce' ? 'report' : cur.id) as BarKind} onChange={chooseBar} /></div>)}

          {!needBar && (
            <>
              {/* mount เบิกของ/เช็คสต็อกไว้ตลอด เพื่อไม่ให้ใบเบิกที่กำลังกรอกหายเวลาสลับเมนู */}
              {canWork && barId && (
                <>
                  <div className="fill" hidden={cur.id !== 'req'}><StaffRequisition key={'r' + barId + viewDate} barId={barId} date={viewDate} canWrite={canWriteDate} /></div>
                  <div className="fill" hidden={cur.id !== 'check'}><StaffBarcheck key={'c' + barId + viewDate} barId={barId} date={viewDate} canWrite={canWriteDate} /></div>
                </>
              )}
              {cur.id === 'report' && barId && <div className="fill"><BarReport key={barId + viewDate} barId={barId} date={viewDate} canWrite={canWriteDate && profile.role !== 'supervisor'} /></div>}
              {cur.id === 'produce' && barId && <div className="fill"><ProduceReport key={'p' + barId + viewDate} barId={barId} date={viewDate} canWrite={canWriteDate && profile.role !== 'supervisor'} /></div>}
              {cur.id === 'dashboard' && <div className="fill"><Dashboard date={viewDate} setDate={setViewDate} onOpen={(p, b) => { if (b) chooseBar(b); go(p) }} /></div>}
              {cur.id === 'compare' && <div className="fill"><Compare date={viewDate} /></div>}
              {cur.id === 'cost' && <div className="fill"><CostReport /></div>}
              {cur.id === 'soh' && <div className="fill"><Soh /></div>}
              {cur.id === 'par' && profile.role === 'admin' && <div className="fill"><ParSettings /></div>}
              {cur.id === 'history' && <div className="fill"><History /></div>}
              {cur.id === 'stock' && <div className="fill"><Stock editable={profile.role === 'admin'} /></div>}
              {cur.id === 'print' && <div className="fill"><PrintDocs date={viewDate} /></div>}
              {cur.id === 'users' && profile.role === 'admin' && <div className="fill"><Users /></div>}
            </>
          )}
        </main>
      </div>

      {/* ===== มือถือ: เมนูล่าง ===== */}
      <nav className="m-nav m-only no-print" aria-label="เมนูหลัก">
        {primary.map((p) => (
          <button key={p.id} className={cur.id === p.id ? 'on' : ''} onClick={() => go(p.id)}><Icon name={p.icon} size={23} /><span>{p.short}</span></button>
        ))}
        {rest.length > 0 && (
          <button className={rest.some((p) => p.id === cur.id) ? 'on' : ''} onClick={() => setMenuOpen(true)}><Icon name="layers" size={23} /><span>เพิ่มเติม</span></button>
        )}
      </nav>

      {/* ===== มือถือ: เมนูเพิ่มเติม + บัญชี ===== */}
      <Sheet open={menuOpen} title="เมนู" onClose={() => setMenuOpen(false)}>
        <div className="acc-card">
          <div className="avatar big">{firstLetter(profile.full_name)}</div>
          <div><b>{profile.full_name}</b><span>{ROLE_LABEL[profile.role]} · @{profile.username}</span></div>
        </div>
        <div className="acc-list">
          {allowed.map((p) => (
            <button key={p.id} className={cur.id === p.id ? 'cur' : ''} onClick={() => go(p.id)}><Icon name={p.icon} size={20} />{p.label}</button>
          ))}
          <button onClick={() => { setMenuOpen(false); changePassword() }}><Icon name="key" size={20} />เปลี่ยนรหัสผ่าน</button>
          <button className="danger" onClick={() => { setMenuOpen(false); signOut() }}><Icon name="logout" size={20} />ออกจากระบบ</button>
        </div>
      </Sheet>
      <ToastHost />
    </div>
  )
}
