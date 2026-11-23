import { describe, it, expect, vi, beforeEach } from 'vitest'
import { defineComponent, h, inject, provide } from 'vue'
import { shallowMount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import OpinionSubmitDialog from '~/components/student-area/OpinionSubmitDialog.vue'
import OpinionHistoryTab from '~/components/student-area/OpinionHistoryTab.vue'
import OpinionDetailDialog from '~/components/student-area/OpinionDetailDialog.vue'
import { useAuthStore } from '~/stores/auth'
import { toOpinionSelection } from '~/utils/opinionCategories'

const mockGet = vi.fn()
const mockPost = vi.fn()
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ get: mockGet, post: mockPost })
}))

const mockToastAdd = vi.fn()
vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return { ...actual, useToast: () => ({ add: mockToastAdd }) }
})

// shallowMount 預設不渲染 slot：這些 stub 把需要檢查的 slot 內容渲染出來
const DialogStub = defineComponent({
  name: 'Dialog',
  props: {
    closable: { type: Boolean, default: true },
    closeOnEscape: { type: Boolean, default: true }
  },
  setup(_, { slots }) {
    return () => h('div', { class: 'dialog-stub' }, [slots.header?.(), slots.default?.(), slots.footer?.()])
  }
})
const ButtonStub = defineComponent({
  name: 'Button',
  props: { label: String, disabled: Boolean },
  setup(props) {
    return () => h('button', { disabled: props.disabled }, props.label)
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
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () => h('textarea', {
      value: props.modelValue,
      onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLTextAreaElement).value)
    })
  }
})
const TagStub = defineComponent({
  name: 'Tag',
  props: { value: String },
  setup(props) {
    return () => h('span', { class: 'tag-stub' }, props.value)
  }
})
const CardStub = defineComponent({
  name: 'Card',
  setup(_, { slots }) {
    return () => h('div', { class: 'card-stub' }, slots.content?.())
  }
})
// DataTable / Column：讓每一列的 body slot 都會被渲染
const DataTableStub = defineComponent({
  name: 'DataTable',
  props: { value: Array },
  setup(props, { slots }) {
    provide('rows', props.value)
    return () => h('div', { class: 'datatable-stub' }, slots.default?.())
  }
})
const ColumnStub = defineComponent({
  name: 'Column',
  props: { header: String },
  setup(props, { slots }) {
    const rows = inject<unknown[]>('rows', [])
    return () => h('div', { class: 'column-stub', 'data-header': props.header },
      rows.map(data => h('div', { class: 'cell' }, slots.body?.({ data }))))
  }
})

const makeRecord = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  type: 'feedback',
  type_label: '意見反映',
  status: 0,
  status_label: '處理中',
  student_id: 'Y123456789',
  feedback_content: '影片黑畫面',
  admin_reply: null,
  created_at: '2026-11-13 09:05:00',
  updated_at: '2026-11-13 09:05:00',
  report_no: 'RE-20261113-001',
  category: 'video',
  category_label: '影片問題',
  sub_category: 'video_black_screen',
  sub_category_label: '黑畫面',
  ...overrides
})

const setupAuth = () => {
  setActivePinia(createPinia())
  useAuthStore().setUser({ studentpid: 'Y123456789', name: '王小明', depcode: 'D', branch: 'B' })
  mockGet.mockReset()
  mockPost.mockReset()
  mockToastAdd.mockReset()
}

