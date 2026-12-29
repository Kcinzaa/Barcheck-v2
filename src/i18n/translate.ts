import { Fragment } from 'react'
import { getLang, tr } from './core'

/** แปลข้อความตอนสร้าง element ของหน้าเว็บ — แปลเฉพาะสิ่งที่แสดงผล ไม่แตะ value หรือข้อมูลที่บันทึก */
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'data-label']
const prim = (v: unknown) => typeof v === 'string' || typeof v === 'number'

function kids(c: unknown): unknown {
  if (typeof c === 'string') return tr(c)
  if (!Array.isArray(c)) return c
  const out = c.slice()
  // ข้อความที่อยู่ติดกัน เช่น {n} รายการ รวมเป็นประโยคเดียวก่อนแปล (คงจำนวนช่องเดิม)
  for (let i = 0; i < out.length; i++) {
    if (!prim(out[i])) continue
    let j = i, text = ''
    while (j < out.length && prim(out[j])) text += out[j++]
    out[i] = tr(text)
    for (let k = i + 1; k < j; k++) out[k] = false
    i = j - 1
  }
  return out
}

export function translate(type: unknown, props: any): any {
  if (getLang() !== 'en' || !props || (typeof type !== 'string' && type !== Fragment)) return props
  const next = { ...props }
  if ('children' in next) next.children = kids(next.children)
  for (const a of ATTRS) if (typeof next[a] === 'string') next[a] = tr(next[a])
  return next
}
