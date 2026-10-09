import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useCourseStore, isSubjectExpired } from '~/stores/course'
import type { ApiCourse, ApiSubject } from '~/types/auth'

const mockPost = vi.fn()
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: mockPost })
}))

const RAW_MESSAGE = 'SQLSTATE[23000]: raw backend text'

describe('Course Store - fetchCourses 錯誤訊息', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    setActivePinia(createPinia())
    mockPost.mockReset()
    // 錯誤路徑會把原始內容輸出至 console，測試中靜音
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    warnSpy.mockRestore()
    errorSpy.mockRestore()
  })

  it('API 回應 error_code != 0 時，顯示固定文案而非後端 message', async () => {
    mockPost.mockResolvedValueOnce({ data: { error_code: 1, message: RAW_MESSAGE } })
    const store = useCourseStore()

    await store.fetchCourses()

    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(store.error).toBe('取得課程資料失敗')
    expect(store.error).not.toContain(RAW_MESSAGE)
    expect(store.courses).toEqual([])
    expect(store.isLoading).toBe(false)
    expect(store.hasFetched).toBe(true)
  })

  it('API 回應 error_code != 0 且無 message 時，同樣顯示固定文案', async () => {
    mockPost.mockResolvedValueOnce({ data: { error_code: 1 } })
    const store = useCourseStore()

    await store.fetchCourses()

    expect(store.error).toBe('取得課程資料失敗')
  })

  it('API 回應 error_code 為 0 但缺少課程資料時，視為失敗並顯示固定文案', async () => {
    mockPost.mockResolvedValueOnce({ data: { error_code: 0, message: RAW_MESSAGE } })
    const store = useCourseStore()

    await store.fetchCourses()

    expect(store.error).toBe('取得課程資料失敗')
    expect(store.error).not.toContain(RAW_MESSAGE)
    expect(store.courses).toEqual([])
  })

  it('API 請求拋出帶有後端 message 的錯誤時，顯示固定文案而非後端 message', async () => {
    mockPost.mockRejectedValueOnce({ response: { data: { message: RAW_MESSAGE } } })
    const store = useCourseStore()

    await store.fetchCourses()

    expect(store.error).toBe('取得課程資料時發生錯誤')
    expect(store.error).not.toContain(RAW_MESSAGE)
    expect(store.courses).toEqual([])
    expect(store.isLoading).toBe(false)
    expect(store.hasFetched).toBe(true)
  })

  it('API 請求拋出例外 message 時，顯示固定文案而非例外內容', async () => {
    mockPost.mockRejectedValueOnce(new Error(RAW_MESSAGE))
    const store = useCourseStore()

    await store.fetchCourses()

    expect(store.error).toBe('取得課程資料時發生錯誤')
    expect(store.error).not.toContain(RAW_MESSAGE)
  })

  it('請求成功時載入課程且 error 為 null', async () => {
    const course = { CourseSeq: '1001', CourseName: '國文班', Subject: [] }
    mockPost.mockResolvedValueOnce({
      data: { error_code: 0, message: 'ok', course_data: { Course: [course] } }
    })
    const store = useCourseStore()

    await store.fetchCourses()

    expect(store.error).toBeNull()
    expect(store.courses).toEqual([course])
  })

  it('失敗後重新呼叫成功時會清除先前的錯誤訊息', async () => {
    mockPost
      .mockResolvedValueOnce({ data: { error_code: 1, message: RAW_MESSAGE } })
      .mockResolvedValueOnce({
        data: { error_code: 0, course_data: { Course: [{ CourseSeq: '1', CourseName: 'A', Subject: [] }] } }
      })
    const store = useCourseStore()

    await store.fetchCourses()
    expect(store.error).toBe('取得課程資料失敗')

    await store.fetchCourses()
    expect(store.error).toBeNull()
    expect(store.courses).toHaveLength(1)
  })
})

describe('isSubjectExpired', () => {
  const makeSubject = (subjectString: string, isExpire: number): ApiSubject => ({
    SubjectID: `id-${subjectString}`,
    SubjectSName: `科目-${subjectString}`,
    SubjectString: subjectString,
    SubjectStart: '2026-01-01',
    SubjectEnd: '2026-12-31',
    is_expire: isExpire,
  })
  const makeCourse = (seq: string, subjects: ApiSubject[]): ApiCourse => ({
    CourseSeq: seq,
    CourseName: `班級-${seq}`,
    Subject: subjects,
  })

  it('科目 is_expire 為 1 時回傳 true', () => {
    const courses = [makeCourse('1001', [makeSubject('S1', 1)])]
    expect(isSubjectExpired(courses, '1001', 'S1')).toBe(true)
  })

  it('科目 is_expire 為 0 時回傳 false', () => {
    const courses = [makeCourse('1001', [makeSubject('S1', 0)])]
    expect(isSubjectExpired(courses, '1001', 'S1')).toBe(false)
  })

  it('courseSeq 以 number 傳入時仍以字串比對命中', () => {
    const courses = [makeCourse('1001', [makeSubject('S1', 1)])]
    expect(isSubjectExpired(courses, 1001, 'S1')).toBe(true)
  })

  it('班級存在但科目不存在時回傳 false', () => {
    const courses = [makeCourse('1001', [makeSubject('S1', 1)])]
    expect(isSubjectExpired(courses, '1001', 'NOT_EXIST')).toBe(false)
  })

  it('班級不存在時回傳 false', () => {
    const courses = [makeCourse('1001', [makeSubject('S1', 1)])]
    expect(isSubjectExpired(courses, '9999', 'S1')).toBe(false)
  })

  it('courses 為空陣列時回傳 false', () => {
    expect(isSubjectExpired([], '1001', 'S1')).toBe(false)
  })

  it('同班級多科目時只命中目標科目', () => {
    const courses = [
      makeCourse('1001', [makeSubject('S1', 0), makeSubject('S2', 1), makeSubject('S3', 0)]),
    ]
    expect(isSubjectExpired(courses, '1001', 'S2')).toBe(true)
    expect(isSubjectExpired(courses, '1001', 'S1')).toBe(false)
    expect(isSubjectExpired(courses, '1001', 'S3')).toBe(false)
  })

  it('其他班級有同名過期科目時，不影響目標班級的判斷', () => {
    const courses = [
      makeCourse('1001', [makeSubject('S1', 0)]),
      makeCourse('1002', [makeSubject('S1', 1)]),
    ]
    expect(isSubjectExpired(courses, '1001', 'S1')).toBe(false)
    expect(isSubjectExpired(courses, 1002, 'S1')).toBe(true)
  })
})
