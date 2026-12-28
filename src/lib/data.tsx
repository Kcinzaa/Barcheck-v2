import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { loadPars } from './par'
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

  const reloadItems = useCallback(async () => {
    const { data } = await supabase.from('items').select('*').order('grp').order('name')
    setItems((data as Item[]) || [])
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

  const signOut = async () => {
    await supabase.auth.signOut()
    // ล้างข้อมูลที่เก็บไว้ใช้ออฟไลน์ ไม่ให้คนถัดไปบนเครื่องเดียวกันเห็น
    await window.caches?.delete('bc-data')
  }

  return <C.Provider value={{ session, profile, bars, items, loading, reloadItems, signOut }}>{children}</C.Provider>
}
