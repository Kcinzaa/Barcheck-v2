import { useEffect, useRef, useState } from 'react'

/** ตัวเลขนับขึ้นจากค่าเดิมไปค่าใหม่ เช่น "฿18,830.95" — ข้อความที่ไม่มีตัวเลขแสดงตามเดิม */
export default function CountUp({ value, ms = 800 }: { value: string; ms?: number }) {
  const [text, setText] = useState(value)
  const from = useRef(0)
  useEffect(() => {
    const m = value.match(/^([^\d]*)(\d[\d,]*(?:\.\d+)?)(.*)$/)
    const to = m ? Number(m[2].replace(/,/g, '')) : NaN
    if (!m || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { if (m) from.current = to; setText(value); return }
    const dec = m[2].split('.')[1]?.length || 0
    const start = from.current, t0 = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms), v = start + (to - start) * (1 - Math.pow(1 - p, 3))
      from.current = v
      setText(p === 1 ? value : m[1] + v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + m[3])
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, ms])
  return <>{text}</>
}
