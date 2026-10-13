import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useCurrentSubjectStore, playerPathOf } from '~/stores/currentSubject'
import { useCourseStore } from '~/stores/course'
import type { ApiCourse } from '~/types'

const makeCourses = (isExpire = 0): ApiCourse[] => [
  {
    CourseSeq: '1001',
    CourseName: '高中英文',
    Subject: [
      {
        SubjectID: 'a',
        SubjectSName: '科目 A',
        SubjectString: 'SUB-A',
        SubjectStart: '2026-01-01',
        SubjectEnd: '2026-12-31',
        is_expire: isExpire,
      },
    ],
  },
]

describe('Current Subject Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('初始狀態：未選定，playerPath 為 /myCourses', () => {
    const store = useCurrentSubjectStore()
    expect(store.hasCurrent).toBe(false)
    expect(store.playerPath).toBe('/myCourses')
  })

  it('setCurrent 後 classId 為字串，課程尚未載入時 playerPath 指向看課頁', () => {
    const store = useCurrentSubjectStore()
    expect(useCourseStore().hasFetched).toBe(false)

    store.setCurrent(1001, 'SUB-A')

    expect(store.classId).toBe('1001')
    expect(typeof store.classId).toBe('string')
    expect(store.subjectId).toBe('SUB-A')
    expect(store.hasCurrent).toBe(true)
    expect(store.playerPath).toBe('/courses/1001/SUB-A')
  })

  it('課程已載入且含該科目時，currentCourse 與 currentSubject 正確', () => {
    const courseStore = useCourseStore()
    courseStore.courses = makeCourses()
    courseStore.hasFetched = true
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', 'SUB-A')

    expect(store.currentCourse?.CourseName).toBe('高中英文')
    expect(store.currentSubject?.SubjectString).toBe('SUB-A')
    expect(store.playerPath).toBe('/courses/1001/SUB-A')
  })

  it('課程已載入但不含該班級時，currentSubject 為 null 且 playerPath 為 /myCourses', () => {
    const courseStore = useCourseStore()
    courseStore.courses = makeCourses()
    courseStore.hasFetched = true
    const store = useCurrentSubjectStore()
    store.setCurrent('9999', 'SUB-A')

    expect(store.currentCourse).toBeNull()
    expect(store.currentSubject).toBeNull()
    expect(store.playerPath).toBe('/myCourses')
  })

  it('課程已載入含班級但不含該科目時，currentSubject 為 null 且 playerPath 為 /myCourses', () => {
    const courseStore = useCourseStore()
    courseStore.courses = makeCourses()
    courseStore.hasFetched = true
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', 'NO-SUCH')

    expect(store.currentCourse).not.toBeNull()
    expect(store.currentSubject).toBeNull()
    expect(store.playerPath).toBe('/myCourses')
  })

  it('科目已過期（is_expire 為 1）時 playerPath 為 /myCourses', () => {
    const courseStore = useCourseStore()
    courseStore.courses = makeCourses(1)
    courseStore.hasFetched = true
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', 'SUB-A')

    expect(store.currentSubject?.is_expire).toBe(1)
    expect(store.playerPath).toBe('/myCourses')
  })

  it('課程載入失敗（hasFetched 為真且有 error）時維持記住的路徑', () => {
    const courseStore = useCourseStore()
    courseStore.courses = []
    courseStore.hasFetched = true
    courseStore.error = '網路錯誤'
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', 'SUB-A')

    expect(store.playerPath).toBe('/courses/1001/SUB-A')
  })

  it('clear 後回到初始狀態', () => {
    const store = useCurrentSubjectStore()
    store.setCurrent('1001', 'SUB-A')
    store.clear()

    expect(store.classId).toBe('')
    expect(store.subjectId).toBe('')
    expect(store.hasCurrent).toBe(false)
    expect(store.playerPath).toBe('/myCourses')
  })

  it('playerPathOf 組出看課頁路徑', () => {
    expect(playerPathOf(5, 'X')).toBe('/courses/5/X')
  })
})
