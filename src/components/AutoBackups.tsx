import { useEffect, useState } from 'react'
import { toast } from './Toast'
import { demo, supabase } from '../lib/supabase'

/** ไฟล์สำรองที่เซิร์ฟเวอร์ทำให้ทุกคืน (bucket "backups" — อ่านได้เฉพาะแอดมิน) */
export default function AutoBackups() {
  const [files, setFiles] = useState<string[] | null>(null)
  useEffect(() => {
    if (demo) return
    supabase.storage.from('backups').list('', { limit: 30, sortBy: { column: 'name', order: 'desc' } })
      .then((r: any) => setFiles((r.data || []).map((f: any) => f.name).filter((n: string) => n.endsWith('.json'))))
  }, [])
  const download = async (name: string) => {
    const { data, error } = await supabase.storage.from('backups').download(name)
    if (error) return toast('ดาวน์โหลดไม่สำเร็จ: ' + error.message, true)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(data)
    a.download = 'Barcheck_' + name
    a.click()
  }
  return (
    <p className="bk-note">
      <a href="/manual.html" target="_blank" rel="noreferrer">คู่มือพนักงาน 1 หน้า (พิมพ์แปะที่บาร์)</a>
      {files && (files.length
        ? <> · สำรองอัตโนมัติ {files.length} ไฟล์: {files.slice(0, 7).map((n) => <button key={n} className="link" style={{ marginRight: 8 }} onClick={() => download(n)}>{n.replace('.json', '')}</button>)}</>
        : ' · ยังไม่มีไฟล์สำรองอัตโนมัติ (ต้องรัน supabase/migration_auto.sql)')}
    </p>
  )
}
