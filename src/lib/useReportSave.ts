import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'
import { toast } from '../components/Toast'
import { mergeRows } from './mergeRows'
import { supabase } from './supabase'
import { thaiDate } from './util'

export type Save = 'idle' | 'saving' | 'saved' | 'error'

interface Options<R> {
  table: 'bar_reports' | 'produce_reports'
  barId: string; date: string; canWrite: boolean
  data: Record<string, R>; reportBy: string
  userId?: string; userName?: string
  has: (row: R) => boolean
  dirty: MutableRefObject<boolean>
  /** แถวที่เครื่องนี้แก้เอง */
  mine: MutableRefObject<Set<string>>
  setSave: (s: Save) => void
}

/** บันทึกอัตโนมัติหลังหยุดพิมพ์ 1 วินาที และส่งของที่ค้างทันทีเมื่อออกจากหน้า เปลี่ยนบาร์/วันที่ หรือพับจอ */
export function useReportSave<R>(o: Options<R>) {
  const { table, barId, date, canWrite, data, reportBy, dirty, mine, setSave } = o
  const latest = useRef(o)
  latest.current = o

  const write = useCallback(async (snap: Options<R>, touched: Set<string>): Promise<string | null> => {
    const now = await supabase.from(table).select('rows').eq('bar_id', barId).eq('report_date', date)
    if (now.error) return now.error.message
    const rows: Record<string, R> = {}
    Object.entries(mergeRows(snap.data as any, (now.data as any)?.[0]?.rows || {}, touched)).forEach(([k, v]) => { if (snap.has(v as R)) rows[k] = v as R })
    const { error } = await supabase.from(table).upsert(
      [{ report_date: date, bar_id: barId, rows, report_by: snap.reportBy || snap.userName || '', created_by: snap.userId, updated_at: new Date().toISOString() }],
      { onConflict: 'report_date,bar_id' },
    )
    return error ? error.message : null
  }, [table, barId, date])

  useEffect(() => {
    if (!dirty.current || !canWrite) return
    const t = setTimeout(async () => {
      setSave('saving')
      const sent = latest.current
      const error = await write(sent, mine.current)
      if (error) { setSave('error'); console.error(error); return }
      // พิมพ์ต่อระหว่างบันทึก: ยังถือว่าค้าง รอบถัดไปจะบันทึกให้
      if (latest.current.data === sent.data && latest.current.reportBy === sent.reportBy) { dirty.current = false; mine.current.clear() }
      setSave('saved'); window.dispatchEvent(new Event('bc-refresh'))
    }, 1000)
    return () => clearTimeout(t)
  }, [data, reportBy, canWrite, write, dirty, mine, setSave])

  useEffect(() => {
    const flush = () => {
      if (!dirty.current || !canWrite) return
      write(latest.current, new Set(mine.current)).then((error) => {
        if (error) toast(`บันทึกรายงานวันที่ ${thaiDate(date)} ไม่สำเร็จ — เปิดหน้านั้นแล้วกรอกใหม่`, true)
        else window.dispatchEvent(new Event('bc-refresh'))
      })
    }
    const hidden = () => { if (document.visibilityState === 'hidden') flush() }
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) { flush(); e.preventDefault() } }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('beforeunload', warn)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('beforeunload', warn)
      flush()
      dirty.current = false; mine.current.clear()
    }
  }, [write, canWrite, date, dirty, mine])
}
