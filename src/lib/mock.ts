/* Demo backend: จำลอง Supabase (auth + tables + กฎ RLS/trigger) ด้วย localStorage
   ใช้ทดสอบบน localhost โดยไม่ต้องมี Supabase — เปิดด้วย VITE_DEMO=true */
import seedItems from './mockItems.json'

type Row = Record<string, any>
const KEY = 'barcheck_demo_v2'
const BARS = ['Coconut Bar', 'Mango Bar', 'Pineapple Bar', 'Beach Club Bar', 'Palm Bar', 'Fisherman Terrace', 'Chomtalay Bar', 'Ray Bar', 'Tree House', 'The Cove', 'Pippin', 'Farm & Frame']
const barIds = ['coconut-bar', 'mango-bar', 'pineapple-bar', 'beach-club-bar', 'palm-bar', 'fisherman-terrace', 'chomtalay-bar', 'ray-bar', 'tree-house', 'the-cove', 'pippin', 'farm-and-frame']

const uid = () => crypto.randomUUID()
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' })

interface DB { tables: Record<string, Row[]>; passwords: Record<string, string>; session: string | null }

function seed(): DB {
  const mk = (username: string, full_name: string, role: string, bar_id: string | null) => ({ id: uid(), username, full_name, role, bar_id, active: true })
  const users = [
    mk('admin', 'ผู้ดูแลระบบ (Admin)', 'admin', null),
    mk('super', 'หัวหน้า (Supervisor)', 'supervisor', null),
    mk('staff1', 'พนักงาน Coconut Bar', 'staff', 'coconut-bar'),
    mk('staff2', 'พนักงาน Mango Bar', 'staff', 'mango-bar'),
  ]
  return {
    session: null,
    passwords: { admin: 'admin123', super: 'super123', staff1: 'staff123', staff2: 'staff123' },
    tables: {
      bars: BARS.map((name, i) => ({ id: barIds[i], code: 'BAR-' + String(i + 1).padStart(2, '0'), name, sort: i + 1 })),
      profiles: users,
      items: (seedItems as Row[]).map((i) => ({ ...i, grp: i.group, active: true })),
      requisitions: [],
      stock_movements: [],
      barchecks: [],
    },
  }
}

function load(): DB {
  try { const s = localStorage.getItem(KEY); if (s) return JSON.parse(s) } catch { /* ignore */ }
  const d = seed(); localStorage.setItem(KEY, JSON.stringify(d)); return d
}
let db = load()
const save = () => localStorage.setItem(KEY, JSON.stringify(db))

const me = () => db.tables.profiles.find((p) => p.id === db.session && p.active)
const err = (message: string) => ({ data: null, error: { message } })

/** จำลอง trigger เก็บประวัติ (supabase/migration_round2.sql) */
function audit(tbl: string, o: Row | null, n: Row | null) {
  const skip = ['id', ...(tbl === 'par_settings' ? ['bar_id', 'kind', 'item_key'] : []), 'created_at', 'created_by', 'updated_at', 'signature', 'rows', ...(tbl === 'items' ? ['soh'] : [])]
  const changes: Row = {}
  const add = (k: string, a: any, b: any) => { if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) changes[k] = [a ?? null, b ?? null] }
  Object.keys({ ...o, ...n }).filter((k) => !skip.includes(k)).forEach((k) => add(k, o?.[k], n?.[k]))
  Object.keys({ ...o?.rows, ...n?.rows }).forEach((k) => add('rows.' + k, o?.rows?.[k], n?.rows?.[k]))
  if (!Object.keys(changes).length) return
  const r = (n || o)!
  const key = tbl === 'items' ? r.code : tbl === 'profiles' ? r.username : tbl === 'requisitions' ? `${r.doc_no} · ${r.item_code}`
    : tbl === 'barchecks' ? `${r.check_date} · ${r.bar_id} · ${r.item_code}` : tbl === 'transfer_books' ? `${r.ref_no} · ${r.bar_id}` : tbl === 'par_settings' ? `${r.bar_id} · ${r.item_key}` : `${r.report_date} · ${r.bar_id}`
  const log = (db.tables.audit_log ||= [])
  const now = new Date().toISOString()
  const last = tbl.endsWith('_reports') && o ? log.find((x) => x.tbl === tbl && x.row_key === key && x.user_id === db.session && Date.now() - Date.parse(x.at) < 600000) : undefined
  if (last) { Object.keys(changes).forEach((k) => { if (last.changes[k]) changes[k][0] = last.changes[k][0] }); Object.assign(last.changes, changes); last.at = now }
  else log.push({ id: uid(), at: now, user_id: db.session, tbl, row_key: key, action: !o ? 'insert' : !n ? 'delete' : 'update', bar_id: r.bar_id ?? null, changes })
}

