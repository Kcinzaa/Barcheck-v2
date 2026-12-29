import { useState } from 'react'
import { AppLogo } from '../components/ui'
import { demo, supabase, usernameToEmail } from '../lib/supabase'
import { resetDemo } from '../lib/mock'

export default function Login() {
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await supabase.auth.signInWithPassword({ email: usernameToEmail(user), password: pass })
    if (error) setErr('ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง')
    setBusy(false)
  }

  return (
    <div className="auth-shell">
      <form className="auth-card" onSubmit={submit}>
        <div className="login-brand">
          <AppLogo size={84} />
          <div className="wordmark">KATATHANI</div>
          <div className="wordmark-sub">PHUKET BEACH RESORT</div>
          <h1>Barcheck</h1>
          <svg className="wave" width="150" height="14" viewBox="0 0 150 14" fill="none" aria-hidden><path d="M2 8c14-8 24-8 36 0s24 8 36 0 24-8 36 0 24 8 38 0" stroke="#f7981d" strokeWidth="1.6" strokeLinecap="round" /></svg>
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
            <a href="#" onClick={(e) => { e.preventDefault(); if (confirm('ล้างข้อมูลเดโมทั้งหมด?')) resetDemo() }}>รีเซ็ตข้อมูลเดโม</a>
          </div>
        )}
      </form>
    </div>
  )
}
