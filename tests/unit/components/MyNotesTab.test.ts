import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { shallowMount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import MyNotesTab from '~/components/student-area/MyNotesTab.vue'

const RAW_MESSAGE = 'SQLSTATE[23000]: raw backend text'
const FAILURE_DETAIL = '下載筆記時發生錯誤'

// Mock useBackendApi：分組 / 詳情列表回傳空清單，/note/download 由各測試決定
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

vi.mock('primevue/useconfirm', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useConfirm: () => ({ require: vi.fn() }) }
})

vi.mock('~/composables/useCourseCache', () => ({
  useCourseCache: () => ({
    getNames: () => ({ courseName: '高中英文 第一冊', lesson: '第1堂', is_expire: 0 }),
    isSyncing: { value: false },
    getSubjectStringsByKeyword: () => []
  })
}))

vi.mock('~/composables/useProgressCache', () => ({
  useProgressCache: () => ({ getCourseName: () => '' })
}))

const noteGroup = {
  subject_string: 'SUB-001',
  course_seq: 1001,
  video_name: 'VID_NOTE_01',
  noteCount: 1,
  lastNoteAt: '2026-01-01T00:00:00Z',
  title: '第1堂',
  category: '高中英文 第一冊',
  notes: [],
  is_expire: 0
}

describe('MyNotesTab - 下載筆記失敗訊息', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    setActivePinia(createPinia())
    mockPost.mockReset()
    mockToastAdd.mockReset()
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    warnSpy.mockRestore()
    errorSpy.mockRestore()
  })

  /** 掛載元件、進入某分組詳情後觸發下載 */
  const downloadWith = async (downloadResult: () => Promise<unknown>) => {
    mockPost.mockImplementation((url: string) =>
      url === '/note/download'
        ? downloadResult()
        : Promise.resolve({ data: { error_code: 0, data: { list: [], total_groups: 0 } } }))

    const wrapper = shallowMount(MyNotesTab)
    await flushPromises()

    const vm = wrapper.vm as any
    vm.openDetail({ ...noteGroup })
    await flushPromises()
    await vm.downloadNotes()
    await flushPromises()
    return wrapper
  }

  it('後端以 application/json 回傳錯誤內容時，toast 只顯示固定文案', async () => {
    const jsonBlob = new Blob([JSON.stringify({ message: RAW_MESSAGE })], { type: 'application/json' })

    await downloadWith(() => Promise.resolve({ data: jsonBlob }))

    expect(mockPost).toHaveBeenCalledWith('/note/download', expect.objectContaining({
      video_name: 'VID_NOTE_01'
    }), expect.anything())
    expect(mockToastAdd).toHaveBeenCalledTimes(1)
    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
      severity: 'error',
      detail: FAILURE_DETAIL
    }))
    expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain(RAW_MESSAGE)
  })

  it('application/json 回應 (含 charset) 且 message 為空時，同樣顯示固定文案', async () => {
    const jsonBlob = new Blob([JSON.stringify({ error_code: 1 })], { type: 'application/json; charset=utf-8' })

    await downloadWith(() => Promise.resolve({ data: jsonBlob }))

    expect(mockToastAdd).toHaveBeenCalledTimes(1)
    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
      severity: 'error',
      detail: FAILURE_DETAIL
    }))
  })

  it('請求被拒絕且錯誤帶有後端 message 時，toast 只顯示固定文案', async () => {
    await downloadWith(() => Promise.reject({
      response: { status: 500, data: { message: RAW_MESSAGE } },
      message: RAW_MESSAGE
    }))

    expect(mockToastAdd).toHaveBeenCalledTimes(1)
    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
      severity: 'error',
      detail: FAILURE_DETAIL
    }))
    expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain(RAW_MESSAGE)
  })
})
