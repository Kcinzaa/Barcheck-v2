import { locale } from '../i18n/core'
import { useLive } from '../lib/live'
import { useEffect, useState } from 'react'
import Select from '../components/Select'
import { useApp } from '../lib/data'
import { supabase } from '../lib/supabase'

interface Log { id: string; at: string; user_id: string | null; tbl: string; row_key: string; action: 'insert' | 'update' | 'delete'; bar_id: string | null; changes: Record<string, [unknown, unknown]> }
const TABLES: Record<string, string> = { items: 'สินค้าในคลัง', profiles: 'ผู้ใช้งาน', bar_reports: 'BAR REPORT', produce_reports: 'ผลไม้และวัตถุดิบสด', requisitions: 'ใบเบิก', barchecks: 'เช็คสต็อก', transfer_books: 'Book / เซ็นรับ', par_settings: 'Par' }
const ACTION = { insert: 'เพิ่ม', update: 'แก้ไข', delete: 'ลบ' }
const FIELDS: Record<string, string> = { name: 'ชื่อ', cost: 'ต้นทุน', price: 'ราคาขาย', unit: 'หน่วย', size: 'ขนาด', grp: 'หมวด', active: 'ใช้งาน', role: 'สิทธิ์', full_name: 'ชื่อ-นามสกุล', bar_id: 'บาร์', qty: 'จำนวน', status: 'สถานะ', received_by: 'ผู้รับ', phys_qty: 'นับจริง', close_qty: 'ยอดปิด', sale_qty: 'ขาย', spoil_qty: 'เสีย', report_by: 'ผู้รายงาน', max: 'Par / Max', min: 'Min' }
const ROW_FIELDS: Record<string, string> = { ob: 'เปิด(ขวด)', oo: 'เปิด(oz)', op: 'เปิด', ds: 'Daily Store', pu: 'ซื้อ', ti: 'รับโอน', to: 'โอนออก', sp: 'ทิ้ง', sale: 'ขาย', sa: 'ขาย', cb: 'คงเหลือ(ขวด)', co: 'คงเหลือ(oz)', cl: 'คงเหลือ', rm: 'หมายเหตุ' }

const show = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '–'
  if (typeof v === 'object') return Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== null && x !== '').map(([k, x]) => `${ROW_FIELDS[k] || k} ${x}`).join(', ') || '–'
  return String(v)
}

/** ประวัติการแก้ไข — ฐานข้อมูลบันทึกเอง แก้หรือลบจากแอปไม่ได้ */
export default function History() {
  const { items } = useApp()
  const [tbl, setTbl] = useState('ALL')
  const [logs, setLogs] = useState<Log[] | null>(null)
  const [missing, setMissing] = useState(false)
  const [names, setNames] = useState<Map<string, string>>(new Map())
  useEffect(() => { supabase.from('profiles').select('id,full_name').then((r: any) => setNames(new Map((r.data || []).map((x: any) => [x.id, x.full_name])))) }, [])
  const tick = useLive()
  useEffect(() => {
    let live = true
    let q = supabase.from('audit_log').select('*')
    if (tbl !== 'ALL') q = q.eq('tbl', tbl)
    q.order('at', { ascending: false }).limit(200).then((r: any) => { if (live) { setMissing(!!r.error); setLogs(r.data || []) } })
    return () => { live = false }
  }, [tbl, tick])

  const itemName = (code: string) => items.find((i) => i.code === code)?.name
  const label = (k: string) => k.startsWith('rows.') ? itemName(k.slice(5)) || k.slice(5) : FIELDS[k] || k
  const title = (l: Log) => l.row_key.split(' · ').map((x) => itemName(x) || x).join(' · ')

  return (
    <>
      <div className="cr-bar">
        <Select value={tbl} onChange={setTbl} minWidth={220} options={[{ value: 'ALL', label: 'ทุกประเภท' }, ...Object.entries(TABLES).map(([value, l]) => ({ value, label: l }))]} />
        <span className="muted small">แสดง {logs?.length ?? 0} รายการล่าสุด</span>
      </div>
      {logs === null ? <div className="empty-box">กำลังโหลด...</div>
        : missing ? <div className="empty-box">ยังไม่ได้สร้างตารางประวัติ — ให้แอดมินรันไฟล์ <code>supabase/migration_round2.sql</code> ใน Supabase SQL Editor หนึ่งครั้ง</div>
        : logs.length === 0 ? <div className="empty-box">ยังไม่มีประวัติการแก้ไข</div>
        : logs.map((l) => {
          const ch = Object.entries(l.changes || {})
          return (
            <details key={l.id} className="sent-doc">
              <summary>
                <span><b>{TABLES[l.tbl] || l.tbl}</b> · {title(l)}</span>
                <span className="muted small">{(l.user_id && names.get(l.user_id)) || 'ระบบ'} · {new Date(l.at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })} · {ch.length} ช่อง</span>
                <span className={'badge ' + (l.action === 'delete' ? 'err' : l.action === 'insert' ? 'ok' : 'warn')}>{ACTION[l.action]}</span>
              </summary>
              <div className="list">
                {ch.map(([k, [a, b]]) => <div className="list-row" key={k}><div><b>{label(k)}</b><div className="muted small">{show(a)} → {show(b)}</div></div></div>)}
              </div>
            </details>
          )
        })}
    </>
  )
}
