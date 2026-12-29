const EVERY = 5_000
const IDLE = 10 * 60_000

/**
 * ถามเซิร์ฟเวอร์เป็นระยะว่าข้อมูลเปลี่ยนไหม ถ้าเปลี่ยนค่อยเรียก onChange
 * หยุดถามเมื่อซ่อนหน้าจอหรือไม่มีใครแตะนาน 10 นาที ฐานข้อมูลจะได้พัก แล้วเช็กทันทีเมื่อกลับมา
 */
export function watch(version: () => Promise<string | null>, onChange: () => void) {
  let last: string | null = null
  let active = Date.now()
  let busy = false
  let stopped = false
  const check = async () => {
    if (busy || document.visibilityState !== 'visible' || !navigator.onLine) return
    busy = true
    try {
      const v = await version()
      if (stopped || v === null) return
      if (last !== null && v !== last) onChange()
      last = v
    } catch { /* เน็ตหลุดชั่วคราว รอบหน้าค่อยลองใหม่ */ } finally { busy = false }
  }
  const touch = () => {
    const slept = Date.now() - active > IDLE
    active = Date.now()
    if (slept) check()
  }
  const wake = () => { active = Date.now(); check() }
  const timer = setInterval(() => { if (Date.now() - active <= IDLE) check() }, EVERY)
  const inputs = ['pointerdown', 'pointermove', 'keydown', 'scroll'] as const
  inputs.forEach((e) => addEventListener(e, touch, { passive: true, capture: true }))
  document.addEventListener('visibilitychange', wake)
  addEventListener('focus', wake)
  addEventListener('online', wake)
  check()
  return () => {
    stopped = true
    clearInterval(timer)
    inputs.forEach((e) => removeEventListener(e, touch, { capture: true }))
    document.removeEventListener('visibilitychange', wake)
    removeEventListener('focus', wake)
    removeEventListener('online', wake)
  }
}
