import { tr } from '../i18n/core'
import LangSwitch from '../i18n/LangSwitch'
import { useState } from 'react'
import { BeachBar } from '../components/Art'
import { AppLogo } from '../components/ui'
import { demo, supabase, usernameToEmail } from '../lib/supabase'
import { resetDemo } from '../lib/mock'
import { thaiDate, todayBkk } from '../lib/util'

export default function Login() {
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await supabase.auth.signInWithPassword({ email: usernameToEmail(user), password: pass })
    if (error) setErr(error.message === 'Invalid login credentials' ? 'ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง' : !navigator.onLine || /fetch|network/i.test(error.message) ? 'เชื่อมต่อไม่ได้ — ตรวจอินเทอร์เน็ตแล้วลองใหม่' : error.message)
    setBusy(false)
  }

  return (
    <main className="bc-login">
      <div className="login-lang"><LangSwitch /></div>
      <BeachBar />
      <section className="bc-hello">
        <p className="bc-mark">KATATHANI<span>PHUKET BEACH RESORT</span></p>
        <h1>Barcheck</h1>
        <p>เบิกของ เช็คสต็อก และรายงานบาร์ ครบในที่เดียว</p>
      </section>
      <form className="bc-card" onSubmit={submit}>
        <div className="bc-card-head">
          <AppLogo size={56} />
          <div><h2>เข้าสู่ระบบ</h2><p>{thaiDate(todayBkk())}</p></div>
        </div>
        <div className="form-group">
          <label>ชื่อผู้ใช้งาน (Username)</label>
          <input className="input" value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" required />
        </div>
        <div className="form-group">
          <label>รหัสผ่าน (Password)</label>
          <input className="input" type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" required />
        </div>
        {err && <div className="login-err">{err}</div>}
        <button className="btn btn-primary" style={{ width: '100%', padding: 11 }} disabled={busy}>
          {busy ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
        </button>
        {demo && (
          <div className="demo-box">
            <b>โหมดเดโม (ข้อมูลอยู่ในเบราว์เซอร์)</b>
            <div>admin / admin123 · super / super123</div>
            <div>staff1 / staff123 (Coconut) · staff2 / staff123 (Mango)</div>
            <a href="#" onClick={(e) => { e.preventDefault(); if (confirm(tr('ล้างข้อมูลเดโมทั้งหมด?'))) resetDemo() }}>รีเซ็ตข้อมูลเดโม</a>
          </div>
        )}
      </form>
    </main>
  )
}
