import type { Q } from './db.js'
import { TABLES } from './schema.js'

export type FilterOp = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in'
export interface QuerySpec {
  table: string
  op: 'select' | 'insert' | 'upsert' | 'update' | 'delete'
  columns?: string
  filters?: [FilterOp, string, unknown][]
  orders?: [string, boolean][]
  limit?: number
  offset?: number
  values?: unknown
  onConflict?: string
}

export class BadRequest extends Error {}

const MAX_ROWS = 1000 // เท่าเพดานของ Supabase (fetchAll ในหน้าเว็บอิงเลขนี้)
const COMPARE: Record<string, string> = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }

/** ชื่อคอลัมน์จากหน้าเว็บ: รับเฉพาะรูปแบบที่ปลอดภัย แล้วครอบด้วยเครื่องหมายคำพูด */
function ident(name: unknown): string {
  if (typeof name !== 'string' || !/^[a-z_][a-z0-9_]{0,62}$/.test(name)) throw new BadRequest('ชื่อคอลัมน์ไม่ถูกต้อง')
  return `"${name}"`
}

function rowsOf(values: unknown): Record<string, unknown>[] {
  const rows = Array.isArray(values) ? values : [values]
  if (!rows.every((r) => r && typeof r === 'object' && !Array.isArray(r))) throw new BadRequest('ข้อมูลไม่ถูกต้อง')
  return rows as Record<string, unknown>[]
}

/** แปลงคำขอเป็น SQL — ค่าทั้งหมดส่งเป็นพารามิเตอร์ ชนิดข้อมูลให้ Postgres แปลงเองจากโครงสร้างตาราง */
export function buildQuery(spec: QuerySpec): Q | null {
  if (!Object.hasOwn(TABLES, spec.table)) throw new BadRequest(`ไม่รู้จักตาราง ${spec.table}`)
  const table = `public."${spec.table}"`
  const params: unknown[] = []
  const bind = (v: unknown) => `$${params.push(v)}`

  const where = () => {
    const parts = (spec.filters ?? []).map(([op, col, value]) => {
      const c = `_t.${ident(col)}`
      if (op === 'in') {
        if (!Array.isArray(value)) throw new BadRequest('ตัวกรองไม่ถูกต้อง')
        return value.length ? `${c} in (${value.map(bind).join(', ')})` : 'false'
      }
      if (!Object.hasOwn(COMPARE, op)) throw new BadRequest('ตัวกรองไม่ถูกต้อง')
      return `${c} ${COMPARE[op]} ${bind(value)}`
    })
    return parts.length ? ` where ${parts.join(' and ')}` : ''
  }

  if (spec.op === 'select') {
    const cols = !spec.columns || spec.columns.trim() === '*' ? '_t.*' : spec.columns.split(',').map((c) => `_t.${ident(c.trim())}`).join(', ')
    const filter = where()
    const order = (spec.orders ?? []).map(([col, asc]) => `_t.${ident(col)} ${asc ? 'asc' : 'desc'}`)
    const limit = Math.max(0, Math.min(Math.trunc(Number(spec.limit ?? MAX_ROWS)) || 0, MAX_ROWS))
    const offset = Math.max(0, Math.trunc(Number(spec.offset ?? 0)) || 0)
    const inner = `select ${cols} from ${table} _t${filter}${order.length ? ' order by ' + order.join(', ') : ''} limit ${limit} offset ${offset}`
    return { text: `select coalesce(json_agg(_r), '[]'::json) as data from (${inner}) _r`, params }
  }

  // แก้/ลบโดยไม่มีเงื่อนไขไม่ได้ (เหมือน PostgREST)
  if ((spec.op === 'update' || spec.op === 'delete') && !spec.filters?.length) throw new BadRequest('ต้องระบุเงื่อนไขก่อนแก้หรือลบ')
  if (spec.op === 'delete') return { text: `delete from ${table} _t${where()}`, params }

  const rows = rowsOf(spec.values)
  if (!rows.length) return null
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r).filter((k) => r[k] !== undefined)))]
  if (!keys.length) return null
  const cols = keys.map(ident)

  if (spec.op === 'update') {
    const data = bind(JSON.stringify(rows[0]))
    const set = cols.map((c) => `${c} = _v.${c}`).join(', ')
    return { text: `update ${table} _t set ${set} from jsonb_populate_record(null::${table}, ${data}::jsonb) _v${where()}`, params }
  }

  if (spec.op !== 'insert' && spec.op !== 'upsert') throw new BadRequest('คำสั่งไม่ถูกต้อง')
  const data = bind(JSON.stringify(rows))
  let text = `insert into ${table} (${cols.join(', ')}) select ${cols.join(', ')} from jsonb_populate_recordset(null::${table}, ${data}::jsonb)`
  if (spec.op === 'upsert') {
    const target = (spec.onConflict || TABLES[spec.table]).split(',').map((c) => ident(c.trim()))
    const rest = cols.filter((c) => !target.includes(c))
    text += ` on conflict (${target.join(', ')}) do ` + (rest.length ? `update set ${rest.map((c) => `${c} = excluded.${c}`).join(', ')}` : 'nothing')
  }
  return { text, params }
}
