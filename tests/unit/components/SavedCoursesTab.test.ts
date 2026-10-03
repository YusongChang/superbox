import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { shallowMount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import SavedCoursesTab from '~/components/student-area/SavedCoursesTab.vue'

const RAW_MESSAGE = 'SQLSTATE[23000]: raw backend text'
const FAILURE_DETAIL = '取消收藏失敗，請稍後再試'

// Mock useBackendApi：初始載入 (/favorite-list/list) 回傳空清單，/favorite-list/remove 由各測試決定
const mockPost = vi.fn()
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: mockPost })
}))

// Mock PrimeVue useToast / useConfirm
const mockToastAdd = vi.fn()
vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ add: mockToastAdd }) }
})

const mockConfirmRequire = vi.fn()
vi.mock('primevue/useconfirm', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useConfirm: () => ({ require: mockConfirmRequire }) }
})

vi.mock('~/composables/useCourseCache', () => ({
  useCourseCache: () => ({
    getNames: () => ({ courseName: '高中英文 第一冊', lesson: '第1堂', is_expire: 0 }),
    isSyncing: { value: false },
    getSubjectStringsByKeyword: () => []
  })
}))

vi.mock('~/composables/useFavoriteCache', () => ({
  useFavoriteCache: () => ({ forceRefresh: vi.fn().mockResolvedValue(undefined) })
}))

vi.mock('~/composables/useProgressCache', () => ({
  useProgressCache: () => ({
    getCourseName: () => '',
    getVideoProgress: () => null
  })
}))

const favoriteItem = {
  id: 1,
  subject_string: 'SUB-001',
  course_seq: 1001,
  video_name: 'VID_FAV_01',
  course_name: '高中英文 第一冊',
  created_at: '2026-01-01T00:00:00Z'
}

describe('SavedCoursesTab - 取消收藏失敗訊息', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    setActivePinia(createPinia())
    mockPost.mockReset()
    mockToastAdd.mockReset()
    mockConfirmRequire.mockReset()
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    errorSpy.mockRestore()
  })

  /** 掛載元件並走完「點擊取消收藏 -> 確認對話框按下確定」的流程 */
  const unfavoriteWith = async (removeResult: () => Promise<unknown>) => {
    mockPost.mockImplementation((url: string) =>
      url === '/favorite-list/remove'
        ? removeResult()
        : Promise.resolve({ data: { error_code: 0, data: [] } }))

    const wrapper = shallowMount(SavedCoursesTab)
    await flushPromises()

    const vm = wrapper.vm as any
    vm.confirmRemoveFavorite(favoriteItem)
    expect(mockConfirmRequire).toHaveBeenCalledTimes(1)
    await mockConfirmRequire.mock.calls[0]![0].accept()
    await flushPromises()
    return wrapper
  }

  it('API 回應 error_code != 0 並附帶 message 時，toast 只顯示固定文案', async () => {
    await unfavoriteWith(() => Promise.resolve({ data: { error_code: 1, message: RAW_MESSAGE } }))

    expect(mockPost).toHaveBeenCalledWith('/favorite-list/remove', expect.objectContaining({
      video_name: 'VID_FAV_01'
    }))
    expect(mockToastAdd).toHaveBeenCalledTimes(1)
    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
      severity: 'error',
      detail: FAILURE_DETAIL
    }))
    expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain(RAW_MESSAGE)
  })

  it('請求被拒絕且錯誤帶有後端 message 時，toast 只顯示固定文案', async () => {
    await unfavoriteWith(() => Promise.reject({
      response: { status: 422, data: { message: RAW_MESSAGE } },
      message: RAW_MESSAGE
    }))

    expect(mockToastAdd).toHaveBeenCalledTimes(1)
    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
      severity: 'error',
      detail: FAILURE_DETAIL
    }))
    expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain(RAW_MESSAGE)
  })

  it('請求拋出一般例外 (err.message 為原始文字) 時，toast 只顯示固定文案', async () => {
    await unfavoriteWith(() => Promise.reject(new Error(RAW_MESSAGE)))

    expect(mockToastAdd).toHaveBeenCalledTimes(1)
    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
      severity: 'error',
      detail: FAILURE_DETAIL
    }))
    expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain(RAW_MESSAGE)
  })
})