type Op = 'select' | 'insert' | 'update' | 'delete'
class Query implements PromiseLike<any> {
  private op: Op = 'select'
  private filters: ((r: Row) => boolean)[] = []
  private orders: [string, boolean][] = []
  private lim = Infinity
  private from = 0
  private body: any
  private one = false
  constructor(private t: string) {}
  upsert(rows: Row[], opts?: { onConflict?: string }) {
    if (this.t === 'bar_reports' || this.t === 'produce_reports') {
      const u = me(); const t = (db.tables[this.t] ||= [])
      if (!u || u.role === 'supervisor') return Promise.resolve(err('new row violates row-level security policy'))
      for (const r of rows) {
        if (u.role !== 'admin' && r.report_date !== today()) return Promise.resolve(err('new row violates row-level security policy'))
        const i = t.findIndex((x) => x.report_date === r.report_date && x.bar_id === r.bar_id)
        audit(this.t, i >= 0 ? t[i] : null, i >= 0 ? { ...t[i], ...r } : r)
        if (i >= 0) Object.assign(t[i], r); else t.push({ id: uid(), created_at: new Date().toISOString(), ...r })
      }
      void opts; save(); return Promise.resolve({ data: rows, error: null })
    }
    if (this.t === 'soh_reports') {
      const role = me()?.role
      if (role !== 'admin' && role !== 'supervisor') return Promise.resolve(err('permission denied'))
      const t = (db.tables[this.t] ||= [])
      rows.forEach((r) => {
        const i = t.findIndex((x) => x.bar_id === r.bar_id && x.report_date === r.report_date)
        if (i >= 0) Object.assign(t[i], r); else t.push({ id: uid(), created_at: new Date().toISOString(), ...r })
      })
      save(); return Promise.resolve({ data: rows, error: null })
    }
    if (me()?.role !== 'admin') return Promise.resolve(err('permission denied'))
    if (this.t === 'par_settings') {
      const t = (db.tables[this.t] ||= [])
      rows.forEach((r) => {
        const i = t.findIndex((x) => x.bar_id === r.bar_id && x.kind === r.kind && x.item_key === r.item_key)
        audit(this.t, i >= 0 ? t[i] : null, i >= 0 ? { ...t[i], ...r } : r)
        if (i >= 0) Object.assign(t[i], r); else t.push({ id: uid(), ...r })
      })
      save(); return Promise.resolve({ data: rows, error: null })
    }
    rows.forEach((r) => { const t = db.tables[this.t]; const i = t.findIndex((x) => x.code === r.code); if (i >= 0) Object.assign(t[i], r); else t.push({ active: true, ...r }) })
    save(); return Promise.resolve({ data: rows, error: null })
  }
  select() { return this }
  insert(b: any) { this.op = 'insert'; this.body = b; return this }
  update(b: any) { this.op = 'update'; this.body = b; return this }
  delete() { this.op = 'delete'; return this }
  eq(c: string, v: any) { this.filters.push((r) => r[c] === v); return this }
  lt(c: string, v: any) { this.filters.push((r) => r[c] < v); return this }
  gte(c: string, v: any) { this.filters.push((r) => r[c] >= v); return this }
  lte(c: string, v: any) { this.filters.push((r) => r[c] <= v); return this }
  order(c: string, o?: { ascending?: boolean }) { this.orders.push([c, o?.ascending !== false]); return this }
  limit(n: number) { this.lim = n; return this }
  range(a: number, b: number) { this.from = a; this.lim = b - a + 1; return this }
  single() { this.one = true; return this }
  then<A, B>(f?: (v: any) => A | PromiseLike<A>, r?: (e: any) => B | PromiseLike<B>) { return Promise.resolve(this.run()).then(f, r) }

