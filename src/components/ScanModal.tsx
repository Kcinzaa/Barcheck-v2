import { useEffect, useRef, useState } from 'react'
import ItemPicker from './ItemPicker'
import { Modal } from './ui'
import { toast } from './Toast'
import { supabase } from '../lib/supabase'
import type { Item } from '../types'

const LOCAL = 'bc_barcodes'
const local = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(LOCAL) || '{}') } catch { return {} } }

/** หาว่าบาร์โค้ดนี้คือสินค้าไหน: รหัสสินค้าตรง ๆ → ที่เคยจับคู่ในฐานข้อมูล → ที่จำไว้ในเครื่อง */
async function lookup(code: string): Promise<string> {
  const { data } = await supabase.from('item_barcodes').select('*').eq('barcode', code)
  return data?.[0]?.item_code || local()[code] || ''
}

/** สแกนบาร์โค้ด/QR ด้วยกล้อง หรือใช้เครื่องยิงบาร์โค้ด/พิมพ์เอง — ครั้งแรกที่ไม่รู้จักให้เลือกสินค้าแล้วจำไว้ */
export default function ScanModal({ items, onFound, onClose }: { items: Item[]; onFound: (it: Item) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [unknown, setUnknown] = useState('')
  const [typed, setTyped] = useState('')
  const [camError, setCamError] = useState('')
  const busy = useRef(false)

  const handle = async (raw: string) => {
    const code = raw.trim()
    if (!code || busy.current) return
    busy.current = true
    const itemCode = items.some((i) => i.code === code) ? code : await lookup(code)
    const it = items.find((i) => i.code === itemCode && i.active)
    if (it) { navigator.vibrate?.(80); onFound(it) } else { setUnknown(code); busy.current = false }
  }
  const handleRef = useRef(handle)
  handleRef.current = handle

  useEffect(() => {
    if (unknown) return
    let stop: (() => void) | undefined
    let dead = false
    ;(async () => {
      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser')
        const ctl = await new BrowserMultiFormatReader().decodeFromConstraints({ video: { facingMode: 'environment' } }, video.current!, (r) => { if (r) handleRef.current(r.getText()) })
        if (dead) ctl.stop(); else stop = () => ctl.stop()
      } catch {
        if (!dead) setCamError('เปิดกล้องไม่ได้ — อนุญาตการใช้กล้อง หรือพิมพ์รหัสด้านล่าง')
      }
    })()
    return () => { dead = true; stop?.() }
  }, [unknown])

  const remember = async (it: Item) => {
    const { error } = await supabase.from('item_barcodes').insert({ barcode: unknown, item_code: it.code })
    if (error) {
      localStorage.setItem(LOCAL, JSON.stringify({ ...local(), [unknown]: it.code }))
      toast('จำบาร์โค้ดไว้ในเครื่องนี้เท่านั้น — ให้แอดมินรัน supabase/migration_round3.sql เพื่อใช้ร่วมกันทุกเครื่อง', true)
    }
    onFound(it)
  }

  return (
    <Modal title="สแกนบาร์โค้ด" onClose={onClose} footer={<button className="btn btn-ghost" onClick={onClose}>ปิด</button>}>
      {unknown ? (
        <div className="sc-new">
          <p>ยังไม่รู้จักบาร์โค้ด <b className="mono">{unknown}</b><br />เลือกว่าเป็นสินค้าไหน ครั้งต่อไปจะรู้จักเอง</p>
          <ItemPicker items={items} onPick={remember} />
          <button className="link" onClick={() => setUnknown('')}>สแกนใหม่</button>
        </div>
      ) : (
        <>
          {camError ? <div className="notice">{camError}</div> : <video ref={video} className="sc-video" muted playsInline />}
          <form className="sc-type" onSubmit={(e) => { e.preventDefault(); handle(typed); setTyped('') }}>
            <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="พิมพ์รหัส หรือยิงด้วยเครื่องอ่านบาร์โค้ด" />
            <button className="btn btn-soft" type="submit">ค้นหา</button>
          </form>
        </>
      )}
    </Modal>
  )
}
