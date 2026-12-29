import { apiClient } from './apiClient'
import { mockClient } from './mock'

/** โหมดเดโม: ข้อมูลเก็บในเบราว์เซอร์ ใช้ทดสอบโดยไม่ต้องมีฐานข้อมูล */
export const demo = import.meta.env.VITE_DEMO === 'true'
// ชื่อ supabase คงไว้: ทุกหน้าเรียกผ่านชื่อนี้ แต่ข้างหลังคือ /api/db ที่ต่อ Neon
export const supabase: any = demo ? mockClient : apiClient

// ผู้ใช้ล็อกอินด้วย username → แปลงเป็นอีเมลภายใน
export const usernameToEmail = (u: string) => `${u.trim().toLowerCase()}@barcheck.local`
