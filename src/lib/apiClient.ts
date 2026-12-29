/* ตัวแทน supabase-js เฉพาะส่วนที่แอปใช้ — คุยกับ /api/db (Neon) แทน หน้าจอต่าง ๆ จึงไม่ต้องแก้ */

export interface Session { user: { id: string; email: string } }
type Result = { data: any; error: { message: string } | null }

const SESSION_KEY = 'bc_session_user'
const DATA_CACHE = 'bc-data'
const listeners = new Set<(event: string, session: Session | null) => void>()

const stored = (): Session | null => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') } catch { return null } }
function setSession(session: Session | null, event: string) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session))
  else localStorage.removeItem(SESSION_KEY)
  listeners.forEach((f) => f(event, session))
}

async function call(payload: unknown): Promise<Result & { offline?: boolean }> {
  let res: Response
  try {
    res = await fetch('/api/db', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
  } catch (e) {
    return { data: null, error: { message: String(e) }, offline: true }
  }
  const body = await res.json().catch(() => null)
  if (res.status === 401 && (payload as { action: string }).action !== 'signIn') setSession(null, 'SIGNED_OUT')
  if (!res.ok || !body) return { data: null, error: body?.error ?? { message: `เซิร์ฟเวอร์ขัดข้อง (${res.status})` } }
  return { data: body.data, error: null }
}

/** อ่านข้อมูล: ออนไลน์ดึงของใหม่เสมอและเก็บไว้ ออฟไลน์ใช้ของที่เก็บไว้ (ล้างตอนออกจากระบบ) */
async function read(payload: unknown): Promise<Result> {
  const cache = typeof caches === 'undefined' ? null : await caches.open(DATA_CACHE).catch(() => null)
  const key = '/__data?q=' + encodeURIComponent(JSON.stringify(payload))
  const out = await call(payload)
  if (!out.error) await cache?.put(key, new Response(JSON.stringify(out.data))).catch(() => {})
  else if (out.offline) {
    const hit = await cache?.match(key)
    if (hit) return { data: await hit.json(), error: null }
  }
  return out
}

class Query implements PromiseLike<Result> {
  private spec: any
  private one = false
  constructor(table: string) { this.spec = { table, op: 'select', filters: [], orders: [] } }
  select(columns = '*') { this.spec.columns = columns; return this }
  insert(values: unknown) { this.spec.op = 'insert'; this.spec.values = values; return this }
  upsert(values: unknown, options?: { onConflict?: string }) { this.spec.op = 'upsert'; this.spec.values = values; this.spec.onConflict = options?.onConflict; return this }
  update(values: unknown) { this.spec.op = 'update'; this.spec.values = values; return this }
  delete() { this.spec.op = 'delete'; return this }
  private filter(op: string, column: string, value: unknown) { this.spec.filters.push([op, column, value]); return this }
  eq(c: string, v: unknown) { return this.filter('eq', c, v) }
  neq(c: string, v: unknown) { return this.filter('neq', c, v) }
  gt(c: string, v: unknown) { return this.filter('gt', c, v) }
  gte(c: string, v: unknown) { return this.filter('gte', c, v) }
  lt(c: string, v: unknown) { return this.filter('lt', c, v) }
  lte(c: string, v: unknown) { return this.filter('lte', c, v) }
  in(c: string, v: unknown[]) { return this.filter('in', c, v) }
  order(column: string, options?: { ascending?: boolean }) { this.spec.orders.push([column, options?.ascending !== false]); return this }
  limit(n: number) { this.spec.limit = n; return this }
  range(from: number, to: number) { this.spec.offset = from; this.spec.limit = to - from + 1; return this }
  single() { this.one = true; return this }

  private async run(): Promise<Result> {
    const payload = { action: 'query', query: this.spec }
    const out = await (this.spec.op === 'select' ? read(payload) : call(payload))
    if (!this.one || out.error) return out
    return out.data?.length === 1 ? { data: out.data[0], error: null } : { data: null, error: { message: 'ไม่พบข้อมูล' } }
  }

  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return this.run().then(ok, bad)
  }
}

export const apiClient = {
  from: (table: string) => new Query(table),
  async version(): Promise<string | null> {
    const out = await call({ action: 'version' })
    return out.error ? null : out.data
  },
  auth: {
    async signInWithPassword({ email, password }: { email: string; password: string }) {
      const out = await call({ action: 'signIn', email, password })
      if (!out.error) { localStorage.removeItem('bc_signout'); setSession(out.data, 'SIGNED_IN') }
      return { data: { session: out.data }, error: out.error }
    },
    async getSession() {
      // เคยกดออกจากระบบตอนเน็ตหลุด: ส่งคำสั่งออกให้สำเร็จก่อน ไม่งั้นคนถัดไปจะเข้าบัญชีเดิม
      if (localStorage.getItem('bc_signout')) {
        const bye = await call({ action: 'signOut' })
        if (!bye.error) localStorage.removeItem('bc_signout')
        return { data: { session: null }, error: null }
      }
      const out = await call({ action: 'session' })
      // ออฟไลน์หรือเซิร์ฟเวอร์ล่ม: ใช้ที่จำไว้ในเครื่อง เพื่อให้ยังเปิดแอปเช็คสต็อกได้
      if (out.error) return { data: { session: stored() }, error: null }
      const session: Session | null = out.data.user ? out.data : null
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session))
      else localStorage.removeItem(SESSION_KEY)
      return { data: { session }, error: null }
    },
    onAuthStateChange(f: (event: string, session: Session | null) => void) {
      listeners.add(f)
      return { data: { subscription: { unsubscribe: () => { listeners.delete(f) } } } }
    },
    async signOut() {
      const out = await call({ action: 'signOut' })
      if (out.error) localStorage.setItem('bc_signout', '1')
      setSession(null, 'SIGNED_OUT')
      return { error: out.error }
    },
    async updateUser({ password }: { password: string }) {
      const out = await call({ action: 'updatePassword', password })
      return { data: null, error: out.error }
    },
  },
  functions: {
    async invoke(_name: string, { body }: { body: unknown }) {
      const out = await call({ action: 'admin', body })
      return { data: out.error ? { error: out.error.message } : out.data, error: out.error }
    },
  },
  storage: {
    from: (_bucket: string) => ({
      async list(..._args: unknown[]) { return call({ action: 'backupList' }) },
      async download(name: string) {
        const out = await call({ action: 'backupGet', name })
        return { data: out.error ? null : new Blob([out.data], { type: 'application/json' }), error: out.error }
      },
    }),
  },
}
