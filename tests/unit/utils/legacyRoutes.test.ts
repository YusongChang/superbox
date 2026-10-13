import { describe, it, expect } from 'vitest'
import { studentAreaRedirect, dialogRedirect } from '~/utils/legacyRoutes'

describe('studentAreaRedirect', () => {
  it.each([
    ['diagnosis', '/learning-report'],
    ['watch-history', '/watch-history'],
    ['saved-courses', '/favorites'],
    ['ai-history', '/ai-history'],
    ['quiz-history', '/quiz-history'],
    ['my-notes', '/my-notes'],
  ])('tab 為 %s 時轉到 %s', (tab, expected) => {
    expect(studentAreaRedirect(tab)).toBe(expected)
  })

  it.each([
    ['undefined', undefined],
    ['空字串', ''],
    ['未知的 tab', 'unknown'],
    ['陣列', ['watch-history', 'my-notes']],
    ['constructor', 'constructor'],
    ['__proto__', '__proto__'],
    ['toString', 'toString'],
    ['數字', 123],
  ])('無法辨識的輸入（%s）回到預設的 /learning-report', (_name, tab) => {
    expect(studentAreaRedirect(tab)).toBe('/learning-report')
  })
})

describe('dialogRedirect', () => {
  it('只帶彈窗名稱時，query 只有 dialog', () => {
    expect(dialogRedirect('announcements')).toEqual({
      path: '/myCourses',
      query: { dialog: 'announcements' },
    })
  })

  it('帶純數字編號時，query 另有 dialogId', () => {
    expect(dialogRedirect('notifications', '42')).toEqual({
      path: '/myCourses',
      query: { dialog: 'notifications', dialogId: '42' },
    })
  })

  it.each([
    ['非數字字串', 'abc'],
    ['含空白', '4 2'],
    ['負數', '-1'],
    ['空字串', ''],
    ['陣列', ['1']],
    ['undefined', undefined],
  ])('編號為%s時略過 dialogId', (_name, targetId) => {
    const result = dialogRedirect('notifications', targetId)
    expect(result.query).not.toHaveProperty('dialogId')
    expect(result.query.dialog).toBe('notifications')
  })
})
