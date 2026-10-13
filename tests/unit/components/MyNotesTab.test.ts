import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h } from 'vue'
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

// getNames 可由各測試覆寫 (預設為「未過期」)；beforeEach 會還原預設值
const DEFAULT_NAMES = { courseName: '高中英文 第一冊', lesson: '第1堂', is_expire: 0 }
const { mockGetNames } = vi.hoisted(() => ({ mockGetNames: vi.fn() }))
vi.mock('~/composables/useCourseCache', () => ({
  useCourseCache: () => ({
    getNames: mockGetNames,
    isSyncing: { value: false },
    getSubjectStringsByKeyword: () => []
  })
}))

vi.mock('~/composables/useProgressCache', () => ({
  useProgressCache: () => ({ getCourseName: () => '' })
}))

beforeEach(() => {
  mockGetNames.mockReset()
  mockGetNames.mockReturnValue(DEFAULT_NAMES)
})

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

// ---------------------------------------------------------------------------
// 過期科目：詳情頁的時間點不可點擊 (不渲染 jump-btn，改顯示純文字)
// ---------------------------------------------------------------------------

const groupItem = {
  subject_string: 'SUB-001',
  course_seq: 1001,
  video_name: 'VID_NOTE_01',
  note_count: 1,
  latest_note_at: '2026-01-01T00:00:00Z'
}

// 75 秒 -> 00:01:15
const noteItem = { id: 11, content: '重點筆記', seconds: 75 }

// 讓 Card 的 #content 能實際渲染，Button 保留 class 以便用選擇器查找
const CardStub = defineComponent({
  name: 'Card',
  setup(_, { slots }) {
    return () => h('div', { class: 'card-stub' }, slots.content?.())
  }
})
const ButtonStub = defineComponent({
  name: 'Button',
  props: { label: String, icon: String },
  setup(props) {
    return () => h('button', props.label)
  }
})

// 元件對外暴露給測試使用的最小 vm 介面
interface NotesTabVm {
  noteGroups: Array<Record<string, unknown>>
  openDetail: (group: Record<string, unknown>) => void
}
const notesVmOf = (wrapper: { vm: unknown }) => wrapper.vm as unknown as NotesTabVm

describe('MyNotesTab - 過期科目的筆記時間點', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    setActivePinia(createPinia())
    mockPost.mockReset()
    mockToastAdd.mockReset()
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    mockPost.mockImplementation((url: string) => {
      if (url === '/note/group-list') {
        return Promise.resolve({
          data: { error_code: 0, data: { list: [groupItem], total_groups: 1 } }
        })
      }
      if (url === '/note/list') {
        return Promise.resolve({
          data: {
            error_code: 0,
            data: { list: [noteItem], pagination: { total: 1, current_page: 1, per_page: 20 } }
          }
        })
      }
      return Promise.resolve({ data: { error_code: 0 } })
    })
  })

  afterEach(() => {
    warnSpy.mockRestore()
    errorSpy.mockRestore()
  })

  /** 掛載、載入分組列表，回傳 wrapper；尚未進入詳情 */
  const mountList = async () => {
    const wrapper = shallowMount(MyNotesTab, {
      global: { stubs: { Card: CardStub, Button: ButtonStub } }
    })
    await flushPromises()
    return wrapper
  }

  /** 進入列表中第一個分組的詳情頁 (走真實的分組列表資料，而不是手工組出的 group) */
  const openFirstGroup = async (wrapper: Awaited<ReturnType<typeof mountList>>) => {
    const vm = notesVmOf(wrapper)
    expect(vm.noteGroups).toHaveLength(1)
    vm.openDetail(vm.noteGroups[0])
    await flushPromises()
    // 確認筆記明細確實渲染出來，避免因為整個明細區不存在而假通過
    expect(wrapper.find('.note-item').exists()).toBe(true)
  }

  it('未過期 (is_expire: 0)：時間點按鈕 jump-btn 存在，不顯示純文字時間點', async () => {
    const wrapper = await mountList()
    expect(wrapper.find('.card-stub').exists()).toBe(true) // 分組卡片已渲染
    expect(wrapper.find('.is-expired').exists()).toBe(false)

    await openFirstGroup(wrapper)

    expect(wrapper.find('.jump-btn').exists()).toBe(true)
    expect(wrapper.find('.note-timestamp-text').exists()).toBe(false)
  })

  it('已過期 (is_expire: 1)：卡片帶有 is-expired；詳情中沒有 jump-btn，改顯示格式化時間的純文字', async () => {
    mockGetNames.mockReturnValue({ ...DEFAULT_NAMES, is_expire: 1 })
    const wrapper = await mountList()
    expect(wrapper.find('.is-expired').exists()).toBe(true)

    await openFirstGroup(wrapper)

    expect(wrapper.find('.jump-btn').exists()).toBe(false)
    const text = wrapper.find('.note-timestamp-text')
    expect(text.exists()).toBe(true)
    expect(text.text()).toContain('00:01:15')
    // 其他操作 (編輯 / 刪除) 不受影響
    expect(wrapper.find('.note-actions').exists()).toBe(true)
  })

  it('getNames 回傳 null：視同過期，詳情中沒有 jump-btn，改顯示純文字', async () => {
    // 分組列表會先用 getNames 過濾掉查不到的項目；要讓這筆留下來又被判為過期，
    // 只有在「過濾時查得到、組出 is_expire 時查不到」的情況。第一次呼叫回傳名稱，之後都回傳 null。
    // 注意：null -> is_expire = 1 的推導只存在於 fetchGroups 的 map 階段，無法在載入之後再觸發，
    // 因此這裡依賴 fetchGroups「先在 filter 呼叫一次 getNames、再在 map 呼叫一次」的呼叫順序。
    // 若實作改變呼叫次數 / 順序，下方的分組數量與 is-expired 斷言會明確失敗 (不會靜默通過)。
    mockGetNames.mockReturnValueOnce(DEFAULT_NAMES).mockReturnValue(null)
    const wrapper = await mountList()
    expect(wrapper.find('.is-expired').exists()).toBe(true)

    await openFirstGroup(wrapper)

    expect(wrapper.find('.jump-btn').exists()).toBe(false)
    const text = wrapper.find('.note-timestamp-text')
    expect(text.exists()).toBe(true)
    expect(text.text()).toContain('00:01:15')
  })

  it('同一個分組有多則筆記時，過期分組的每則筆記都沒有 jump-btn、都有純文字時間點', async () => {
    mockGetNames.mockReturnValue({ ...DEFAULT_NAMES, is_expire: 1 })
    mockPost.mockImplementation((url: string) => {
      if (url === '/note/group-list') {
        return Promise.resolve({
          data: { error_code: 0, data: { list: [{ ...groupItem, note_count: 2 }], total_groups: 1 } }
        })
      }
      return Promise.resolve({
        data: {
          error_code: 0,
          data: {
            list: [noteItem, { id: 12, content: '第二則', seconds: 3661 }],
            pagination: { total: 2, current_page: 1, per_page: 20 }
          }
        }
      })
    })
    const wrapper = await mountList()

    const vm = notesVmOf(wrapper)
    vm.openDetail(vm.noteGroups[0]!)
    await flushPromises()

    expect(wrapper.findAll('.note-item')).toHaveLength(2)
    expect(wrapper.find('.jump-btn').exists()).toBe(false)
    const texts = wrapper.findAll('.note-timestamp-text').map((t) => t.text())
    expect(texts).toHaveLength(2)
    expect(texts[0]).toContain('00:01:15')
    expect(texts[1]).toContain('01:01:01')
  })
})