describe('OpinionSubmitDialog - 問題分類與送出', () => {
  beforeEach(setupAuth)

  const mountDialog = async () => {
    const wrapper = shallowMount(OpinionSubmitDialog, {
      props: { visible: false },
      global: { stubs: { Dialog: DialogStub, Button: ButtonStub, Message: MessageStub, Textarea: TextareaStub } }
    })
    await wrapper.setProps({ visible: true })
    return wrapper
  }

  const submitBtn = (wrapper: Awaited<ReturnType<typeof mountDialog>>) =>
    wrapper.findAll('button').find(b => b.text() === '送出問題')!

  const fill = async (
    wrapper: Awaited<ReturnType<typeof mountDialog>>,
    { category = 'video', sub = 'video_black_screen', content = '第三堂黑畫面' } = {}
  ) => {
    await wrapper.find(`[data-testid="opinion-category-${category}"]`).trigger('click')
    await wrapper.find(`[data-testid="opinion-sub-category-${sub}"]`).trigger('click')
    await wrapper.find('textarea').setValue(content)
  }

  it('顯示四個問題大類；選大類前不顯示細項', async () => {
    const wrapper = await mountDialog()

    for (const code of ['system', 'course', 'video', 'other']) {
      expect(wrapper.find(`[data-testid="opinion-category-${code}"]`).exists()).toBe(true)
    }
    expect(wrapper.find('[data-testid^="opinion-sub-category-"]').exists()).toBe(false)
  })

  it('大類、細項、描述任一項未填時無法送出，三項齊全才可送出', async () => {
    const wrapper = await mountDialog()
    expect(submitBtn(wrapper).attributes('disabled')).toBeDefined()

    await wrapper.find('textarea').setValue('只有描述')
    expect(submitBtn(wrapper).attributes('disabled')).toBeDefined()

    await wrapper.find('[data-testid="opinion-category-video"]').trigger('click')
    expect(submitBtn(wrapper).attributes('disabled')).toBeDefined()

    await wrapper.find('[data-testid="opinion-sub-category-video_black_screen"]').trigger('click')
    expect(submitBtn(wrapper).attributes('disabled')).toBeUndefined()

    await wrapper.find('textarea').setValue('   ')
    expect(submitBtn(wrapper).attributes('disabled')).toBeDefined()
  })

  it('切換大類會清空已選細項，並顯示新大類的細項', async () => {
    const wrapper = await mountDialog()
    await wrapper.find('[data-testid="opinion-category-video"]').trigger('click')
    await wrapper.find('[data-testid="opinion-sub-category-video_black_screen"]').trigger('click')
    await wrapper.find('textarea').setValue('描述')
    expect(submitBtn(wrapper).attributes('disabled')).toBeUndefined()

    await wrapper.find('[data-testid="opinion-category-course"]').trigger('click')

    expect(wrapper.find('[data-testid="opinion-sub-category-video_black_screen"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="opinion-sub-category-course_missing_subject"]').exists()).toBe(true)
    expect(submitBtn(wrapper).attributes('disabled')).toBeDefined()
  })

  it('選到「影片問題 › 字幕錯誤」顯示字幕回報提示，且不擋送出；選其他細項則不顯示', async () => {
    const wrapper = await mountDialog()
    await wrapper.find('[data-testid="opinion-category-video"]').trigger('click')
    expect(wrapper.find('[data-testid="opinion-subtitle-hint"]').exists()).toBe(false)

    await wrapper.find('[data-testid="opinion-sub-category-video_subtitle_error"]').trigger('click')
    expect(wrapper.find('[data-testid="opinion-subtitle-hint"]').text()).toContain('字幕回報')

    await wrapper.find('textarea').setValue('字幕錯字')
    expect(submitBtn(wrapper).attributes('disabled')).toBeUndefined()

    await wrapper.find('[data-testid="opinion-sub-category-video_black_screen"]').trigger('click')
    expect(wrapper.find('[data-testid="opinion-subtitle-hint"]').exists()).toBe(false)
  })

  it('送出時 payload 帶 student_id、分類代碼、細項代碼與去除空白的描述', async () => {
    mockPost.mockResolvedValueOnce({ data: { success: true, message: '', data: { id: 1 } } })
    const wrapper = await mountDialog()
    await fill(wrapper, { content: '  第三堂黑畫面  ' })

    await submitBtn(wrapper).trigger('click')
    await flushPromises()

    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(mockPost).toHaveBeenCalledWith('/reports/feedback', {
      student_id: 'Y123456789',
      category: 'video',
      sub_category: 'video_black_screen',
      feedback_content: '第三堂黑畫面'
    })
  })

  it('後端回傳編號、負責單位、預計回覆時間時，原地顯示成功畫面並通知列表重新整理', async () => {
    mockPost.mockResolvedValueOnce({
      data: {
        success: true,
        message: '',
        data: { id: 1, report_no: 'RE-20261113-001', assigned_unit_label: '影音組', expected_reply_text: '1 個工作天內' }
      }
    })
    const wrapper = await mountDialog()
    await fill(wrapper)

    await submitBtn(wrapper).trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="opinion-success-report-no"]').text()).toBe('RE-20261113-001')
    expect(wrapper.find('[data-testid="opinion-success-unit"]').text()).toBe('影音組')
    expect(wrapper.find('[data-testid="opinion-success-eta"]').text()).toBe('1 個工作天內')
    expect(wrapper.find('[data-testid="opinion-category-video"]').exists()).toBe(false)
    expect(wrapper.emitted('submitted')).toHaveLength(1)
    expect(mockToastAdd).not.toHaveBeenCalled()
    // 視窗維持開啟，讓學生看完編號再按「知道了」
    expect(wrapper.emitted('update:visible')).toBeUndefined()
  })

  it('只有問題編號、沒有負責單位與預計回覆時間時，仍顯示成功畫面，只是不顯示那兩行', async () => {
    mockPost.mockResolvedValueOnce({
      data: { success: true, message: '', data: { id: 1, report_no: 'RE-20261113-005', assigned_unit_label: '' } }
    })
    const wrapper = await mountDialog()
    await fill(wrapper)

    await submitBtn(wrapper).trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="opinion-success-report-no"]').text()).toBe('RE-20261113-005')
    expect(wrapper.find('[data-testid="opinion-success-unit"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="opinion-success-eta"]').exists()).toBe(false)
    expect(mockToastAdd).not.toHaveBeenCalled()
  })

  it('送出中鎖住關閉與所有選項，回應後解除', async () => {
    let resolvePost!: (value: unknown) => void
    mockPost.mockReturnValueOnce(new Promise((resolve) => { resolvePost = resolve }))
    const wrapper = await mountDialog()
    await fill(wrapper)

    await submitBtn(wrapper).trigger('click')

    const dialog = wrapper.findComponent({ name: 'Dialog' })
    expect(dialog.props('closable')).toBe(false)
    expect(dialog.props('closeOnEscape')).toBe(false)
    expect(wrapper.findAll('button').find(b => b.text() === '取消')!.attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid="opinion-category-course"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid="opinion-sub-category-video_black_screen"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('textarea').attributes('disabled')).toBeDefined()

    resolvePost({ data: { success: false, message: 'x' } })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await flushPromises()

    expect(dialog.props('closable')).toBe(true)
    expect(wrapper.find('[data-testid="opinion-category-course"]').attributes('disabled')).toBeUndefined()
    vi.restoreAllMocks()
  })

  it('送出中視窗被重新開啟時，舊請求的結果不會覆蓋新的空白表單，但仍通知列表重新整理', async () => {
    let resolvePost!: (value: unknown) => void
    mockPost.mockReturnValueOnce(new Promise((resolve) => { resolvePost = resolve }))
    const wrapper = await mountDialog()
    await fill(wrapper)
    await submitBtn(wrapper).trigger('click')

    // 由外部關閉再重新開啟（UI 的關閉鈕在送出中已鎖住）
    await wrapper.setProps({ visible: false })
    await wrapper.setProps({ visible: true })
    await wrapper.find('textarea').setValue('新的描述')

    resolvePost({
      data: { success: true, message: '', data: { id: 1, report_no: 'RE-20261113-001', assigned_unit_label: '影音組' } }
    })
    await flushPromises()

    expect(wrapper.find('[data-testid="opinion-success"]').exists()).toBe(false)
    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('新的描述')
    expect(wrapper.emitted('submitted')).toHaveLength(1)
    expect(mockToastAdd).not.toHaveBeenCalled()
    // 新表單不受舊請求影響，不會卡在送出中
    expect(wrapper.find('[data-testid="opinion-category-video"]').attributes('disabled')).toBeUndefined()
  })

  it('回應沒有問題編號時降級為 toast 並關閉視窗', async () => {
    mockPost.mockResolvedValueOnce({ data: { success: true, message: '', data: { id: 1 } } })
    const wrapper = await mountDialog()
    await fill(wrapper)

    await submitBtn(wrapper).trigger('click')
    await flushPromises()

    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: '問題已送出' }))
    expect(wrapper.find('[data-testid="opinion-success"]').exists()).toBe(false)
    expect(wrapper.emitted('update:visible')?.at(-1)).toEqual([false])
    expect(wrapper.emitted('submitted')).toHaveLength(1)
  })

  it('送出失敗時只顯示固定文案、保留已輸入內容，且不通知列表', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mockPost.mockResolvedValueOnce({ data: { success: false, message: 'SQLSTATE raw text' } })
    const wrapper = await mountDialog()
    await fill(wrapper)

    await submitBtn(wrapper).trigger('click')
    await flushPromises()

    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: '送出失敗，請稍後再試。' }))
    expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain('SQLSTATE')
    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('第三堂黑畫面')
    expect(wrapper.find('[data-testid="opinion-sub-category-video_black_screen"]').classes()).toContain('is-selected')
    expect(wrapper.emitted('submitted')).toBeUndefined()
    warnSpy.mockRestore()
  })

  it('重新開啟視窗時回到空白表單', async () => {
    mockPost.mockResolvedValueOnce({
      data: {
        success: true,
        message: '',
        data: { id: 1, report_no: 'RE-20261113-001', assigned_unit_label: '影音組', expected_reply_text: '1 個工作天內' }
      }
    })
    const wrapper = await mountDialog()
    await fill(wrapper)
    await submitBtn(wrapper).trigger('click')
    await flushPromises()

    await wrapper.setProps({ visible: false })
    await wrapper.setProps({ visible: true })

    expect(wrapper.find('[data-testid="opinion-success"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="opinion-sub-category-video_black_screen"]').exists()).toBe(false)
    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('')
  })
})

