import { describe, expect, it } from 'vitest'
import { lowStock } from './stockLevel'

const item = (code: string, soh: number, active = true) => ({ code, soh, active })

describe('lowStock', () => {
  it('ไม่นับของยอด 0 ที่ไม่เคยมีในคลัง', () => {
    const r = lowStock([item('new', 0), item('gone', 0), item('few', 3), item('plenty', 50), item('off', 0, false)], new Set(['gone', 'off']))
    expect(r.list.map((i) => i.code)).toEqual(['gone', 'few'])
    expect([r.low, r.out]).toEqual([1, 1])
  })
  it('รับของเข้าจนพอแล้วไม่เตือน', () => {
    expect(lowStock([item('a', 10)], new Set(['a'])).list).toEqual([])
  })
})
