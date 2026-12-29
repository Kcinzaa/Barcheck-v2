import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

/** ตัวแปลสองภาษาแทรกที่ JSX runtime */
const resolve = { alias: { '~i18n': fileURLToPath(new URL('./src/i18n', import.meta.url)) } }
const esbuild = { jsx: 'automatic' as const, jsxImportSource: '~i18n' }

// VITE_BASE: โฟลเดอร์ที่เว็บอยู่ เช่น '/' (โดเมนของตัวเอง/Netlify/Vercel) หรือ '/ชื่อ-repo/' (GitHub Pages)
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return { resolve, esbuild, base: env.VITE_BASE || '/', plugins: [react()] }
})
