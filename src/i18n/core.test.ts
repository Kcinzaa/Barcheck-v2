import { afterAll, describe, expect, it } from 'vitest'
import { locale, setLang, tr } from './core'

describe('tr', () => {
  afterAll(() => setLang('th'))
  it('leaves Thai alone until English is chosen', () => {
    setLang('th')
    expect(tr('ออกจากระบบ')).toBe('ออกจากระบบ')
  })
  it('translates exact text, keeping surrounding spaces', () => {
    setLang('en')
    expect(tr(' ออกจากระบบ ')).toBe(' Sign out ')
    expect(locale()).toBe('en-GB')
  })
  it('fills the values of a sentence pattern', () => {
    setLang('en')
    expect(tr('คลังกลาง: หมด 3 · ใกล้หมด 14 รายการ')).toBe('Central store: 3 out · 14 running low')
  })
  it('does not touch text without Thai', () => {
    setLang('en')
    expect(tr('Coconut Bar')).toBe('Coconut Bar')
  })
})
