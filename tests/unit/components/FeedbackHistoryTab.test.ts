import { describe, it, expect, vi, beforeEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { shallowMount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import FeedbackHistoryTab from '~/components/student-area/FeedbackHistoryTab.vue'
import FeedbackCaptionDialog from '~/components/student-area/FeedbackCaptionDialog.vue'
import FeedbackQuizDialog from '~/components/student-area/FeedbackQuizDialog.vue'
import { useAuthStore } from '~/stores/auth'

const mockGet = vi.fn()
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ get: mockGet })
}))

const mockToastAdd = vi.fn()
vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return { ...actual, useToast: () => ({ add: mockToastAdd }) }
})

// shallowMount 預設不渲染 slot：這些 stub 把需要檢查的 slot 內容渲染出來
const DialogStub = defineComponent({
  name: 'Dialog',
  setup(_, { slots }) {
    return () => h('div', { class: 'dialog-stub' }, [slots.header?.(), slots.default?.()])
  }
})
const TagStub = defineComponent({
  name: 'Tag',
  props: { value: String, severity: String },
  setup(props) {
    return () => h('span', { class: 'tag-stub', 'data-severity': props.severity }, props.value)
  }
})
const MessageStub = defineComponent({
  name: 'Message',
  setup(_, { slots }) {
    return () => h('div', { class: 'message-stub' }, slots.default?.())
  }
})
const TextareaStub = defineComponent({
  name: 'Textarea',
  props: { modelValue: String },
  setup(props) {
    return () => h('div', { class: 'textarea-stub' }, props.modelValue)
  }
})
const RadioStub = defineComponent({
  name: 'RadioButton',
  props: { modelValue: String, value: String },
  setup(props) {
    return () => h('i', { class: 'radio-stub', 'data-checked': String(props.modelValue === props.value) })
  }
})

const makeItem = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  type: 'caption',
  type_label: '字幕回報',
  status: 0,
  status_label: '處理中',
  student_id: 'Y123456789',
  course_seq: 1,
  video_code: 'VID_001',
  course_name: '國文 第一堂',
  created_at: '2026-10-01 09:05:00',
  updated_at: '2026-10-01 09:05:00',
  ...overrides
})

const listResponse = (items: unknown[], total = items.length) => ({
  data: { success: true, data: { items, total, page: 1, per_page: 10, last_page: 1 } }
})

