import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { AppProvider } from './lib/data'
import { useLang } from './i18n/LangSwitch'
import './styles.css'

// เก็บตัวแอปไว้ใช้ตอนเน็ตหลุด (เฉพาะเว็บจริง ไม่ใช้ตอนพัฒนา)
if (import.meta.env.PROD && 'serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })

document.documentElement.lang = localStorage.getItem('lang') === 'en' ? 'en' : 'th'

/** เปลี่ยนภาษาแล้ววาดใหม่ทั้งแอป โดยไม่รีโหลด ข้อมูลที่กรอกค้างไว้ไม่หาย */
function Root() {
  useLang()
  return (
    <AppProvider>
      <App />
    </AppProvider>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>)
