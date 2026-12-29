import { neon } from '@neondatabase/serverless'

export interface Q { text: string; params?: unknown[] }
/** รันหลายคำสั่งใน transaction เดียว คืนแถวของแต่ละคำสั่ง (เทสต์ใช้ PGlite แทน Neon ได้) */
export interface Db { tx(queries: Q[]): Promise<any[][]> }

export function neonDb(url: string): Db {
  const sql = neon(url)
  return { tx: (queries) => sql.transaction(queries.map((q) => sql.query(q.text, q.params ?? []))) as Promise<any[][]> }
}

export const one = async <T = any>(db: Db, text: string, params: unknown[] = []): Promise<T | undefined> =>
  (await db.tx([{ text, params }]))[0][0] as T | undefined

export const all = async <T = any>(db: Db, text: string, params: unknown[] = []): Promise<T[]> =>
  (await db.tx([{ text, params }]))[0] as T[]

/** รันในฐานะผู้ใช้คนนั้น: policy RLS เดิมของ Supabase ทำงานเหมือนเดิม */
export async function asUser(db: Db, uid: string, queries: Q[]) {
  const results = await db.tx([
    { text: "set local timezone = 'UTC'" },
    { text: "select set_config('app.uid', $1, true)", params: [uid] },
    { text: 'set local role authenticated' },
    ...queries,
  ])
  return results.slice(3)
}