describe('FeedbackHistoryTab - 4.3 回報列表', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    useAuthStore().setUser({ studentpid: 'Y123456789', name: '王小明', depcode: 'D', branch: 'B' })
    mockGet.mockReset()
    mockToastAdd.mockReset()
  })

  const mountTab = async () => {
    const wrapper = shallowMount(FeedbackHistoryTab)
    await flushPromises()
    return { wrapper, vm: wrapper.vm as any }
  }

  it('掛載時以 student_id 與分頁參數呼叫 GET /reports/list，且不傳 type', async () => {
    mockGet.mockResolvedValueOnce(listResponse([makeItem()]))
    await mountTab()

    expect(mockGet).toHaveBeenCalledTimes(1)
    expect(mockGet).toHaveBeenCalledWith('/reports/list', {
      params: { student_id: 'Y123456789', page: 1, per_page: 10 }
    })
  })

  it('過濾掉 type=feedback，只保留 caption 與 exam；總筆數取後端 total', async () => {
    mockGet.mockResolvedValueOnce(listResponse([
      makeItem({ id: 1, type: 'caption' }),
      makeItem({ id: 2, type: 'feedback', type_label: '意見反應' }),
      makeItem({ id: 3, type: 'exam', type_label: '題庫回報' })
    ], 3))
    const { vm } = await mountTab()

    expect(vm.records.map((r: { id: number }) => r.id)).toEqual([1, 3])
    expect(vm.totalRecords).toBe(3)
    expect(vm.isLoading).toBe(false)
  })

  it('換頁時依 first 與 rows 重新換算 page 並再次請求', async () => {
    mockGet.mockResolvedValue(listResponse([makeItem()], 35))
    const { vm } = await mountTab()

    vm.onPageChange({ page: 2, first: 20, rows: 10 })
    await flushPromises()

    expect(mockGet).toHaveBeenLastCalledWith('/reports/list', {
      params: { student_id: 'Y123456789', page: 3, per_page: 10 }
    })
  })

  it('請求失敗時只顯示固定錯誤文案，不顯示後端原始訊息', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { })
    mockGet.mockRejectedValueOnce({ response: { data: { message: 'SQLSTATE raw text' } } })
    const { vm } = await mountTab()

    expect(mockToastAdd).toHaveBeenCalledTimes(1)
    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
      severity: 'error',
      detail: '無法取得回報紀錄，請稍後再試。'
    }))
    expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain('SQLSTATE')
    expect(vm.records).toEqual([])
    expect(vm.isLoading).toBe(false)
    warnSpy.mockRestore()
  })

  it('success: false 時視為失敗並顯示固定錯誤文案', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { })
    mockGet.mockResolvedValueOnce({ data: { success: false, message: 'raw' } })
    await mountTab()

    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({ detail: '無法取得回報紀錄，請稍後再試。' }))
    warnSpy.mockRestore()
  })

  it('狀態顏色依 status_label：修正結案綠、未修正結案橘黃、其他灰', async () => {
    mockGet.mockResolvedValueOnce(listResponse([]))
    const { vm } = await mountTab()

    expect(vm.statusTag('修正結案')).toEqual({ severity: 'success' })
    expect(vm.statusTag('未修正結案')).toEqual({ severity: 'warn', class: 'status-tag--warn' })
    expect(vm.statusTag('處理中')).toEqual({ severity: 'secondary' })
    expect(vm.statusTag('未知狀態')).toEqual({ severity: 'secondary' })
  })

  it('課程名稱為空時退回顯示 video_code，兩者皆無則為空字串', async () => {
    mockGet.mockResolvedValueOnce(listResponse([]))
    const { vm } = await mountTab()

    expect(vm.courseTitle(makeItem())).toBe('國文 第一堂')
    expect(vm.courseTitle(makeItem({ course_name: null }))).toBe('VID_001')
    expect(vm.courseTitle(makeItem({ course_name: '' }))).toBe('VID_001')
    expect(vm.courseTitle(makeItem({ course_name: null, video_code: null }))).toBe('')
  })

  it('回報時間格式化為 YYYY-MM-DD HH:mm', async () => {
    mockGet.mockResolvedValueOnce(listResponse([]))
    const { vm } = await mountTab()

    expect(vm.formatDisplayDate('2026-10-01 09:05:33')).toBe('2026-10-01 09:05')
    expect(vm.formatDisplayDate('')).toBe('')
  })

  it('點詳情時依類型開啟對應的 Dialog', async () => {
    mockGet.mockResolvedValueOnce(listResponse([]))
    const { vm } = await mountTab()

    vm.openDialog(makeItem({ id: 5, type: 'caption' }))
    await nextTick()
    expect(vm.captionDialogVisible).toBe(true)
    expect(vm.quizDialogVisible).toBe(false)
    expect(vm.selectedRecord.id).toBe(5)

    vm.openDialog(makeItem({ id: 6, type: 'exam' }))
    await nextTick()
    expect(vm.captionDialogVisible).toBe(false)
    expect(vm.quizDialogVisible).toBe(true)
    expect(vm.selectedRecord.id).toBe(6)
  })
})

