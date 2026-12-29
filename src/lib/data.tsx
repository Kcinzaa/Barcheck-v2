import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from './apiClient'
import { supabase } from './supabase'
import { loadPars } from './par'
import { watch } from './watch'
import type { Bar, Item, Profile } from '../types'

interface Ctx {
  session: Session | null
  profile: Profile | null
  bars: Bar[]
  items: Item[]
  loading: boolean
  reloadItems: () => Promise<void>
  signOut: () => Promise<void>
}
const C = createContext<Ctx>(null as never)
export const useApp = () => useContext(C)

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [bars, setBars] = useState<Bar[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)

  // ไม่เปลี่ยนค่าถ้าข้อมูลเหมือนเดิม หน้าจอจะได้ไม่โหลดซ้ำโดยไม่จำเป็น
  const keep = <T,>(next: T) => <C,>(cur: C): C | T => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next)

  const reloadItems = useCallback(async () => {
    const { data } = await supabase.from('items').select('*').order('grp').order('name')
    if (data) setItems(keep(data as Item[]))
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }: any) => { setSession(data.session); if (!data.session) setLoading(false) })
    const { data: sub } = supabase.auth.onAuthStateChange((_e: any, s: any) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) { setProfile(null); return }
    setLoading(true)
    ;(async () => {
      const [p, b] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', session.user.id).single(),
        supabase.from('bars').select('*').order('sort'),
      ])
      setProfile((p.data as Profile | null) || null)
      setBars((b.data as Bar[]) || [])
      await Promise.all([reloadItems(), loadPars()])
      setLoading(false)
    })()
  }, [session, reloadItems])

  // ข้อมูลที่เครื่องอื่นบันทึกขึ้นเองภายในไม่กี่วินาที
  useEffect(() => {
    const version = (supabase as { version?: () => Promise<string | null> }).version
    if (!session || !version) return
    return watch(version, () => window.dispatchEvent(new Event('bc-refresh')))
  }, [session])

  useEffect(() => {
    if (!session) return
    const reload = async () => {
      const [p, b] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', session.user.id).single(),
        supabase.from('bars').select('*').order('sort'),
      ])
      if (p.data) setProfile(keep(p.data as Profile))
      if (b.data) setBars(keep(b.data as Bar[]))
      await Promise.all([reloadItems(), loadPars()])
    }
    window.addEventListener('bc-refresh', reload)
    return () => window.removeEventListener('bc-refresh', reload)
  }, [session, reloadItems])

  const signOut = async () => {
    await supabase.auth.signOut()
    // ล้างข้อมูลที่เก็บไว้ใช้ออฟไลน์ ไม่ให้คนถัดไปบนเครื่องเดียวกันเห็น
    await window.caches?.delete('bc-data')
  }

  return <C.Provider value={{ session, profile, bars, items, loading, reloadItems, signOut }}>{children}</C.Provider>
}
