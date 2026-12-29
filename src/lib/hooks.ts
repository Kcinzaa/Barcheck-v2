import { fetchRows } from './fetchAll'
import { useEffect, useRef, useState } from 'react'
import { useLive } from './live'
import { supabase } from './supabase'
import type { Barcheck, Requisition } from '../types'

export type Period = 'day' | 'month'

export function rangeOf(date: string, period: Period): [string, string] {
  if (period === 'day') return [date, date]
  const [y, m] = date.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  return [`${date.slice(0, 8)}01`, `${date.slice(0, 8)}${String(last).padStart(2, '0')}`]
}

/** โหลดใบเบิก + ผลเช็คสต็อก ของวัน/เดือนที่เลือก */
export function usePeriodData(date: string, period: Period) {
  const [reqs, setReqs] = useState<Requisition[]>([])
  const [checks, setChecks] = useState<Barcheck[]>([])
  const [loading, setLoading] = useState(true)
  const tick = useLive()
  const shownFor = useRef('')
  useEffect(() => {
    const [a, b] = rangeOf(date, period)
    let live = true
    const key = date + period
    if (shownFor.current !== key) setLoading(true)
    shownFor.current = key
    Promise.all([
      fetchRows(() => supabase.from('requisitions').select('*').gte('req_date', a).lte('req_date', b).order('created_at').order('id')),
      fetchRows(() => supabase.from('barchecks').select('*').gte('check_date', a).lte('check_date', b).order('created_at').order('id')),
    ]).then(([r, c]: any[]) => { if (!live) return; setReqs(r.data || []); setChecks(c.data || []); setLoading(false) })
    return () => { live = false }
  }, [date, period, tick])
  return { reqs, checks, loading }
}
