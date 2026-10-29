import { describe, it, expect } from 'vitest'
import {
  NAV_ITEMS,
  STUDENT_AREA_TAB_ROUTES,
  STUDENT_AREA_DEFAULT_ROUTE,
  DIALOG_LANDING_ROUTE,
  navLabel,
} from '~/constants/navigation'

describe('NAV_ITEMS', () => {
  it('key 依序為契約規定的十項', () => {
    expect(NAV_ITEMS.map((i) => i.key)).toEqual([
      'player',
      'watch-history',
      'favorites',
      'ai-history',
      'ai-essay',
      'learning-report',
      'quiz-history',
      'my-notes',
      'feedback-history',
      'opinions',
    ])
  })

  it('ai-essay 項目的欄位符合契約，且排在 ai-history 之後', () => {
    const index = NAV_ITEMS.findIndex((i) => i.key === 'ai-essay')
    expect(index).toBe(NAV_ITEMS.findIndex((i) => i.key === 'ai-history') + 1)
    expect(NAV_ITEMS[index]).toEqual({
      key: 'ai-essay',
      label: 'AI申論批改',
      icon: 'pi pi-pencil',
      to: '/ai-essay',
      activePrefix: '/ai-essay',
    })
  })

  it('key 不重複', () => {
    const keys = NAV_ITEMS.map((i) => i.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('除了 player 之外，to 以 / 開頭且等於 activePrefix', () => {
    const others = NAV_ITEMS.filter((i) => i.key !== 'player')
    expect(others.length).toBe(9)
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

describe('測驗紀錄、我的筆記、問題回饋、意見反映在導覽中', () => {
  it('四個項目依序排在 learning-report 之後', () => {
    const keys = NAV_ITEMS.map((i) => i.key)
    const start = keys.indexOf('learning-report') + 1
    expect(keys.slice(start, start + 4)).toEqual([
      'quiz-history',
      'my-notes',
      'feedback-history',
      'opinions',
    ])
  })

  it.each([
    { key: 'quiz-history', label: '測驗紀錄', icon: 'pi pi-check-square', to: '/quiz-history' },
    { key: 'my-notes', label: '我的筆記', icon: 'pi pi-pencil', to: '/my-notes' },
    { key: 'feedback-history', label: '問題回饋', icon: 'pi pi-exclamation-circle', to: '/feedback-history' },
    { key: 'opinions', label: '意見反映', icon: 'pi pi-envelope', to: '/opinions' },
  ])('$key 項目的欄位符合契約', (expected) => {
    expect(NAV_ITEMS.find((i) => i.key === expected.key)).toEqual({
      ...expected,
      activePrefix: expected.to,
    })
  })
})

describe('STUDENT_AREA_TAB_ROUTES', () => {
  it('每個值都是導覽項目的 to', () => {
    const targets = NAV_ITEMS.map((i) => i.to)
    const values = Object.values(STUDENT_AREA_TAB_ROUTES)
    expect(values.length).toBeGreaterThan(0)
    for (const value of values) {
      expect(targets).toContain(value)
    }
  })

  it('舊 tab quiz-history、my-notes 轉到對應的導覽項目', () => {
    expect(STUDENT_AREA_TAB_ROUTES['quiz-history']).toBe('/quiz-history')
    expect(STUDENT_AREA_TAB_ROUTES['my-notes']).toBe('/my-notes')
  })

  it('預設目的地是導覽項目之一', () => {
    expect(NAV_ITEMS.map((i) => i.to)).toContain(STUDENT_AREA_DEFAULT_ROUTE)
  })
})

describe('navLabel', () => {
  it('回傳對應的顯示文字', () => {
    expect(navLabel('ai-history')).toBe('問答紀錄')
  })

  it('ai-essay 的顯示文字為「AI申論批改」', () => {
    expect(navLabel('ai-essay')).toBe('AI申論批改')
  })

  it('feedback-history、opinions 的顯示文字為「問題回饋」「意見反映」', () => {
    expect(navLabel('feedback-history')).toBe('問題回饋')
    expect(navLabel('opinions')).toBe('意見反映')
  })

  it('找不到時回傳空字串', () => {
    expect(navLabel('nope')).toBe('')
  })
})
