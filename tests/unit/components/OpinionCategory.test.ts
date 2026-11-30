import { describe, it, expect, vi, beforeEach } from 'vitest'
import { defineComponent, h, inject, provide } from 'vue'
import { shallowMount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import OpinionSubmitDialog from '~/components/student-area/OpinionSubmitDialog.vue'
import OpinionHistoryTab from '~/components/student-area/OpinionHistoryTab.vue'
import OpinionDetailDialog from '~/components/student-area/OpinionDetailDialog.vue'
import { useAuthStore } from '~/stores/auth'
import { resetOpinionCategoriesCache } from '~/composables/useOpinionCategories'
import { categoryIcon, categoryPathLabel } from '~/utils/opinionCategories'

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
const PaginatorStub = defineComponent({
  name: 'Paginator',
  props: { first: Number, rows: Number, totalRecords: Number },
  emits: ['page'],
  setup() {
    return () => h('div', { class: 'paginator-stub' })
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

const CATEGORIES_URL = '/reports/feedback/categories'

/** 4.5 問題類別清單（節錄自 V1.3 文件；content_error 同時出現在課程與影片底下，用來驗證以 ID 識別） */
const categoriesResponse = {
  data: {
    success: true,
    data: {
      total: 4,
      items: [
        {
          id: 1, code: 'system', name: '系統問題',
          subcategories: [
            { id: 101, code: 'page_load_failed', name: '頁面載入失敗' },
            { id: 102, code: 'app_error', name: 'App異常' }
          ]
        },
        {
          id: 2, code: 'course', name: '課程問題',
          subcategories: [
            { id: 201, code: 'subject_error', name: '科目異常' },
            { id: 202, code: 'content_error', name: '內容錯誤' }
          ]
        },
        {
          id: 3, code: 'video', name: '影片問題',
          subcategories: [
            { id: 303, code: 'black_screen', name: '黑畫面' },
            { id: 305, code: 'content_error', name: '影片內容錯誤' }
          ]
        },
        {
          id: 4, code: 'material', name: '教材問題',
          subcategories: [{ id: 401, code: 'missing', name: '教材缺漏' }]
        }
      ]
    }
  }
}

const makeRecord = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  type: 'feedback',
  type_label: '問題反應',
  status: 0,
  status_label: '處理中',
  student_id: 'Y123456789',
  feedback_content: '影片黑畫面',
  admin_reply: null,
  created_at: '2026-11-13 09:05:00',
  updated_at: '2026-11-13 09:05:00',
  feedback_category_id: 3,
  feedback_category_code: 'video',
  feedback_category_name: '影片問題',
  feedback_subcategory_id: 303,
  feedback_subcategory_code: 'black_screen',
  feedback_subcategory_name: '黑畫面',
  ...overrides
})

/** 舊資料：6 個類別欄位皆為 null */
const noCategory = {
  feedback_category_id: null,
  feedback_category_code: null,
  feedback_category_name: null,
  feedback_subcategory_id: null,
  feedback_subcategory_code: null,
  feedback_subcategory_name: null
}

const setupAuth = () => {
  setActivePinia(createPinia())
  useAuthStore().setUser({ studentpid: 'Y123456789', name: '王小明', depcode: 'D', branch: 'B' })
  mockGet.mockReset()
  mockPost.mockReset()
  mockToastAdd.mockReset()
  resetOpinionCategoriesCache()
}

describe('OpinionSubmitDialog - 問題分類與送出', () => {
  beforeEach(() => {
    setupAuth()
    mockGet.mockResolvedValue(categoriesResponse)
  })

  const mountDialog = async () => {
    const wrapper = shallowMount(OpinionSubmitDialog, {
      props: { visible: false },
      global: { stubs: { Dialog: DialogStub, Button: ButtonStub, Message: MessageStub, Textarea: TextareaStub } }
    })
    await wrapper.setProps({ visible: true })
    await flushPromises()
    return wrapper
  }

  const submitBtn = (wrapper: Awaited<ReturnType<typeof mountDialog>>) =>
    wrapper.findAll('button').find(b => b.text() === '送出問題')!

  const fill = async (
    wrapper: Awaited<ReturnType<typeof mountDialog>>,
    { category = 3, sub = 303, content = '第三堂黑畫面' } = {}
  ) => {
    await wrapper.find(`[data-testid="opinion-category-${category}"]`).trigger('click')
    await wrapper.find(`[data-testid="opinion-sub-category-${sub}"]`).trigger('click')
    await wrapper.find('textarea').setValue(content)
  }

  it('開啟時由 4.5 取得清單，顯示後端回傳的所有大類；選大類前不顯示細項', async () => {
    const wrapper = await mountDialog()

    expect(mockGet).toHaveBeenCalledWith(CATEGORIES_URL)
    for (const id of [1, 2, 3, 4]) {
      expect(wrapper.find(`[data-testid="opinion-category-${id}"]`).exists()).toBe(true)
    }
    expect(wrapper.find('[data-testid="opinion-category-3"]').text()).toBe('影片問題')
    expect(wrapper.find('[data-testid^="opinion-sub-category-"]').exists()).toBe(false)
  })

  it('不顯示大類的說明文字與字幕回報提示', async () => {
    const wrapper = await mountDialog()
    await wrapper.find('[data-testid="opinion-category-3"]').trigger('click')

    expect(wrapper.find('.category-description').exists()).toBe(false)
    expect(wrapper.find('[data-testid="opinion-subtitle-hint"]').exists()).toBe(false)
  })

  it('取得成功後共用記憶體快取，再次開啟不會重打 4.5', async () => {
    const wrapper = await mountDialog()
    await wrapper.setProps({ visible: false })
    await wrapper.setProps({ visible: true })
    await flushPromises()

    expect(mockGet).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="opinion-category-3"]').exists()).toBe(true)
  })

  it('載入中顯示 loading，不顯示大類', async () => {
    mockGet.mockReset()
    mockGet.mockReturnValueOnce(new Promise(() => { }))
    const wrapper = await mountDialog()

    expect(wrapper.find('[data-testid="opinion-categories-loading"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid^="opinion-category-"]').exists()).toBe(false)
  })

  it('載入失敗時顯示錯誤與重試鈕且不能送出；重試成功後顯示大類', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => { })
    mockGet.mockReset()
    mockGet.mockRejectedValueOnce(new Error('network'))
    mockGet.mockResolvedValueOnce(categoriesResponse)
    const wrapper = await mountDialog()

    expect(wrapper.find('[data-testid="opinion-categories-error"]').text()).toContain('問題分類載入失敗')
    expect(wrapper.find('[data-testid^="opinion-category-"]').exists()).toBe(false)
    await wrapper.find('textarea').setValue('描述')
    expect(submitBtn(wrapper).attributes('disabled')).toBeDefined()

    await wrapper.find('[data-testid="opinion-categories-retry"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="opinion-categories-error"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="opinion-category-3"]').exists()).toBe(true)
    vi.restoreAllMocks()
  })

  it('載入失敗不會被快取，下次開啟會再取一次', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => { })
    mockGet.mockReset()
    mockGet.mockResolvedValueOnce({ data: { success: false } })
    mockGet.mockResolvedValueOnce(categoriesResponse)
    const wrapper = await mountDialog()
    expect(wrapper.find('[data-testid="opinion-categories-error"]').exists()).toBe(true)

    await wrapper.setProps({ visible: false })
    await wrapper.setProps({ visible: true })
    await flushPromises()

    expect(mockGet).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="opinion-category-3"]').exists()).toBe(true)
    vi.restoreAllMocks()
  })

  it('大類、細項、描述任一項未填時無法送出，三項齊全才可送出', async () => {
    const wrapper = await mountDialog()
    expect(submitBtn(wrapper).attributes('disabled')).toBeDefined()

    await wrapper.find('textarea').setValue('只有描述')
    expect(submitBtn(wrapper).attributes('disabled')).toBeDefined()

    await wrapper.find('[data-testid="opinion-category-3"]').trigger('click')
    expect(submitBtn(wrapper).attributes('disabled')).toBeDefined()

    await wrapper.find('[data-testid="opinion-sub-category-303"]').trigger('click')
    expect(submitBtn(wrapper).attributes('disabled')).toBeUndefined()

    await wrapper.find('textarea').setValue('   ')
    expect(submitBtn(wrapper).attributes('disabled')).toBeDefined()
  })

  it('切換大類會清空已選細項，並顯示新大類的細項', async () => {
    const wrapper = await mountDialog()
    await wrapper.find('[data-testid="opinion-category-3"]').trigger('click')
    await wrapper.find('[data-testid="opinion-sub-category-303"]').trigger('click')
    await wrapper.find('textarea').setValue('描述')
    expect(submitBtn(wrapper).attributes('disabled')).toBeUndefined()

    await wrapper.find('[data-testid="opinion-category-2"]').trigger('click')

    expect(wrapper.find('[data-testid="opinion-sub-category-303"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="opinion-sub-category-201"]').exists()).toBe(true)
    expect(submitBtn(wrapper).attributes('disabled')).toBeDefined()
  })

  it('送出時 payload 帶 student_id、大類 ID、細項 ID 與去除空白的描述', async () => {
    mockPost.mockResolvedValueOnce({ data: { success: true, message: '', data: { id: 1 } } })
    const wrapper = await mountDialog()
    await fill(wrapper, { content: '  第三堂黑畫面  ' })

    await submitBtn(wrapper).trigger('click')
    await flushPromises()

    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(mockPost).toHaveBeenCalledWith('/reports/feedback', {
      student_id: 'Y123456789',
      feedback_category_id: 3,
      feedback_subcategory_id: 303,
      feedback_content: '第三堂黑畫面'
    })
  })

  it('不同大類底下 code 相同的細項以 ID 識別（課程 202 與影片 305 的 content_error）', async () => {
    mockPost.mockResolvedValue({ data: { success: true, message: '', data: { id: 1 } } })
    const wrapper = await mountDialog()

    await fill(wrapper, { category: 2, sub: 202, content: '課程內容有誤' })
    await submitBtn(wrapper).trigger('click')
    await flushPromises()
    expect(mockPost).toHaveBeenLastCalledWith('/reports/feedback', expect.objectContaining({
      feedback_category_id: 2, feedback_subcategory_id: 202
    }))

    await wrapper.setProps({ visible: false })
    await wrapper.setProps({ visible: true })
    await flushPromises()
    await fill(wrapper, { category: 3, sub: 305, content: '影片內容有誤' })
    await submitBtn(wrapper).trigger('click')
    await flushPromises()
    expect(mockPost).toHaveBeenLastCalledWith('/reports/feedback', expect.objectContaining({
      feedback_category_id: 3, feedback_subcategory_id: 305
    }))
  })

  it('送出成功（回應只有 id）一律跳提示並關閉視窗、通知列表重新整理，不顯示成功畫面', async () => {
    mockPost.mockResolvedValueOnce({ data: { success: true, message: '問題反應已送出', data: { id: 42 } } })
    const wrapper = await mountDialog()
    await fill(wrapper)

    await submitBtn(wrapper).trigger('click')
    await flushPromises()

    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: '問題已送出' }))
    expect(wrapper.find('[data-testid="opinion-success"]').exists()).toBe(false)
    expect(wrapper.emitted('update:visible')?.at(-1)).toEqual([false])
    expect(wrapper.emitted('submitted')).toHaveLength(1)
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
    expect(wrapper.find('[data-testid="opinion-category-2"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid="opinion-sub-category-303"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('textarea').attributes('disabled')).toBeDefined()

    resolvePost({ data: { success: false, message: 'x' } })
    vi.spyOn(console, 'warn').mockImplementation(() => { })
    await flushPromises()

    expect(dialog.props('closable')).toBe(true)
    expect(wrapper.find('[data-testid="opinion-category-2"]').attributes('disabled')).toBeUndefined()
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
    await flushPromises()
    await wrapper.find('textarea').setValue('新的描述')

    resolvePost({ data: { success: true, message: '', data: { id: 1 } } })
    await flushPromises()

    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('新的描述')
    expect(wrapper.emitted('submitted')).toHaveLength(1)
    expect(mockToastAdd).not.toHaveBeenCalled()
    expect(wrapper.emitted('update:visible')).toBeUndefined()
    // 新表單不受舊請求影響，不會卡在送出中
    expect(wrapper.find('[data-testid="opinion-category-3"]').attributes('disabled')).toBeUndefined()
  })

  it('送出失敗時只顯示固定文案、保留已輸入內容，且不通知列表', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { })
    mockPost.mockResolvedValueOnce({ data: { success: false, message: 'SQLSTATE raw text' } })
    const wrapper = await mountDialog()
    await fill(wrapper)

    await submitBtn(wrapper).trigger('click')
    await flushPromises()

    expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: '送出失敗，請稍後再試。' }))
    expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain('SQLSTATE')
    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('第三堂黑畫面')
    expect(wrapper.find('[data-testid="opinion-sub-category-303"]').classes()).toContain('is-selected')
    expect(wrapper.emitted('submitted')).toBeUndefined()
    warnSpy.mockRestore()
  })

  it('重新開啟視窗時回到空白表單', async () => {
    const wrapper = await mountDialog()
    await fill(wrapper)

    await wrapper.setProps({ visible: false })
    await wrapper.setProps({ visible: true })
    await flushPromises()

    expect(wrapper.find('[data-testid="opinion-sub-category-303"]').exists()).toBe(false)
    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('')
  })
})

