import { useEffect, useRef, useState } from 'react'

/** ช่องเซ็นชื่อ (เมาส์/นิ้ว/ปากกา) — ส่งภาพ PNG (data URL) ออกทาง onChange, ล้างแล้วส่ง null */
export default function SignPad({ onChange, height = 'clamp(220px, 38vh, 380px)', label = 'ลงชื่อผู้รับของ' }: { onChange: (png: string | null) => void; height?: number | string; label?: string }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const last = useRef<{ x: number; y: number } | null>(null)
  const [empty, setEmpty] = useState(true)

  // ปรับความละเอียดตามความกว้างจริง + จอ retina
  useEffect(() => {
    const c = cv.current; if (!c) return
    const fit = () => {
      const r = c.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1
      if (Math.abs(c.width - r.width * dpr) < 2 && Math.abs(c.height - r.height * dpr) < 2) return
      c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr)
      const g = c.getContext('2d')!; g.scale(dpr, dpr); g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0b2e4a'
      setEmpty(true); onChange(null)
    }
    fit(); const ro = new ResizeObserver(fit); ro.observe(c)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true; last.current = pos(e)
    const g = cv.current!.getContext('2d')!; g.beginPath(); g.arc(last.current.x, last.current.y, 1.2, 0, Math.PI * 2); g.fillStyle = '#0b2e4a'; g.fill()
  }
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return
    const p = pos(e); const g = cv.current!.getContext('2d')!
    g.beginPath(); g.moveTo(last.current.x, last.current.y); g.lineTo(p.x, p.y); g.stroke(); last.current = p
  }
  const up = () => {
    if (!drawing.current) return
    drawing.current = false; last.current = null; setEmpty(false); onChange(cv.current!.toDataURL('image/png'))
  }
  const clear = () => {
    const c = cv.current!; const g = c.getContext('2d')!; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.restore()
    setEmpty(true); onChange(null)
  }

  return (
    <div className="sp">
      <div className="sp-box" style={{ height }}>
        <canvas ref={cv} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="ช่องเซ็นชื่อ" />
        {empty && <span className="sp-hint">เซ็นชื่อในกรอบนี้ (ใช้เมาส์ นิ้ว หรือปากกา)</span>}
        <i className="sp-line" />
      </div>
      <div className="sp-foot"><span>{label}</span><button type="button" className="dash-link" onClick={clear} disabled={empty}>ล้างลายเซ็น</button></div>
    </div>
  )
}
