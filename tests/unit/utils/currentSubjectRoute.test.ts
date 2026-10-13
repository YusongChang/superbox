import { describe, it, expect } from 'vitest'
import { subjectFromRoute } from '~/utils/currentSubjectRoute'

describe('subjectFromRoute', () => {
  it('看課頁路由回傳班級與科目', () => {
    expect(
      subjectFromRoute({
        path: '/courses/1001/SUB-A',
        params: { classId: '1001', id: 'SUB-A' },
      }),
    ).toEqual({ classId: '1001', subjectId: 'SUB-A' })
  })

  it('非看課頁路徑回傳 null', () => {
    expect(subjectFromRoute({ path: '/myCourses', params: {} })).toBeNull()
  })

  it('非看課頁路徑即使帶有同名參數也回傳 null', () => {
    expect(
      subjectFromRoute({ path: '/myCourses', params: { classId: '1001', id: 'SUB-A' } }),
    ).toBeNull()
  })

  it.each([
    ['undefined', undefined],
    ['空字串', ''],
    ['陣列', ['a', 'b']],
  ])('params.id 為%s時回傳 null', (_name, id) => {
    expect(
      subjectFromRoute({ path: '/courses/1001/x', params: { classId: '1001', id } }),
    ).toBeNull()
  })

  it('params.classId 為空字串時回傳 null', () => {
    expect(
      subjectFromRoute({ path: '/courses//SUB-A', params: { classId: '', id: 'SUB-A' } }),
    ).toBeNull()
  })
})
