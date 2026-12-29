import dict from './en.json'

/** สองภาษา: ข้อความในโค้ดเป็นภาษาไทยเป็นหลัก คำแปลอังกฤษอยู่ใน en.json (คีย์ = ข้อความไทย, {0} = ค่าที่แทรก) */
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

export function tr(s: string): string {
  if (lang !== 'en' || !TH.test(s)) return s
  let out = cache.get(s)
  if (out === undefined) {
    const [, head, body, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!
    out = head + english(body) + tail
    if (cache.size > 3000) cache.clear()
    cache.set(s, out)
  }
  return out
}