describe('FeedbackCaptionDialog - 4.4 字幕回報詳情', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    useAuthStore().setUser({ studentpid: 'Y123456789', name: '王小明', depcode: 'D', branch: 'B' })
    mockGet.mockReset()
    mockToastAdd.mockReset()
  })

  const captionDetail = (overrides: Record<string, unknown> = {}) => ({
    ...makeItem({ id: 20, type: 'caption' }),
    caption_start_ms: 12500,
    caption_end_ms: 15800,
    caption_start_hms: '00:00:12.500',
    caption_end_hms: '00:00:15.800',
    caption_issue_type: '字幕內容有誤',
    caption_text: '學生建議修改後的字幕文字',
    caption_note: '補充說明',
    caption_original_text: '原始字幕內容',
    caption_fetch_failed: false,
    ...overrides
  })

  const openDialog = async (detail: Record<string, unknown>) => {
    mockGet.mockResolvedValueOnce({ data: { success: true, data: detail } })
    const wrapper = shallowMount(FeedbackCaptionDialog, {
      props: { visible: false, recordId: 20, courseTitle: '國文 第一堂' },
      global: { stubs: { Dialog: DialogStub } }
    })
    await wrapper.setProps({ visible: true })
    await flushPromises()
    return wrapper
  }

  it('開啟時呼叫 GET /reports/{id} 並帶 student_id；顯示 hms 時間、字幕與補充說明', async () => {
    const wrapper = await openDialog(captionDetail())

    expect(mockGet).toHaveBeenCalledWith('/reports/20', { params: { student_id: 'Y123456789' } })
    const inputs = wrapper.findAll('input.time-input').map(i => (i.element as HTMLInputElement).value)
    expect(inputs).toEqual(['00:00:12.500', '00:00:15.800'])
    expect(wrapper.find('.original-subtitle-text').text()).toBe('原始字幕內容')
    const areas = wrapper.findAll('textarea').map(t => (t.element as HTMLTextAreaElement).value)
    expect(areas).toEqual(['學生建議修改後的字幕文字', '補充說明'])
  })

  it('caption_fetch_failed 為 true 時顯示「（無法取得原始字幕）」', async () => {
    const wrapper = await openDialog(captionDetail({ caption_fetch_failed: true, caption_original_text: null }))
    expect(wrapper.find('.original-subtitle-empty').text()).toBe('（無法取得原始字幕）')
  })

  it('取得成功但無內容時顯示「（此時間區間無字幕）」', async () => {
    const wrapper = await openDialog(captionDetail({
      caption_issue_type: '此段沒有字幕',
      caption_original_text: ''
    }))
    expect(wrapper.find('.original-subtitle-empty').text()).toBe('（此時間區間無字幕）')
  })

  it('caption_note 為 null 時不顯示補充說明欄位', async () => {
    const wrapper = await openDialog(captionDetail({ caption_note: null }))
    expect(wrapper.findAll('textarea')).toHaveLength(1)
  })

  it('問題類型依 caption_issue_type 勾選', async () => {
    const wrapper = await openDialog(captionDetail({ caption_issue_type: '此段沒有字幕' }))
    const radios = wrapper.findAll('input[type="radio"]').map(r => (r.element as HTMLInputElement).checked)
    expect(radios).toEqual([false, true])
  })

  it('載入失敗時顯示失敗訊息與固定 toast，不顯示原始訊息', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { })
    mockGet.mockRejectedValueOnce(new Error('raw backend text'))
    const wrapper = shallowMount(FeedbackCaptionDialog, {
      props: { visible: false, recordId: 20 },
      global: { stubs: { Dialog: DialogStub } }
    })
    await wrapper.setProps({ visible: true })
    await flushPromises()

    expect(wrapper.text()).toContain('載入失敗，請稍後再試。')
    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({ detail: '無法取得回報詳情，請稍後再試。' }))
    expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain('raw backend text')
    warnSpy.mockRestore()
  })

  it('recordId 為 null 時開啟不發出請求', async () => {
    const wrapper = shallowMount(FeedbackCaptionDialog, {
      props: { visible: false, recordId: null },
      global: { stubs: { Dialog: DialogStub } }
    })
    await wrapper.setProps({ visible: true })
    await flushPromises()
    expect(mockGet).not.toHaveBeenCalled()
  })
})