describe('OpinionHistoryTab - 分類欄位（已移除編號）', () => {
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

  it('桌面表格沒有「編號」欄，保留「分類」欄', async () => {
    const wrapper = await mountTab([makeRecord()])

    const headers = wrapper.findAll('.column-stub').map(c => c.attributes('data-header'))
    expect(headers).not.toContain('編號')
    expect(headers).toContain('分類')
    expect(headers).not.toContain('類型')
    expect(wrapper.find('[data-testid="opinion-row-report-no-1"]').exists()).toBe(false)
  })

  it('新資料顯示大類與細項名稱', async () => {
    const wrapper = await mountTab([makeRecord()])

    const category = wrapper.find('[data-testid="opinion-row-category-1"]')
    expect(category.find('.tag-stub').text()).toBe('影片問題')
    expect(category.text()).toContain('黑畫面')
  })

  it('舊資料（6 個類別欄位為 null）分類顯示「未分類」', async () => {
    const wrapper = await mountTab([makeRecord({ id: 2, ...noCategory })])

    expect(wrapper.find('[data-testid="opinion-row-category-2"]').text()).toBe('未分類')
  })

  it('後端完全不回傳類別欄位時同樣顯示「未分類」', async () => {
    const legacy = Object.fromEntries(
      Object.entries(makeRecord({ id: 3 })).filter(([key]) => !key.startsWith('feedback_category') && !key.startsWith('feedback_subcategory'))
    )
    const wrapper = await mountTab([legacy])

    expect(wrapper.find('[data-testid="opinion-row-category-3"]').text()).toBe('未分類')
  })

  it('手機卡片顯示大類 Tag，不顯示編號與「意見反應」類型 Tag', async () => {
    const wrapper = await mountTab([makeRecord()])

    const card = wrapper.find('.mobile-cards')
    expect(card.find('.card-report-no').exists()).toBe(false)
    const tags = card.findAll('.tag-stub').map(t => t.text())
    expect(tags).toContain('影片問題')
    expect(tags).not.toContain('意見反應')
  })

  it('手機卡片的舊資料顯示「未分類」', async () => {
    const wrapper = await mountTab([makeRecord({ id: 4, ...noCategory })])

    const card = wrapper.find('.mobile-cards')
    expect(card.findAll('.tag-stub').map(t => t.text())).toContain('未分類')
  })

  it('按「詳情」把列表那一筆整筆傳給詳情視窗並開啟', async () => {
    const record = makeRecord({ id: 7, status: 1, status_label: '未修正結案' })
    const wrapper = await mountTab([record])
    const dialog = () => wrapper.findComponent(OpinionDetailDialog)
    expect(dialog().props('visible')).toBe(false)

    await wrapper.find('[data-testid="opinion-row-detail-7"]').trigger('click')

    expect(dialog().props('visible')).toBe(true)
    expect(dialog().props('record')).toEqual(record)
  })

  it('詳情視窗通知有送出留言（messaged）時，重新取得目前這一頁的列表', async () => {
    const wrapper = await mountTab([makeRecord()])
    expect(mockGet).toHaveBeenCalledTimes(1)
    mockGet.mockResolvedValueOnce(listResponse([makeRecord({ status: 0, feedback_content: '最新一則學員留言' })]))

    wrapper.findComponent(OpinionDetailDialog).vm.$emit('messaged')
    await flushPromises()

    expect(mockGet).toHaveBeenCalledTimes(2)
    expect(mockGet).toHaveBeenLastCalledWith('/reports/list', {
      params: { student_id: 'Y123456789', type: 'feedback', page: 1, per_page: 10 }
    })
    expect(wrapper.find('[data-testid="opinion-row-content-1"]').text()).toBe('最新一則學員留言')
  })
})

