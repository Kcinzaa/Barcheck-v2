import { expect, it } from 'vitest'
import { mergeRows } from '../src/lib/mergeRows'

it('เก็บแถวของเครื่องอื่นไว้ และใช้ค่าที่เครื่องนี้แก้เอง', () => {
  const local = { gin: 1, rum: 5, beer: 9 }
  const remote = { gin: 2, rum: 3, vodka: 4 }
  expect(mergeRows(local, remote, new Set(['rum']))).toEqual({ gin: 2, rum: 5, beer: 9, vodka: 4 })
})
it('แถวที่เครื่องนี้ลบ ต้องหายไป', () => {
  expect(mergeRows<number>({}, { gin: 2 }, new Set(['gin']))).toEqual({})
})