describe('FeedbackQuizDialog - 4.4 題庫回報詳情', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    useAuthStore().setUser({ studentpid: 'Y123456789', name: '王小明', depcode: 'D', branch: 'B' })
    mockGet.mockReset()
    mockToastAdd.mockReset()
  })

  const options = [
    { id: 1, option_key: 'A', option_text: '選項 A 內容', is_correct: true, wrong_reason: '正確，因為...' },
    { id: 2, option_key: 'B', option_text: '選項 B 內容', is_correct: false, wrong_reason: null },
    { id: 3, option_key: 'C', option_text: '選項 C 內容', is_correct: false, wrong_reason: 'C 錯在...' },
    { id: 4, option_key: 'D', option_text: '選項 D 內容', is_correct: false, wrong_reason: null }
  ]

  const examDetail = (overrides: Record<string, unknown> = {}) => ({
    ...makeItem({ id: 10, type: 'exam', type_label: '題庫回報' }),
    question_id: 10,
    option_id: 3,
    suggested_answer: 'A',
    reason: '我認為答案應為 A',
    question: { id: 10, content: '下列何者正確？', difficulty: 'medium', explanation: '題目解析說明' },
    options,
    correct_option: { id: 1, option_key: 'A', option_text: '選項 A 內容', wrong_reason: '正確，因為...' },
    student_selected_option: { id: 3, option_key: 'C', option_text: '選項 C 內容' },
    student_suggested_option: { id: 1, option_key: 'A', option_text: '選項 A 內容' },
    ...overrides
  })

  const openDialog = async (detail: Record<string, unknown>) => {
    mockGet.mockResolvedValueOnce({ data: { success: true, data: detail } })
    const wrapper = shallowMount(FeedbackQuizDialog, {
      props: { visible: false, recordId: 10, courseTitle: '國文 第一堂' },
      global: {
        stubs: {
          Dialog: DialogStub, Tag: TagStub, Message: MessageStub, Textarea: TextareaStub,
          RadioButton: RadioStub, Divider: true
        }
      }
    })
    await wrapper.setProps({ visible: true })
    await flushPromises()
    return wrapper
  }

  it('開啟時呼叫 GET /reports/{id} 並帶 student_id；顯示題目、選項代號與內容', async () => {
    const wrapper = await openDialog(examDetail())

    expect(mockGet).toHaveBeenCalledWith('/reports/10', { params: { student_id: 'Y123456789' } })
    expect(wrapper.find('.dispute-question-text').text()).toBe('下列何者正確？')
    const items = wrapper.findAll('.dispute-option-item')
    expect(items).toHaveLength(4)
    expect(items[0]!.text()).toContain('(A)')
    expect(items[0]!.text()).toContain('選項 A 內容')
  })

  it('標頭只顯示「題目」，不顯示「第 X 題」', async () => {
    const wrapper = await openDialog(examDetail())
    const header = wrapper.find('.dispute-question-header').text()
    expect(header).toContain('題目')
    expect(header).not.toMatch(/第\s*\d+\s*題/)
  })

  it('正確選項標綠、學員選錯的選項標紅、其餘為預設', async () => {
    const wrapper = await openDialog(examDetail())
    const classes = wrapper.findAll('.dispute-option-item').map(i => i.classes())
    expect(classes[0]).toContain('option-correct')
    expect(classes[1]).toContain('option-default')
    expect(classes[2]).toContain('option-wrong')
    expect(classes[3]).toContain('option-default')
    expect(wrapper.find('.dispute-question-header .tag-stub').text()).toBe('錯誤')
  })

  it('答錯時解析優先顯示學員所選選項的 wrong_reason', async () => {
    const wrapper = await openDialog(examDetail())
    const msg = wrapper.find('.message-stub').text()
    expect(msg).toContain('錯誤原因：')
    expect(msg).toContain('C 錯在...')
    expect(msg).not.toContain('題目解析說明')
  })

  it('所選選項沒有 wrong_reason 時退回 question.explanation', async () => {
    const wrapper = await openDialog(examDetail({
      option_id: 2,
      student_selected_option: { id: 2, option_key: 'B', option_text: '選項 B 內容' }
    }))
    expect(wrapper.find('.message-stub').text()).toContain('題目解析說明')
  })

  it('答對時解析取正確答案的解析並顯示「正確」', async () => {
    const wrapper = await openDialog(examDetail({
      option_id: 1,
      student_selected_option: { id: 1, option_key: 'A', option_text: '選項 A 內容' }
    }))
    expect(wrapper.find('.dispute-question-header .tag-stub').text()).toBe('正確')
    const msg = wrapper.find('.message-stub').text()
    expect(msg).toContain('正確原因：')
    expect(msg).toContain('正確，因為...')
  })

  it('學員選項已被刪除（student_selected_option 為 null）時依 option_id 比對；找不到則不顯示正誤', async () => {
    const wrapper = await openDialog(examDetail({
      option_id: 999,
      student_selected_option: null,
      correct_option: null
    }))
    expect(wrapper.find('.dispute-question-header .tag-stub').exists()).toBe(false)
    expect(wrapper.findAll('.option-wrong')).toHaveLength(0)
    // 沒有選項解析時退回題目解析
    expect(wrapper.find('.message-stub').text()).toContain('題目解析說明')
  })

  it('student_selected_option 的 id 對不上 options 時，改以 option_key 比對仍能標示選擇與對錯', async () => {
    const wrapper = await openDialog(examDetail({
      option_id: 7,
      student_selected_option: { id: 7, option_key: 'C', option_text: '選項 C 內容' }
    }))
    const classes = wrapper.findAll('.dispute-option-item').map(i => i.classes())
    expect(classes[0]).toContain('option-correct')
    expect(classes[2]).toContain('option-wrong')
    expect(wrapper.find('.dispute-question-header .tag-stub').text()).toBe('錯誤')
    expect(wrapper.find('.message-stub').text()).toContain('C 錯在...')
  })

  it('is_correct 為 0/1 或字串時也能正確判斷', async () => {
    const wrapper = await openDialog(examDetail({
      options: options.map(o => ({ ...o, is_correct: o.is_correct ? 1 : 0 }))
    }))
    const classes = wrapper.findAll('.dispute-option-item').map(i => i.classes())
    expect(classes[0]).toContain('option-correct')
    expect(classes[2]).toContain('option-wrong')
    expect(wrapper.find('.dispute-question-header .tag-stub').text()).toBe('錯誤')
  })

  it('題目已被刪除（question 為 null）時顯示提示且不拋錯，仍顯示學員回報內容', async () => {
    const wrapper = await openDialog(examDetail({ question: null }))
    expect(wrapper.find('.dispute-question-text').text()).toBe('此題目已不存在')
    expect(wrapper.find('.textarea-stub').text()).toBe('我認為答案應為 A')
  })

  it('學員建議答案依 student_suggested_option 選取，疑義原因顯示 reason', async () => {
    const wrapper = await openDialog(examDetail())
    const checked = wrapper.findAll('.radio-stub').map(r => r.attributes('data-checked'))
    expect(checked).toEqual(['true', 'false', 'false', 'false'])
    expect(wrapper.findAll('.dispute-answer-option')[0]!.classes()).toContain('selected')
    expect(wrapper.find('.textarea-stub').text()).toBe('我認為答案應為 A')
  })

  it('student_suggested_option 為 null 時退回以 suggested_answer 選取', async () => {
    const wrapper = await openDialog(examDetail({ student_suggested_option: null, suggested_answer: 'B' }))
    const checked = wrapper.findAll('.radio-stub').map(r => r.attributes('data-checked'))
    expect(checked).toEqual(['false', 'true', 'false', 'false'])
  })

  it('載入失敗時顯示失敗訊息與固定 toast，不顯示原始訊息', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { })
    mockGet.mockRejectedValueOnce(new Error('raw backend text'))
    const wrapper = shallowMount(FeedbackQuizDialog, {
      props: { visible: false, recordId: 10 },
      global: { stubs: { Dialog: DialogStub } }
    })
    await wrapper.setProps({ visible: true })
    await flushPromises()

    expect(wrapper.text()).toContain('載入失敗，請稍後再試。')
    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({ detail: '無法取得回報詳情，請稍後再試。' }))
    expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain('raw backend text')
    warnSpy.mockRestore()
  })
})

