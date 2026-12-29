import dict from './en.json'
import thai from './th.json'

/** สองภาษา: en.json แปลข้อความไทยในโค้ดเป็นอังกฤษ · th.json แปลคำอังกฤษบนหน้าจอเป็นไทย
 *  ข้อมูล (ชื่อสินค้า ชื่อบาร์ ชื่อหมวด ชื่อคน) ไม่แปล */
export type Lang = 'th' | 'en'
const TH = /[\u0E00-\u0E7F]/
const entries = Object.entries(dict as Record<string, string>)
const exact = new Map(entries)
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const literal = (s: string) => s.replace(/\{\d\}/g, '').length
const patterns = entries.filter(([k]) => /\{\d\}/.test(k) && TH.test(k)).sort((a, b) => literal(b[0]) - literal(a[0]))
  .map(([k, v]) => ({ re: new RegExp('^' + esc(k).replace(/\\\{\d\\\}/g, '([\\s\\S]*?)') + '$'), v }))
/** วลีสำหรับข้อความที่ต่อกันหลายส่วน */
const phrases = entries.filter(([k]) => !/\{\d\}/.test(k) && k.length >= 4).sort((a, b) => b[0].length - a[0].length)

let lang: Lang = typeof localStorage !== 'undefined' && localStorage.getItem('lang') === 'en' ? 'en' : 'th'
const listeners = new Set<() => void>()
const cache = new Map<string, string>()

export const getLang = () => lang
export const onLang = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export function setLang(next: Lang) {
  lang = next
  cache.clear()
  if (typeof localStorage !== 'undefined') localStorage.setItem('lang', next)
  if (typeof document !== 'undefined') document.documentElement.lang = next
  listeners.forEach((f) => f())
}
export const locale = () => (lang === 'en' ? 'en-GB' : 'th-TH')

function english(s: string): string {
  const found = exact.get(s)
  if (found !== undefined) return found
  for (const p of patterns) {
    const m = p.re.exec(s)
    if (m) return p.v.replace(/\{(\d)\}/g, (_, i) => tr(m[+i + 1] ?? ''))
  }
  let out = s
  for (const [k, v] of phrases) { if (out.includes(k)) out = out.split(k).join(v); if (!TH.test(out)) break }
  return out
}

const thExact = new Map(Object.entries(thai.dict as Record<string, string>))
const thTerms = (thai.terms as string[][]).map(([en, th]) => ({ re: new RegExp('(?<![A-Za-z])' + esc(en) + '(?![A-Za-z])', 'g'), th }))

function thaiOf(s: string): string {
  const found = thExact.get(s)
  if (found !== undefined) return found
  const oz = /^([\d.,]+)\s*\/?\s*oz$/i.exec(s)
  if (oz) return oz[1] + ' ออนซ์'
  const per = /^([\d.,]+)\s*oz\/(.+)$/i.exec(s)
  if (per) return `${per[1]} ออนซ์/${per[2]}`
  const book = /^Book (\d+)$/.exec(s)
  if (book) return `ใบจอง ${book[1]}`
  if (!TH.test(s)) return s
  return thTerms.reduce((out, t) => out.replace(t.re, t.th), s)
}

export function tr(s: string): string {
  if (lang === 'en' ? !TH.test(s) : !/[A-Za-z]/.test(s)) return s
  let out = cache.get(s)
  if (out === undefined) {
    const [, head, body, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!
    out = head + (lang === 'en' ? english(body) : thaiOf(body)) + tail
    if (cache.size > 3000) cache.clear()
    cache.set(s, out)
  }
  return out
}
