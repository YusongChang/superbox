import { describe, it, expect } from 'vitest'
import {
  NAV_ITEMS,
  STUDENT_AREA_TAB_ROUTES,
  STUDENT_AREA_DEFAULT_ROUTE,
  DIALOG_LANDING_ROUTE,
  navLabel,
} from '~/constants/navigation'

describe('NAV_ITEMS', () => {
  it('key 依序為契約規定的七項', () => {
    expect(NAV_ITEMS.map((i) => i.key)).toEqual([
      'player',
      'watch-history',
      'favorites',
      'ai-history',
      'quiz-history',
      'my-notes',
      'learning-report',
    ])
  })

  it('key 不重複', () => {
    const keys = NAV_ITEMS.map((i) => i.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('除了 player 之外，to 以 / 開頭且等於 activePrefix', () => {
    const others = NAV_ITEMS.filter((i) => i.key !== 'player')
    expect(others.length).toBe(6)
    for (const item of others) {
      expect(item.to.startsWith('/')).toBe(true)
      expect(item.to).toBe(item.activePrefix)
    }
  })
})

describe('「我的課程」不在導覽中', () => {
  it('NAV_ITEMS 沒有 to 為 /myCourses 的項目，也沒有 my-courses 這個 key', () => {
    expect(NAV_ITEMS.map((i) => i.to)).not.toContain('/myCourses')
    expect(NAV_ITEMS.map((i) => i.key)).not.toContain('my-courses')
  })

  it('DIALOG_LANDING_ROUTE 仍是 /myCourses（頁面保留，只是不在導覽中）', () => {
    expect(DIALOG_LANDING_ROUTE).toBe('/myCourses')
  })
})

describe('STUDENT_AREA_TAB_ROUTES', () => {
  it('每個值都是某個導覽項目的 to', () => {
    const targets = NAV_ITEMS.map((i) => i.to)
    const values = Object.values(STUDENT_AREA_TAB_ROUTES)
    expect(values.length).toBeGreaterThan(0)
    for (const value of values) {
      expect(targets).toContain(value)
    }
  })

  it('預設目的地是導覽項目之一', () => {
    expect(NAV_ITEMS.map((i) => i.to)).toContain(STUDENT_AREA_DEFAULT_ROUTE)
  })
})

describe('navLabel', () => {
  it('回傳對應的顯示文字', () => {
    expect(navLabel('my-notes')).toBe('我的筆記')
  })

  it('找不到時回傳空字串', () => {
    expect(navLabel('nope')).toBe('')
  })
})
