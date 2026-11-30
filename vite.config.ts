import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// VITE_BASE: โฟลเดอร์ที่เว็บอยู่ เช่น '/' (โดเมนของตัวเอง/Netlify/Vercel) หรือ '/ชื่อ-repo/' (GitHub Pages)
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return { base: env.VITE_BASE || '/', plugins: [react()] }
})
