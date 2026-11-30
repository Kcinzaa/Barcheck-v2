import { createClient } from '@supabase/supabase-js'
import { mockClient } from './mock'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** โหมดเดโม: ข้อมูลเก็บในเบราว์เซอร์ ใช้ทดสอบโดยไม่ต้องมี Supabase */
export const demo = import.meta.env.VITE_DEMO === 'true'
export const configured = demo || Boolean(url && key)
export const supabase: any = demo ? mockClient : createClient(url || 'http://localhost', key || 'missing')

// ผู้ใช้ล็อกอินด้วย username → แปลงเป็นอีเมลภายใน
export const usernameToEmail = (u: string) => `${u.trim().toLowerCase()}@barcheck.local`
