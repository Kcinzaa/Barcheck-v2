import { describe, expect, it } from 'vitest'
import { parseSoh, summarizeSoh } from './soh'

const head = ['Article No.', 'Article', 'Item Group', 'ACT SOH', 'Base Unit', 'Unit Price', 'Total']

describe('parseSoh', () => {
  it('reads rows by header name, skipping rows without an article number', () => {
    const rows = parseSoh([head, [20000001, 'Campari', 'Aperitif', 24.5, 'OZ', 47.815, 1171.48], [null, 'Total Aperitif', null, null, null, null, 4445.05]])
    expect(rows).toEqual([{ c: '20000001', n: 'Campari', g: 'Aperitif', q: 24.5, u: 'OZ', p: 47.815, t: 1171.48 }])
  })
  it('computes the total when the column is empty and reads thousands separators', () => {
    expect(parseSoh([head, ['1', 'a', '', '2', 'OZ', '1,250.5', null]])[0]).toMatchObject({ g: 'อื่นๆ', p: 1250.5, t: 2501 })
  })
  it('rejects a file without the needed columns', () => {
    expect(() => parseSoh([['x', 'y'], [1, 2]])).toThrow('Article No.')
  })
})

describe('summarizeSoh', () => {
  it('totals value, counts negatives and ranks groups', () => {
    const s = summarizeSoh([
      { c: '1', n: 'a', g: 'Gin', q: 2, u: 'OZ', p: 10, t: 20 },
      { c: '2', n: 'b', g: 'Rum', q: -3, u: 'OZ', p: 10, t: -30 },
      { c: '3', n: 'c', g: 'Rum', q: 10, u: 'OZ', p: 10, t: 100 },
      { c: '4', n: 'd', g: 'Wine', q: 0, u: 'BTL', p: 10, t: 0 },
    ])
    expect(s).toMatchObject({ total: 90, have: 2, zero: 1, negativeValue: -30 })
    expect(s.negative.map((r) => r.c)).toEqual(['2'])
    expect(s.groups).toEqual([{ name: 'Rum', value: 70 }, { name: 'Gin', value: 20 }])
  })
})
