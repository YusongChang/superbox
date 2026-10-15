import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useCourseStore } from '~/stores/course'
import { useCurrentSubjectStore } from '~/stores/currentSubject'
import { LANDING_FALLBACK, resolveLandingPath } from '~/utils/landingPath'
import type { ApiCourse } from '~/types'

const makeSubject = (id: string, isExpire = 0) => ({
  SubjectID: id.toLowerCase(),
  SubjectSName: `科目 ${id}`,
  SubjectString: id,
  SubjectStart: '2026-01-01',
  SubjectEnd: '2026-12-31',
  is_expire: isExpire,
})

const makeCourse = (seq: string, subjects: ReturnType<typeof makeSubject>[]): ApiCourse => ({
  CourseSeq: seq,
  CourseName: `班級 ${seq}`,
  Subject: subjects,
})

const makeCourses = (): ApiCourse[] => [
  makeCourse('1001', [makeSubject('A1', 1), makeSubject('A2'), makeSubject('A3')]),
  makeCourse('1002', [makeSubject('B1'), makeSubject('B2')]),
]

describe('resolveLandingPath（登入後的目的地）', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  const loaded = (courses: ApiCourse[]) => {
    const courseStore = useCourseStore()
    courseStore.courses = courses
    courseStore.hasFetched = true
    return courseStore
  }

  it('LANDING_FALLBACK 為 /myCourses', () => {
    expect(LANDING_FALLBACK).toBe('/myCourses')
  })

  describe('載入課程', () => {
    it('尚未載入時呼叫一次 fetchCourses，並使用載入後的資料', async () => {
      const courseStore = useCourseStore()
      const spy = vi.spyOn(courseStore, 'fetchCourses').mockImplementation(async () => {
        courseStore.courses = makeCourses()
        courseStore.hasFetched = true
      })

      const path = await resolveLandingPath()

      expect(spy).toHaveBeenCalledTimes(1)
      expect(path).toBe('/courses/1001/A2')
    })

    it('已載入時不呼叫 fetchCourses', async () => {
      const courseStore = loaded(makeCourses())
      const spy = vi.spyOn(courseStore, 'fetchCourses')

      const path = await resolveLandingPath()

      expect(spy).not.toHaveBeenCalled()
      expect(path).toBe('/courses/1001/A2')
    })
  })

  describe('記得的科目', () => {
    it('記得的科目有效時進該科目的看課頁（即使不是第一個）', async () => {
      loaded(makeCourses())
      useCurrentSubjectStore().setCurrent('1002', 'B2')

      expect(await resolveLandingPath()).toBe('/courses/1002/B2')
    })

    it('記得的科目已過期時改進第一個未過期科目', async () => {
      loaded(makeCourses())
      useCurrentSubjectStore().setCurrent('1001', 'A1')

      expect(await resolveLandingPath()).toBe('/courses/1001/A2')
    })

    it('記得的班級不在清單內時改進第一個未過期科目', async () => {
      loaded(makeCourses())
      useCurrentSubjectStore().setCurrent('9999', 'A2')

      expect(await resolveLandingPath()).toBe('/courses/1001/A2')
    })

    it('記得的科目不在該班級內時改進第一個未過期科目', async () => {
      loaded(makeCourses())
      useCurrentSubjectStore().setCurrent('1002', 'NO-SUCH')

      expect(await resolveLandingPath()).toBe('/courses/1001/A2')
    })
  })

  describe('沒有記得的科目', () => {
    it('取第一個班級的第一個未過期科目', async () => {
      loaded(makeCourses())

      expect(await resolveLandingPath()).toBe('/courses/1001/A2')
    })

    it('第一個班級的科目全部過期時取下一個班級的第一個未過期科目', async () => {
      loaded([
        makeCourse('1001', [makeSubject('A1', 1), makeSubject('A2', 1)]),
        makeCourse('1002', [makeSubject('B1', 1), makeSubject('B2')]),
        makeCourse('1003', [makeSubject('C1')]),
      ])

      expect(await resolveLandingPath()).toBe('/courses/1002/B2')
    })

    it('第一個班級沒有任何科目時取下一個班級的', async () => {
      loaded([makeCourse('1001', []), makeCourse('1002', [makeSubject('B1')])])

      expect(await resolveLandingPath()).toBe('/courses/1002/B1')
    })
  })

  describe('退回 /myCourses', () => {
    it('所有科目都已過期', async () => {
      loaded([
        makeCourse('1001', [makeSubject('A1', 1)]),
        makeCourse('1002', [makeSubject('B1', 1), makeSubject('B2', 1)]),
      ])

      expect(await resolveLandingPath()).toBe('/myCourses')
    })

    it('課程清單為空', async () => {
      loaded([])

      expect(await resolveLandingPath()).toBe('/myCourses')
    })

    it('error 有值時，即使有課程也退回', async () => {
      const courseStore = loaded(makeCourses())
      courseStore.error = '取得課程資料失敗'

      expect(await resolveLandingPath()).toBe('/myCourses')
    })

    it('error 有值時，即使記得的科目有效也退回', async () => {
      const courseStore = loaded(makeCourses())
      courseStore.error = '取得課程資料失敗'
      useCurrentSubjectStore().setCurrent('1002', 'B1')

      expect(await resolveLandingPath()).toBe('/myCourses')
    })

    it('fetchCourses 拋錯時退回，且不拋出', async () => {
      const courseStore = useCourseStore()
      vi.spyOn(courseStore, 'fetchCourses').mockRejectedValue(new Error('boom'))

      await expect(resolveLandingPath()).resolves.toBe('/myCourses')
    })

    it('fetchCourses 後仍無資料（error 被設定）時退回', async () => {
      const courseStore = useCourseStore()
      vi.spyOn(courseStore, 'fetchCourses').mockImplementation(async () => {
        courseStore.error = '取得課程資料時發生錯誤'
        courseStore.hasFetched = true
      })

      expect(await resolveLandingPath()).toBe('/myCourses')
    })
  })

  describe('不寫入 currentSubjectStore', () => {
    it('沒有記得的科目時，呼叫後 classId 與 subjectId 仍為空', async () => {
      loaded(makeCourses())
      const store = useCurrentSubjectStore()

      await resolveLandingPath()

      expect(store.classId).toBe('')
      expect(store.subjectId).toBe('')
      expect(store.hasCurrent).toBe(false)
    })

    it('記得的科目已過期時，呼叫後 classId 與 subjectId 不變', async () => {
      loaded(makeCourses())
      const store = useCurrentSubjectStore()
      store.setCurrent('1001', 'A1')

      await resolveLandingPath()

      expect(store.classId).toBe('1001')
      expect(store.subjectId).toBe('A1')
    })

    it('記得的科目有效時，呼叫後 classId 與 subjectId 不變', async () => {
      loaded(makeCourses())
      const store = useCurrentSubjectStore()
      store.setCurrent('1002', 'B2')

      await resolveLandingPath()

      expect(store.classId).toBe('1002')
      expect(store.subjectId).toBe('B2')
    })
  })
})