  private allowed(): string | null {
    const u = me(); const role = u?.role
    if (!u) return 'ยังไม่ได้เข้าสู่ระบบ'
    const t = this.t
    if (this.op === 'select') {
      if (t === 'stock_movements' && role === 'staff') return 'permission denied'
      return null
    }
    if (t === 'requisitions' || t === 'barchecks') {
      if (this.op === 'insert') {
        const rows: Row[] = Array.isArray(this.body) ? this.body : [this.body]
        if (!(role === 'staff' || role === 'admin')) return 'new row violates row-level security policy'
        for (const r of rows) {
          const d = r.req_date ?? r.check_date
          if (d !== today()) return 'new row violates row-level security policy'
        }
        return null
      }
      return role === 'admin' ? null : 'permission denied (staff ห้ามแก้ไข/ลบข้อมูลที่บันทึกแล้ว)'
    }
    if (t === 'requisition_signatures') {
      if (this.op === 'insert') return role === 'admin' || role === 'staff' ? null : 'new row violates row-level security policy'
      return 'permission denied'
    }
    if (t === 'item_barcodes') {
      if (this.op === 'insert') return role === 'admin' || role === 'staff' ? null : 'new row violates row-level security policy'
      return 'permission denied'
    }
    if (t === 'transfer_books') {
      if (role === 'admin') return null
      if (role === 'staff' && (this.op === 'insert' || this.op === 'update')) return null
      return 'permission denied'
    }
    if (t === 'stock_movements') {
      if (this.op === 'insert') return role === 'admin' ? null : 'new row violates row-level security policy'
      return 'permission denied'
    }
    return role === 'admin' ? null : 'permission denied'
  }

  private visible(r: Row) {
    const u = me()!
    if (this.t === 'profiles') return r.id === u.id || u.role !== 'staff'
    if (this.t === 'requisitions' || this.t === 'barchecks') return true
    return true
  }

  private run(): any {
    const deny = this.allowed(); if (deny) return err(deny)
    const tbl = (db.tables[this.t] ||= [])
    const match = (r: Row) => this.visible(r) && this.filters.every((f) => f(r))
    if (this.op === 'select') {
      let rows = tbl.filter(match)
      for (const [c, asc] of [...this.orders].reverse()) rows = [...rows].sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1))
      rows = rows.slice(this.from, this.from + this.lim).map((r) => ({ ...r }))
      return this.one ? { data: rows[0] ?? null, error: rows[0] ? null : { message: 'not found' } } : { data: rows, error: null }
    }
    if (this.op === 'insert') {
      const rows: Row[] = (Array.isArray(this.body) ? this.body : [this.body]).map((r: Row) => ({
        id: uid(), created_at: new Date().toISOString(), created_by: me()!.id, active: true, ...r,
      }))
      const snapshot = JSON.stringify(db)
      for (const r of rows) {
        if (this.t === 'items' && tbl.some((x) => x.code === r.code)) { db = JSON.parse(snapshot); return err('duplicate key: items_pkey') }
        if (this.t === 'barchecks' && tbl.some((x) => x.check_date === r.check_date && x.bar_id === r.bar_id && x.item_code === r.item_code)) { db = JSON.parse(snapshot); return err('duplicate key: ข้อมูลเช็คสต็อกรายการนี้ถูกบันทึกแล้ว') }
        if (this.t === 'stock_movements') {
          const it = db.tables.items.find((x) => x.code === r.item_code)
          if (!it || it.soh + r.qty < 0) { db = JSON.parse(snapshot); return err('สต็อกไม่พอสำหรับตัดออก: ' + r.item_code) }
          it.soh = Math.round((it.soh + r.qty) * 100) / 100
        }
        if (this.t === 'requisitions') {
          const it = db.tables.items.find((x) => x.code === r.item_code)
          if (!it || it.soh < r.qty || !(r.qty > 0)) { db = JSON.parse(snapshot); return err('สต็อกคลังกลางไม่พอ: ' + r.item_code) }
          it.soh = Math.round((it.soh - r.qty) * 100) / 100
        }
        db.tables[this.t].push(r)
      }
      save(); return { data: rows, error: null }
    }
    if (this.op === 'update') {
      const hit = tbl.filter(match); hit.forEach((r) => { audit(this.t, r, { ...r, ...this.body }); Object.assign(r, this.body) }); save(); return { data: hit, error: null }
    }
    const hit = tbl.filter(match)
    hit.forEach((r) => audit(this.t, r, null))
    if (this.t === 'requisitions') hit.forEach((r) => { const it = db.tables.items.find((x) => x.code === r.item_code); if (it) it.soh += r.qty })
    db.tables[this.t] = tbl.filter((r) => !hit.includes(r)); save()
    return { data: hit, error: null }
  }
}