/** 4.6 的一則留言 */
const makeMessage = (sender: 'student' | 'admin' | string, content: string, id = 0, createdAt = '2026-11-13 09:05:00') => ({
  id,
  sender_type: sender,
  sender_label: sender === 'student' ? '學生' : '管理人員',
  content,
  created_at: createdAt
})

const MESSAGES_URL = '/reports/1/messages'

/** 模擬後端：4.6 依 page / per_page 切頁；4.7 把學員的留言加進同一串，處理狀態回到處理中 */
let thread: ReturnType<typeof makeMessage>[] = []

const serveBackend = (messages: ReturnType<typeof makeMessage>[]) => {
  thread = messages.map((m, i) => ({ ...m, id: m.id || i + 1 }))
  mockGet.mockImplementation(async (_url: string, config: { params: { page: number, per_page: number } }) => {
    const { page, per_page } = config.params
    return {
      data: {
        success: true,
        data: {
          items: thread.slice((page - 1) * per_page, page * per_page),
          total: thread.length,
          page,
          per_page,
          last_page: Math.max(1, Math.ceil(thread.length / per_page))
        }
      }
    }
  })
  mockPost.mockImplementation(async (_url: string, body: { content: string }) => {
    const id = thread.length + 1
    thread.push(makeMessage('student', body.content, id))
    return {
      data: {
        success: true,
        message: '留言已送出',
        data: { id, report_id: 1, status: 0, status_label: '處理中', created_at: '2026-11-27 10:37:10' }
      }
    }
  })
}