describe('OpinionHistoryTab - 編號與分類欄位', () => {
  beforeEach(setupAuth)

  const listResponse = (items: unknown[]) => ({
    data: { success: true, data: { items, total: items.length, page: 1, per_page: 10, last_page: 1 } }
  })

  const mountTab = async (items: unknown[]) => {
    mockGet.mockResolvedValueOnce(listResponse(items))
    const wrapper = shallowMount(OpinionHistoryTab, {
      global: {
        stubs: { DataTable: DataTableStub, Column: ColumnStub, Tag: TagStub, Card: CardStub, Button: ButtonStub }
      }
    })
    await flushPromises()
    return wrapper
  }

  it('桌面表格以「編號」「分類」欄位取代原本的「類型」欄', async () => {
    const wrapper = await mountTab([makeRecord()])

    const headers = wrapper.findAll('.column-stub').map(c => c.attributes('data-header'))
    expect(headers).toContain('編號')
    expect(headers).toContain('分類')
    expect(headers).not.toContain('類型')
  })

  it('新資料顯示問題編號、大類與細項', async () => {
    const wrapper = await mountTab([makeRecord()])

    expect(wrapper.find('[data-testid="opinion-row-report-no-1"]').text()).toBe('RE-20261113-001')
    const category = wrapper.find('[data-testid="opinion-row-category-1"]')
    expect(category.find('.tag-stub').text()).toBe('影片問題')
    expect(category.text()).toContain('黑畫面')
  })

  it('舊資料（欄位為 null）編號顯示「—」、分類顯示「未分類」', async () => {
    const wrapper = await mountTab([
      makeRecord({ id: 2, report_no: null, category: null, category_label: null, sub_category: null, sub_category_label: null })
    ])

    expect(wrapper.find('[data-testid="opinion-row-report-no-2"]').text()).toBe('—')
    expect(wrapper.find('[data-testid="opinion-row-category-2"]').text()).toBe('未分類')
  })

  it('後端完全不回傳新欄位時同樣顯示「—」與「未分類」', async () => {
    const newFields = ['report_no', 'category', 'category_label', 'sub_category', 'sub_category_label']
    const legacy = Object.fromEntries(
      Object.entries(makeRecord({ id: 3 })).filter(([key]) => !newFields.includes(key))
    )
    const wrapper = await mountTab([legacy])

    expect(wrapper.find('[data-testid="opinion-row-report-no-3"]').text()).toBe('—')
    expect(wrapper.find('[data-testid="opinion-row-category-3"]').text()).toBe('未分類')
  })

  it('後端漏給分類名稱、只有代碼時，以本地清單的名稱作為後備', async () => {
    const wrapper = await mountTab([makeRecord({ id: 5, category_label: null, sub_category_label: null })])

    const category = wrapper.find('[data-testid="opinion-row-category-5"]')
    expect(category.find('.tag-stub').text()).toBe('影片問題')
    expect(category.text()).toContain('黑畫面')
  })

  it('手機卡片顯示編號與大類 Tag，不再顯示「意見反映」類型 Tag', async () => {
    const wrapper = await mountTab([makeRecord()])

    const card = wrapper.find('.mobile-cards')
    expect(card.find('.card-report-no').text()).toBe('RE-20261113-001')
    const tags = card.findAll('.tag-stub').map(t => t.text())
    expect(tags).toContain('影片問題')
    expect(tags).not.toContain('意見反映')
  })

  it('手機卡片的舊資料顯示「—」與「未分類」', async () => {
    const wrapper = await mountTab([
      makeRecord({ id: 4, report_no: null, category: null, category_label: null, sub_category: null, sub_category_label: null })
    ])

    const card = wrapper.find('.mobile-cards')
    expect(card.find('.card-report-no').text()).toBe('—')
    expect(card.findAll('.tag-stub').map(t => t.text())).toContain('未分類')
  })
})

