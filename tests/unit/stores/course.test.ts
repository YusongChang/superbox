import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useCourseStore } from '~/stores/course'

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
