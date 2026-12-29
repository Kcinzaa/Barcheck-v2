import { describe, expect, it } from 'vitest'
import { parseDecimal } from './decimal'

describe('parseDecimal', () => {
  it('เก็บจุดทศนิยมระหว่างพิมพ์', () => {
    expect(parseDecimal('1.')).toEqual({ text: '1.', value: 1 })
    expect(parseDecimal('1.5')).toEqual({ text: '1.5', value: 1.5 })
    expect(parseDecimal('0.')).toEqual({ text: '0.', value: 0 })
    expect(parseDecimal('0,5')).toEqual({ text: '0.5', value: 0.5 })
  })
  it('ช่องว่างคือไม่มีค่า และไม่รับตัวอักษร', () => {
    expect(parseDecimal('')).toEqual({ text: '', value: null })
    expect(parseDecimal('.')).toEqual({ text: '.', value: null })
    expect(parseDecimal('1.2.3')).toBeUndefined()
    expect(parseDecimal('-1')).toBeUndefined()
    expect(parseDecimal('a')).toBeUndefined()
  })
})