describe('OpinionDetailDialog - 編號、分類、狀態資訊列', () => {
  beforeEach(setupAuth)

  const openDetail = async (detail: Record<string, unknown>) => {
    mockGet.mockResolvedValueOnce({ data: { success: true, data: detail } })
    const wrapper = shallowMount(OpinionDetailDialog, {
      props: { visible: false, recordId: 1 },
      global: { stubs: { Dialog: DialogStub, Textarea: TextareaStub } }
    })
    await wrapper.setProps({ visible: true })
    await flushPromises()
    return wrapper
  }

  it('顯示問題編號、「大類 › 細項」與處理狀態', async () => {
    const wrapper = await openDetail(makeRecord())

    expect(mockGet).toHaveBeenCalledWith('/reports/1', { params: { student_id: 'Y123456789' } })
    expect(wrapper.find('[data-testid="opinion-detail-report-no"]').text()).toBe('RE-20261113-001')
    expect(wrapper.find('[data-testid="opinion-detail-category"]').text()).toBe('影片問題 › 黑畫面')
    expect(wrapper.find('[data-testid="opinion-detail-status"]').text()).toBe('處理中')
  })

  it('舊資料顯示編號「—」與分類「未分類」', async () => {
    const wrapper = await openDetail(
      makeRecord({ report_no: null, category: null, category_label: null, sub_category: null, sub_category_label: null })
    )

    expect(wrapper.find('[data-testid="opinion-detail-report-no"]').text()).toBe('—')
    expect(wrapper.find('[data-testid="opinion-detail-category"]').text()).toBe('未分類')
  })

  it('後端漏給分類名稱、只有代碼時，以本地清單的名稱組成「大類 › 細項」', async () => {
    const wrapper = await openDetail(makeRecord({ category_label: null, sub_category_label: null }))

    expect(wrapper.find('[data-testid="opinion-detail-category"]').text()).toBe('影片問題 › 黑畫面')
  })

  it('只有大類、沒有細項時僅顯示大類', async () => {
    const wrapper = await openDetail(makeRecord({ sub_category: null, sub_category_label: null }))

    expect(wrapper.find('[data-testid="opinion-detail-category"]').text()).toBe('影片問題')
  })
})

describe('toOpinionSelection - 大類與細項相符驗證', () => {
  it('相符的組合回傳大類與細項', () => {
    expect(toOpinionSelection('video', 'video_black_screen')).toEqual({ category: 'video', sub_category: 'video_black_screen' })
  })

  it('細項不屬於該大類時回傳 null', () => {
    expect(toOpinionSelection('video', 'course_missing_class')).toBeNull()
  })

  it('代碼不存在或未選齊時回傳 null', () => {
    expect(toOpinionSelection('video', 'video_blackscreen')).toBeNull()
    expect(toOpinionSelection('unknown', 'video_black_screen')).toBeNull()
    expect(toOpinionSelection('video', null)).toBeNull()
    expect(toOpinionSelection(null, null)).toBeNull()
  })
})