const detailStubs = { Dialog: DialogStub, Button: ButtonStub, Textarea: TextareaStub, Paginator: PaginatorStub }

describe('OpinionDetailDialog - 資訊列', () => {
  beforeEach(setupAuth)

  const openDetail = async (record: Record<string, unknown>) => {
    serveBackend([makeMessage('student', '影片黑畫面')])
    const wrapper = shallowMount(OpinionDetailDialog, {
      props: { visible: false, record: record as never },
      global: { stubs: detailStubs }
    })
    await wrapper.setProps({ visible: true })
    await flushPromises()
    return wrapper
  }

  it('顯示「大類 › 細項」與處理狀態（取自列表那一筆），不顯示問題編號', async () => {
    const wrapper = await openDetail(makeRecord())

    expect(wrapper.find('[data-testid="opinion-detail-category"]').text()).toBe('影片問題 › 黑畫面')
    expect(wrapper.find('[data-testid="opinion-detail-status"]').text()).toBe('處理中')
    expect(wrapper.find('[data-testid="opinion-detail-report-no"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('問題編號')
  })

  it('開啟時只呼叫 4.6 留言列表，不呼叫 4.4 詳情', async () => {
    await openDetail(makeRecord())

    expect(mockGet).toHaveBeenCalledTimes(1)
    expect(mockGet).toHaveBeenCalledWith(MESSAGES_URL, { params: { student_id: 'Y123456789', page: 1, per_page: 20 } })
    expect(mockGet).not.toHaveBeenCalledWith('/reports/1', expect.anything())
  })

  it('舊資料顯示分類「未分類」', async () => {
    const wrapper = await openDetail(makeRecord(noCategory))

    expect(wrapper.find('[data-testid="opinion-detail-category"]').text()).toBe('未分類')
  })

  it('只有大類、沒有細項時僅顯示大類', async () => {
    const wrapper = await openDetail(makeRecord({
      feedback_subcategory_id: null, feedback_subcategory_code: null, feedback_subcategory_name: null
    }))

    expect(wrapper.find('[data-testid="opinion-detail-category"]').text()).toBe('影片問題')
  })
})

describe('OpinionDetailDialog - 對話紀錄', () => {
  beforeEach(setupAuth)

  const openDetail = async (
    messages: ReturnType<typeof makeMessage>[] = [makeMessage('student', '影片黑畫面')],
    recordOverrides: Record<string, unknown> = {}
  ) => {
    serveBackend(messages)
    const wrapper = shallowMount(OpinionDetailDialog, {
      props: { visible: false, record: makeRecord(recordOverrides) as never },
      global: { stubs: detailStubs }
    })
    await wrapper.setProps({ visible: true })
    await flushPromises()
    return wrapper
  }

  type Wrapper = Awaited<ReturnType<typeof openDetail>>
  const input = (wrapper: Wrapper) => wrapper.find('[data-testid="opinion-detail-input"]')
  const sendBtn = (wrapper: Wrapper) => wrapper.find('[data-testid="opinion-detail-send"]')
  const bubbles = (wrapper: Wrapper) => wrapper.findAll('[data-testid="opinion-message"]')
  const bubbleTexts = (wrapper: Wrapper) => bubbles(wrapper).map(b => b.find('.bubble-content').text())
  const paginator = (wrapper: Wrapper) => wrapper.findComponent(PaginatorStub)
  const statusText = (wrapper: Wrapper) => wrapper.find('[data-testid="opinion-detail-status"]').text()
  const noReply = (wrapper: Wrapper) => wrapper.find('[data-testid="opinion-no-reply"]')

  /** 在輸入框打字並按送出鈕，等送出完成 */
  const sendMessage = async (wrapper: Wrapper, text: string) => {
    await input(wrapper).setValue(text)
    await sendBtn(wrapper).trigger('click')
    await flushPromises()
  }

  /** 學員的留言 n 則（內容為「留言1」「留言2」…） */
  const studentMessages = (count: number) =>
    Array.from({ length: count }, (_, i) => makeMessage('student', `留言${i + 1}`))

  describe('顯示', () => {
    it('依 sender_type 決定「你」或「客服」，並依後端順序排列；沒有儲存鈕與回覆內容欄位', async () => {
      const wrapper = await openDetail([
        makeMessage('student', '影片黑畫面'),
        makeMessage('admin', '已為您處理'),
        makeMessage('student', '謝謝')
      ])

      expect(bubbles(wrapper).map(b => b.attributes('data-role'))).toEqual(['user', 'service', 'user'])
      expect(bubbles(wrapper).map(b => b.find('.bubble-name').text())).toEqual(['你', '客服', '你'])
      expect(bubbleTexts(wrapper)).toEqual(['影片黑畫面', '已為您處理', '謝謝'])

      expect(wrapper.find('[data-testid="opinion-detail-save"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="opinion-detail-content-input"]').exists()).toBe(false)
      expect(wrapper.text()).not.toContain('回覆內容')
    })

    it('不認得的 sender_type 一律當成客服，不使用後端的 sender_label', async () => {
      const wrapper = await openDetail([makeMessage('student', '問題'), makeMessage('system', '自動通知')])

      expect(bubbles(wrapper)[1]!.attributes('data-role')).toBe('service')
      expect(bubbles(wrapper)[1]!.find('.bubble-name').text()).toBe('客服')
      expect(wrapper.text()).not.toContain('管理人員')
      expect(wrapper.text()).not.toContain('學生')
    })

    it('每一則留言都顯示自己的時間（到分鐘）', async () => {
      const wrapper = await openDetail([
        makeMessage('student', '問題', 1, '2026-11-13 09:05:00'),
        makeMessage('admin', '回覆', 2, '2026-11-27 10:36:51')
      ])

      expect(bubbles(wrapper).map(b => b.find('[data-testid="opinion-message-time"]').text()))
        .toEqual(['2026-11-13 09:05', '2026-11-27 10:36'])
    })

    it('留言內容是純文字：不渲染 HTML，換行以 pre-wrap 保留', async () => {
      const wrapper = await openDetail([
        makeMessage('student', '<b>粗體</b>\n第二行'),
        makeMessage('admin', '<img src=x onerror=alert(1)>')
      ])

      expect(wrapper.find('.chat-area b').exists()).toBe(false)
      expect(wrapper.find('.chat-area img').exists()).toBe(false)
      expect(bubbleTexts(wrapper)).toEqual(['<b>粗體</b>\n第二行', '<img src=x onerror=alert(1)>'])
    })

    it('載入中與載入失敗時不顯示輸入區與分頁；載入失敗跳提示', async () => {
      mockGet.mockReturnValue(new Promise(() => { }))
      const loading = shallowMount(OpinionDetailDialog, {
        props: { visible: false, record: makeRecord() as never },
        global: { stubs: detailStubs }
      })
      await loading.setProps({ visible: true })
      await flushPromises()
      expect(loading.text()).toContain('載入中')
      expect(input(loading).exists()).toBe(false)
      expect(paginator(loading).exists()).toBe(false)

      vi.spyOn(console, 'warn').mockImplementation(() => { })
      mockGet.mockReset()
      mockGet.mockRejectedValue(new Error('boom'))
      const failed = shallowMount(OpinionDetailDialog, {
        props: { visible: false, record: makeRecord() as never },
        global: { stubs: detailStubs }
      })
      await failed.setProps({ visible: true })
      await flushPromises()
      expect(failed.text()).toContain('載入失敗，請稍後再試。')
      expect(input(failed).exists()).toBe(false)
      expect(paginator(failed).exists()).toBe(false)
      expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: '載入失敗' }))
      vi.restoreAllMocks()
    })
  })

  describe('客服尚未回覆', () => {
    it('最新一則是學員的留言時顯示', async () => {
      const wrapper = await openDetail([makeMessage('student', '問題')])

      expect(noReply(wrapper).text()).toBe('客服尚未回覆')
    })

    it('最新一則是客服回覆時不顯示', async () => {
      const wrapper = await openDetail([makeMessage('student', '問題'), makeMessage('admin', '回覆')])

      expect(noReply(wrapper).exists()).toBe(false)
    })

    it('客服回覆之後學員又留言，仍顯示（以最新一則為準）', async () => {
      const wrapper = await openDetail([
        makeMessage('student', '問題'), makeMessage('admin', '回覆'), makeMessage('student', '再問一次')
      ])

      expect(noReply(wrapper).exists()).toBe(true)
    })

    it('只出現在最後一頁', async () => {
      // 21 則，最後一則是學員的留言：最後一頁（第 2 頁）顯示，第 1 頁不顯示
      const wrapper = await openDetail(studentMessages(21))
      expect(paginator(wrapper).props('first')).toBe(20)
      expect(noReply(wrapper).exists()).toBe(true)

      await paginator(wrapper).vm.$emit('page', { page: 0, first: 0, rows: 20 })
      await flushPromises()
      expect(noReply(wrapper).exists()).toBe(false)
    })
  })

  describe('留言輸入區', () => {
    it('輸入框上限 500 字並顯示字數；沒有內容或只有空白時送出鈕停用', async () => {
      const wrapper = await openDetail()

      expect(input(wrapper).attributes('maxlength')).toBe('500')
      expect(wrapper.find('.char-count').text()).toBe('0 / 500')
      expect(sendBtn(wrapper).attributes('disabled')).toBeDefined()

      await input(wrapper).setValue('   ')
      expect(sendBtn(wrapper).attributes('disabled')).toBeDefined()

      await input(wrapper).setValue('再說明一下')
      expect(wrapper.find('.char-count').text()).toBe('5 / 500')
      expect(sendBtn(wrapper).attributes('disabled')).toBeUndefined()
    })

    it('送出時呼叫 4.7（帶 student_id 與去除空白的內容），成功後清空輸入框、重新取得對話、不跳提示也不關閉視窗', async () => {
      const wrapper = await openDetail()

      await sendMessage(wrapper, '  還是黑畫面  ')

      expect(mockPost).toHaveBeenCalledTimes(1)
      expect(mockPost).toHaveBeenCalledWith(MESSAGES_URL, { student_id: 'Y123456789', content: '還是黑畫面' })
      // 開啟一次 + 送出後重新取得一次
      expect(mockGet).toHaveBeenCalledTimes(2)
      expect(bubbleTexts(wrapper)).toEqual(['影片黑畫面', '還是黑畫面'])
      expect(bubbles(wrapper)[1]!.attributes('data-role')).toBe('user')
      expect((input(wrapper).element as HTMLTextAreaElement).value).toBe('')
      expect(mockToastAdd).not.toHaveBeenCalled()
      expect(wrapper.emitted('update:visible')).toBeUndefined()
    })

    it('處理狀態改用 4.7 回應的 status_label（結案後留言回到處理中）', async () => {
      const wrapper = await openDetail(
        [makeMessage('student', '問題'), makeMessage('admin', '已修正')],
        { status: 2, status_label: '修正結案' }
      )
      expect(statusText(wrapper)).toBe('修正結案')

      await sendMessage(wrapper, '還是黑畫面')

      expect(statusText(wrapper)).toBe('處理中')
    })

    it('客服還沒回覆時可以連續送出多則留言，「客服尚未回覆」仍在最後', async () => {
      const wrapper = await openDetail()

      await sendMessage(wrapper, '第一則')
      await sendMessage(wrapper, '第二則')

      expect(bubbleTexts(wrapper)).toEqual(['影片黑畫面', '第一則', '第二則'])
      expect(noReply(wrapper).exists()).toBe(true)
    })

    it('Enter 送出；Shift+Enter 換行不送出；中文選字中的 Enter 不送出', async () => {
      const wrapper = await openDetail()
      await input(wrapper).setValue('用 Enter 送出')

      await input(wrapper).trigger('keydown', { key: 'Enter', shiftKey: true })
      await input(wrapper).trigger('keydown', { key: 'Enter', isComposing: true })
      await input(wrapper).trigger('keydown', { key: 'Enter', keyCode: 229 })
      await flushPromises()
      expect(mockPost).not.toHaveBeenCalled()

      await input(wrapper).trigger('keydown', { key: 'Enter' })
      await flushPromises()
      expect(mockPost).toHaveBeenCalledTimes(1)
      expect(bubbleTexts(wrapper)).toEqual(['影片黑畫面', '用 Enter 送出'])
    })

    it('送出中鎖住輸入框、送出鈕與視窗關閉，完成後解除', async () => {
      const wrapper = await openDetail()
      let finish!: (value: unknown) => void
      mockPost.mockReturnValue(new Promise((resolve) => { finish = resolve }))

      await input(wrapper).setValue('再說明')
      await sendBtn(wrapper).trigger('click')
      await flushPromises()

      expect(input(wrapper).attributes('disabled')).toBeDefined()
      expect(sendBtn(wrapper).attributes('disabled')).toBeDefined()
      expect(wrapper.findComponent(DialogStub).props('closable')).toBe(false)
      expect(wrapper.findComponent(DialogStub).props('closeOnEscape')).toBe(false)
      // 送出中再按 Enter 不會重複送出
      await input(wrapper).trigger('keydown', { key: 'Enter' })
      expect(mockPost).toHaveBeenCalledTimes(1)

      thread.push(makeMessage('student', '再說明', 2))
      finish({
        data: {
          success: true, message: '留言已送出',
          data: { id: 2, report_id: 1, status: 0, status_label: '處理中', created_at: '2026-11-27 10:37:10' }
        }
      })
      await flushPromises()

      expect(bubbles(wrapper)).toHaveLength(2)
      expect(input(wrapper).attributes('disabled')).toBeUndefined()
      expect(wrapper.findComponent(DialogStub).props('closable')).toBe(true)
    })

    it('送出失敗時保留輸入內容、不重新取得對話、狀態不變，只跳固定文案（不顯示後端原始訊息）', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => { })
      const wrapper = await openDetail([makeMessage('student', '問題')], { status: 1, status_label: '未修正結案' })
      mockPost.mockRejectedValue({ response: { status: 500, data: { message: 'SQLSTATE raw text' } } })

      await sendMessage(wrapper, '這則會失敗')

      expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
        severity: 'error', summary: '送出失敗', detail: '送出失敗，請稍後再試。'
      }))
      expect(JSON.stringify(mockToastAdd.mock.calls)).not.toContain('SQLSTATE')
      expect((input(wrapper).element as HTMLTextAreaElement).value).toBe('這則會失敗')
      expect(mockGet).toHaveBeenCalledTimes(1)
      expect(bubbles(wrapper)).toHaveLength(1)
      expect(statusText(wrapper)).toBe('未修正結案')
      expect(sendBtn(wrapper).attributes('disabled')).toBeUndefined()
      vi.restoreAllMocks()
    })

    it('4.7 回 422 時，提示顯示後端 errors.content 的第一則訊息，並保留輸入內容', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => { })
      const wrapper = await openDetail()
      mockPost.mockRejectedValue({
        response: { status: 422, data: { success: false, errors: { content: ['內容包含不允許的字元或語法'] } } }
      })

      await sendMessage(wrapper, '<script>alert(1)</script>')

      expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({
        severity: 'error', summary: '送出失敗', detail: '內容包含不允許的字元或語法'
      }))
      expect((input(wrapper).element as HTMLTextAreaElement).value).toBe('<script>alert(1)</script>')
      vi.restoreAllMocks()
    })

    it('4.7 回 422 但沒有 errors.content 時，沿用固定文案', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => { })
      const wrapper = await openDetail()
      mockPost.mockRejectedValue({ response: { status: 422, data: { success: false, message: '資料驗證失敗' } } })

      await sendMessage(wrapper, '內容')

      expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({ detail: '送出失敗，請稍後再試。' }))
      vi.restoreAllMocks()
    })

    it('留言已送出、但重新取得對話失敗時：輸入框已清空，提示留言已送出，不當成送出失敗', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => { })
      const wrapper = await openDetail()
      mockGet.mockRejectedValue(new Error('network'))

      await sendMessage(wrapper, '這則有送出')

      expect(mockPost).toHaveBeenCalledTimes(1)
      expect((input(wrapper).element as HTMLTextAreaElement).value).toBe('')
      expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', summary: '留言已送出' }))
      expect(mockToastAdd).not.toHaveBeenCalledWith(expect.objectContaining({ summary: '送出失敗' }))
      expect(statusText(wrapper)).toBe('處理中')
      vi.restoreAllMocks()
    })

    it('關閉後重新開啟：重新載入對話，未送出的文字被丟掉，處理狀態回到列表那一筆的狀態', async () => {
      const wrapper = await openDetail([makeMessage('student', '問題')], { status: 1, status_label: '未修正結案' })
      await sendMessage(wrapper, '已送出的留言')
      expect(statusText(wrapper)).toBe('處理中')
      await input(wrapper).setValue('寫到一半')

      await wrapper.setProps({ visible: false })
      await wrapper.setProps({ visible: true })
      await flushPromises()

      // 開啟、送出後重新取得、再次開啟
      expect(mockGet).toHaveBeenCalledTimes(3)
      expect(bubbleTexts(wrapper)).toEqual(['問題', '已送出的留言'])
      expect((input(wrapper).element as HTMLTextAreaElement).value).toBe('')
      expect(statusText(wrapper)).toBe('未修正結案')
    })
  })

  describe('通知列表（messaged）', () => {
    it('這次開啟期間送出過留言，關閉視窗時發出 messaged 一次', async () => {
      const wrapper = await openDetail()
      await sendMessage(wrapper, '第一則')
      await sendMessage(wrapper, '第二則')
      expect(wrapper.emitted('messaged')).toBeUndefined()

      await wrapper.setProps({ visible: false })

      expect(wrapper.emitted('messaged')).toHaveLength(1)
    })

    it('沒有送出過留言就關閉，不發出 messaged', async () => {
      const wrapper = await openDetail()

      await wrapper.setProps({ visible: false })

      expect(wrapper.emitted('messaged')).toBeUndefined()
    })

    it('送出失敗不算送出過留言', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => { })
      const wrapper = await openDetail()
      mockPost.mockRejectedValue(new Error('network'))
      await sendMessage(wrapper, '失敗')

      await wrapper.setProps({ visible: false })

      expect(wrapper.emitted('messaged')).toBeUndefined()
      vi.restoreAllMocks()
    })

    it('送出中視窗被重新開啟時，舊請求的結果不覆蓋新的畫面，但仍通知列表', async () => {
      const wrapper = await openDetail([makeMessage('student', '問題')], { status: 1, status_label: '未修正結案' })
      let finish!: (value: unknown) => void
      mockPost.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
      await input(wrapper).setValue('舊的留言')
      await sendBtn(wrapper).trigger('click')

      // 由外部關閉再重新開啟（UI 的關閉鈕在送出中已鎖住）
      await wrapper.setProps({ visible: false })
      await wrapper.setProps({ visible: true })
      await flushPromises()
      await input(wrapper).setValue('新的草稿')
      const getCalls = mockGet.mock.calls.length

      finish({
        data: {
          success: true, message: '留言已送出',
          data: { id: 2, report_id: 1, status: 0, status_label: '處理中', created_at: '2026-11-27 10:37:10' }
        }
      })
      await flushPromises()

      expect((input(wrapper).element as HTMLTextAreaElement).value).toBe('新的草稿')
      expect(statusText(wrapper)).toBe('未修正結案')
      expect(mockGet.mock.calls.length).toBe(getCalls)
      expect(sendBtn(wrapper).attributes('disabled')).toBeUndefined()
      expect(wrapper.emitted('messaged')).toHaveLength(1)
    })

    it('送出中視窗被重新開啟、舊請求失敗時，不在新的畫面跳錯誤提示', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => { })
      const wrapper = await openDetail()
      let fail!: (reason: unknown) => void
      mockPost.mockReturnValueOnce(new Promise((_, reject) => { fail = reject }))
      await input(wrapper).setValue('舊的留言')
      await sendBtn(wrapper).trigger('click')

      await wrapper.setProps({ visible: false })
      await wrapper.setProps({ visible: true })
      await flushPromises()

      fail(new Error('network'))
      await flushPromises()

      expect(mockToastAdd).not.toHaveBeenCalled()
      expect(wrapper.emitted('messaged')).toBeUndefined()
      vi.restoreAllMocks()
    })

    it('重新開啟後重新計算：上一次送出過的不會讓下一次關閉又通知', async () => {
      const wrapper = await openDetail()
      await sendMessage(wrapper, '留言')
      await wrapper.setProps({ visible: false })
      await wrapper.setProps({ visible: true })
      await flushPromises()

      await wrapper.setProps({ visible: false })

      expect(wrapper.emitted('messaged')).toHaveLength(1)
    })
  })

  describe('分頁', () => {
    it('開啟時第一頁：每頁 20 則、可選 20／50／100，總數取自 4.6 的 total', async () => {
      const wrapper = await openDetail([makeMessage('student', '問題'), makeMessage('admin', '回覆')])

      expect(paginator(wrapper).props()).toMatchObject({ first: 0, rows: 20, totalRecords: 2 })
      expect(paginator(wrapper).attributes('rows-per-page-options')).toBe('20,50,100')
    })

    it('只有一頁時只呼叫一次 4.6', async () => {
      await openDetail(studentMessages(20))

      expect(mockGet).toHaveBeenCalledTimes(1)
    })

    it('超過一頁時先取第 1 頁得知 last_page，再取最後一頁，停在最新的留言', async () => {
      const wrapper = await openDetail(studentMessages(45))

      expect(mockGet).toHaveBeenCalledTimes(2)
      expect(mockGet).toHaveBeenNthCalledWith(1, MESSAGES_URL, { params: { student_id: 'Y123456789', page: 1, per_page: 20 } })
      expect(mockGet).toHaveBeenNthCalledWith(2, MESSAGES_URL, { params: { student_id: 'Y123456789', page: 3, per_page: 20 } })
      expect(paginator(wrapper).props()).toMatchObject({ first: 40, rows: 20, totalRecords: 45 })
      expect(bubbleTexts(wrapper)).toEqual(['留言41', '留言42', '留言43', '留言44', '留言45'])
    })

    it('換頁時向後端取得該頁（page 由 first 換算），而不是在前端切', async () => {
      const wrapper = await openDetail(studentMessages(45))
      mockGet.mockClear()

      await paginator(wrapper).vm.$emit('page', { page: 0, first: 0, rows: 20 })
      await flushPromises()

      expect(mockGet).toHaveBeenCalledTimes(1)
      expect(mockGet).toHaveBeenCalledWith(MESSAGES_URL, { params: { student_id: 'Y123456789', page: 1, per_page: 20 } })
      expect(bubbles(wrapper)).toHaveLength(20)
      expect(bubbleTexts(wrapper)[0]).toBe('留言1')
      expect(bubbleTexts(wrapper)[19]).toBe('留言20')
      expect(paginator(wrapper).props('first')).toBe(0)
    })

    it('換頁中只有對話區顯示轉圈圖示，上方資訊與輸入區保留', async () => {
      const wrapper = await openDetail(studentMessages(45))
      await input(wrapper).setValue('寫到一半')
      let resolveGet!: (value: unknown) => void
      mockGet.mockReturnValueOnce(new Promise((resolve) => { resolveGet = resolve }))

      await paginator(wrapper).vm.$emit('page', { page: 0, first: 0, rows: 20 })
      await flushPromises()

      expect(wrapper.find('[data-testid="opinion-paging"]').exists()).toBe(true)
      expect(bubbles(wrapper)).toHaveLength(0)
      expect(wrapper.find('[data-testid="opinion-detail-category"]').exists()).toBe(true)
      expect((input(wrapper).element as HTMLTextAreaElement).value).toBe('寫到一半')

      resolveGet({
        data: { success: true, data: { items: thread.slice(0, 20), total: 45, page: 1, per_page: 20, last_page: 3 } }
      })
      await flushPromises()
      expect(wrapper.find('[data-testid="opinion-paging"]').exists()).toBe(false)
      expect(bubbles(wrapper)).toHaveLength(20)
    })

    it('換頁失敗時跳提示、停在原本那一頁，對話與輸入區不變', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => { })
      const wrapper = await openDetail(studentMessages(45))
      mockGet.mockRejectedValueOnce(new Error('network'))

      await paginator(wrapper).vm.$emit('page', { page: 0, first: 0, rows: 20 })
      await flushPromises()

      expect(mockToastAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: '載入失敗' }))
      expect(paginator(wrapper).props('first')).toBe(40)
      expect(bubbleTexts(wrapper)[0]).toBe('留言41')
      expect(wrapper.text()).not.toContain('載入失敗，請稍後再試。')
      expect(input(wrapper).exists()).toBe(true)
      vi.restoreAllMocks()
    })

    it('切換每頁筆數時，停在原本第一則留言所在的那一頁', async () => {
      const wrapper = await openDetail(studentMessages(45)) // 每頁 20 則，目前在第 3 頁（first = 40）
      mockGet.mockClear()

      await paginator(wrapper).vm.$emit('page', { page: 0, first: 0, rows: 50 })
      await flushPromises()

      expect(mockGet).toHaveBeenCalledWith(MESSAGES_URL, { params: { student_id: 'Y123456789', page: 1, per_page: 50 } })
      expect(paginator(wrapper).props()).toMatchObject({ first: 0, rows: 50, totalRecords: 45 })
      expect(bubbles(wrapper)).toHaveLength(45)
    })

    it('送出留言後重新取得並跳到最後一頁，即使送出前停在第一頁', async () => {
      const wrapper = await openDetail(studentMessages(20)) // 剛好一頁
      expect(paginator(wrapper).props('first')).toBe(0)

      await sendMessage(wrapper, '第 21 則')

      expect(paginator(wrapper).props()).toMatchObject({ first: 20, rows: 20, totalRecords: 21 })
      expect(bubbleTexts(wrapper)).toEqual(['第 21 則'])

      await paginator(wrapper).vm.$emit('page', { page: 0, first: 0, rows: 20 })
      await flushPromises()
      expect(paginator(wrapper).props('first')).toBe(0)
      await sendMessage(wrapper, '第 22 則')
      expect(paginator(wrapper).props('first')).toBe(20)
      expect(bubbleTexts(wrapper)).toEqual(['第 21 則', '第 22 則'])
    })

    it('開啟與送出後捲到對話區底部；手動換頁後捲到頁頂', async () => {
      const wrapper = await openDetail(studentMessages(45))
      const chat = wrapper.find('[data-testid="opinion-chat-area"]').element as HTMLElement
      // jsdom 沒有版面，讓 scrollTop 變成一般屬性才能驗證
      Object.defineProperty(chat, 'scrollTop', { value: 0, writable: true })
      Object.defineProperty(chat, 'scrollHeight', { value: 500, configurable: true })

      await sendMessage(wrapper, '留言')
      expect(chat.scrollTop).toBe(500)

      await paginator(wrapper).vm.$emit('page', { page: 0, first: 0, rows: 20 })
      await flushPromises()
      expect(chat.scrollTop).toBe(0)
    })
  })
})

describe('問題分類顯示工具', () => {
  it('大類圖示依英文代碼對應，不認得的代碼用通用圖示', () => {
    expect(categoryIcon('video')).toBe('pi pi-video')
    expect(categoryIcon('material')).toBe('pi pi-file')
    expect(categoryIcon('something_new')).toBe('pi pi-tag')
  })

  it('「大類 › 細項」的組合：兩者都有、只有大類、都沒有', () => {
    expect(categoryPathLabel({ feedback_category_name: '影片問題', feedback_subcategory_name: '黑畫面' })).toBe('影片問題 › 黑畫面')
    expect(categoryPathLabel({ feedback_category_name: '影片問題' })).toBe('影片問題')
    expect(categoryPathLabel({})).toBe('未分類')
  })
})
