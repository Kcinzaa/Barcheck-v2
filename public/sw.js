/* เก็บตัวแอปและข้อมูลที่อ่านล่าสุดไว้ในเครื่อง เพื่อเปิดใช้ได้ตอนเน็ตหลุด — ออนไลน์จะดึงของใหม่เสมอ */
const SHELL = 'bc-shell-v1'
const DATA = 'bc-data'

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL)
    const res = await fetch('/', { cache: 'reload' })
    const html = await res.clone().text()
    await c.put('/', res)
    const assets = [...html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css|png|svg|webmanifest))"/g)].map((m) => m[1])
    await Promise.all(assets.map((u) => c.add(u).catch(() => {})))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((k) => k.startsWith('bc-shell') && k !== SHELL).map((k) => caches.delete(k)))
    await self.clients.claim()
  })())
})

/** ลองเน็ตก่อน ไม่ได้จึงใช้ของที่เก็บไว้ */
async function networkFirst(req, name, key) {
  const c = await caches.open(name)
  try {
    const res = await fetch(req)
    if (res.ok) c.put(key || req, res.clone())
    return res
  } catch (err) {
    const hit = await c.match(key || req)
    if (hit) return hit
    throw err
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  // ข้อมูลจาก Supabase (อ่านอย่างเดียว) — ล้างทิ้งตอนออกจากระบบ
  if (url.pathname.startsWith('/rest/v1/')) return e.respondWith(networkFirst(req, DATA))
  if (url.origin !== location.origin) return
  if (req.mode === 'navigate') return e.respondWith(networkFirst(req, SHELL, '/'))
  // ไฟล์ใน /assets/ ชื่อเปลี่ยนตามเนื้อหา ใช้ของที่เก็บได้เลย
  if (url.pathname.startsWith('/assets/')) {
    return e.respondWith(caches.open(SHELL).then(async (c) => {
      const hit = await c.match(req)
      if (hit) return hit
      const res = await fetch(req)
      if (res.ok) c.put(req, res.clone())
      return res
    }))
  }
  e.respondWith(networkFirst(req, SHELL))
})
