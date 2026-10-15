import { describe, it, expect } from 'vitest'
import { formatGreeting } from '~/utils/greeting'

describe('formatGreeting', () => {
  it('三個字的姓名取最後兩個字', () => {
    expect(formatGreeting('王小明')).toBe('小明 您好')
  })

  it('兩個字的姓名全部保留', () => {
    expect(formatGreeting('小明')).toBe('小明 您好')
  })

  it('四個字的姓名只取最後兩個字', () => {
    expect(formatGreeting('歐陽小明')).toBe('小明 您好')
  })

  it('單字姓名直接使用該字', () => {
    expect(formatGreeting('明')).toBe('明 您好')
  })

  it('前後空白會先去掉再取字', () => {
    expect(formatGreeting('  王小明  ')).toBe('小明 您好')
    expect(formatGreeting('王小明' + '\n')).toBe('小明 您好')
  })

  it.each([null, undefined, '', '   ', ' \t '])('%j 回傳空字串', (value) => {
    expect(formatGreeting(value)).toBe('')
  })
})