const listeners = new Set<(e: string, s: any) => void>()
const sessionObj = () => (db.session ? { user: { id: db.session } } : null)

export const mockClient: any = {
  functions: {
    invoke: async (_name: string, { body }: { body: Record<string, any> }) => {
      const u = me()
      if (!u || u.role !== 'admin') return { data: null, error: { message: 'เฉพาะแอดมินเท่านั้น' } }
      if (body.action === 'create') {
        const username = String(body.username || '').trim().toLowerCase()
        if (!/^[a-z0-9._-]{3,30}$/.test(username)) return { data: null, error: { message: 'ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - ยาว 3-30 ตัว' } }
        if (String(body.password || '').length < 6) return { data: null, error: { message: 'รหัสผ่านอย่างน้อย 6 ตัวอักษร' } }
        if (db.tables.profiles.some((p) => p.username === username)) return { data: null, error: { message: 'ชื่อผู้ใช้นี้มีอยู่แล้ว' } }
        const id = uid()
        db.tables.profiles.push({ id, username, full_name: body.full_name || username, role: body.role, bar_id: body.bar_id || null, active: true })
        db.passwords[username] = body.password; save(); return { data: { ok: true, id }, error: null }
      }
      if (body.action === 'reset_password') {
        const p = db.tables.profiles.find((x) => x.id === body.id)
        if (!p || String(body.password || '').length < 6) return { data: null, error: { message: 'รหัสผ่านอย่างน้อย 6 ตัวอักษร' } }
        db.passwords[p.username] = body.password; save(); return { data: { ok: true }, error: null }
      }
      return { data: null, error: { message: 'unknown action' } }
    },
  },
  from: (t: string) => new Query(t),
  auth: {
    getSession: async () => ({ data: { session: sessionObj() } }),
    onAuthStateChange: (cb: (e: string, s: any) => void) => {
      listeners.add(cb)
      return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } }
    },
    signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
      const username = email.split('@')[0]
      const p = db.tables.profiles.find((x) => x.username === username)
      if (!p || db.passwords[username] !== password) return { error: { message: 'Invalid login credentials' } }
      db.session = p.id; save(); listeners.forEach((l) => l('SIGNED_IN', sessionObj())); return { error: null }
    },
    signOut: async () => { db.session = null; save(); listeners.forEach((l) => l('SIGNED_OUT', null)); return { error: null } },
    updateUser: async ({ password }: { password: string }) => {
      const p = me(); if (!p) return { error: { message: 'not signed in' } }
      db.passwords[p.username] = password; save(); return { error: null }
    },
  },
}

export const resetDemo = () => { localStorage.removeItem(KEY); location.reload() }
