import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, inject, provide, type PropType } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import AnnouncementsDialog from '~/components/shell/AnnouncementsDialog.vue'
import { useUiStore } from '~/stores/ui'

// === 依賴的模擬 ===
const { api, cache } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn() },
  cache: { isRead: vi.fn(), markAsRead: vi.fn(), loadReadStatus: vi.fn() },
}))
vi.mock('~/composables/useBackendApi', () => ({ useBackendApi: () => api }))
vi.mock('~/composables/useAnnouncementCache', () => ({ useAnnouncementCache: () => cache }))

// 目前路由由測試控制（只替換 useRoute，不替換 useRouter）
mockNuxtImport('useRoute', async () => {
  const { reactive } = await import('vue')
  const state = reactive({ path: '/myCourses', fullPath: '/myCourses', params: {}, query: {} })
  return () => state
})

// === PrimeVue 元件替身：保留「是否顯示、哪個面板展開」等可觀察的結構 ===
const DialogStub = defineComponent({
  name: 'Dialog',
  props: {
    visible: Boolean,
    header: String,
    modal: Boolean,
    dismissableMask: Boolean,
    blockScroll: Boolean,
  },
  emits: ['update:visible'],
  setup(props, { slots }) {
    return () =>
      props.visible
        ? h('div', { 'data-testid': 'dialog-stub', 'data-header': props.header }, slots.default?.())
        : null
  },
})

type AccordionCtx = { isActive: (v: string) => boolean; toggle: (v: string) => void }
const AccordionStub = defineComponent({
  name: 'Accordion',
  props: { value: { type: [String, Array] as PropType<string | string[]>, default: undefined }, multiple: Boolean },
  emits: ['update:value'],
  setup(props, { slots, emit }) {
    const list = () => (Array.isArray(props.value) ? props.value : props.value ? [props.value] : [])
    provide('acc-ctx', {
      isActive: (v: string) => list().includes(v),
      toggle: (v: string) => {
        const next = list().includes(v) ? list().filter((x) => x !== v) : [...list(), v]
        emit('update:value', props.multiple ? next : (next[0] ?? undefined))
      },
    } satisfies AccordionCtx)
    return () => h('div', { 'data-testid': 'accordion-stub' }, slots.default?.())
  },
})
const AccordionPanelStub = defineComponent({
  name: 'AccordionPanel',
  props: { value: { type: String, required: true } },
  setup(props, { slots }) {
    provide('panel-value', props.value)
    const ctx = inject<AccordionCtx>('acc-ctx')!
    return () =>
      h(
        'div',
        { 'data-panel-value': props.value, 'data-expanded': String(ctx.isActive(props.value)) },
        slots.default?.(),
      )
  },
})
const AccordionHeaderStub = defineComponent({
  name: 'AccordionHeader',
  setup(_p, { slots }) {
    const ctx = inject<AccordionCtx>('acc-ctx')!
    const value = inject<string>('panel-value')!
    return () => h('button', { 'data-role': 'panel-header', onClick: () => ctx.toggle(value) }, slots.default?.())
  },
})
// 與 PrimeVue 相同：內容一律在 DOM 中，是否展開由面板的 data-expanded 表示
const AccordionContentStub = defineComponent({
  name: 'AccordionContent',
  setup(_p, { slots }) {
    return () => h('div', { 'data-role': 'panel-content' }, slots.default?.())
  },
})
const PaginatorStub = defineComponent({
  name: 'Paginator',
  props: { first: Number, rows: Number, totalRecords: Number, rowsPerPageOptions: Array },
  emits: ['page', 'update:first'],
  setup(props) {
    return () =>
      h('div', {
        'data-testid': 'paginator-stub',
        'data-rows': String(props.rows),
        'data-total': String(props.totalRecords),
      })
  },
})
const ProgressSpinnerStub = defineComponent({
  name: 'ProgressSpinner',
  setup: () => () => h('div', { 'data-testid': 'spinner-stub' }),
})

const stubs = {
  Dialog: DialogStub,
  Accordion: AccordionStub,
  AccordionPanel: AccordionPanelStub,
  AccordionHeader: AccordionHeaderStub,
  AccordionContent: AccordionContentStub,
  Paginator: PaginatorStub,
  ProgressSpinner: ProgressSpinnerStub,
}

// === 測試資料 ===
const item = (id: number, over: Record<string, unknown> = {}) => ({
  id,
  category: 1,
  category_name: '一般公告',
  title: `公告${id}`,
  content: `內容${id}`,
  is_top: 0,
  published_at: '2026-10-01 10:00:00',
  ...over,
})

interface Fixture {
  categories?: Array<{ id: number; name: string; sort: number }>
  pinned?: ReturnType<typeof item>[]
  general?: ReturnType<typeof item>[]
}

/** 依 payload 區分置頂 (isTop: 1) 與一般 (isTop: 0) 公告列表 */
const setupApi = ({ categories = [], pinned = [], general = [] }: Fixture = {}) => {
  api.get.mockImplementation(async (url: string) => {
    if (url === '/announcements/categories') {
      return { data: { success: true, message: '', data: categories } }
    }
    throw new Error(`unexpected GET ${url}`)
  })
  api.post.mockImplementation(async (url: string, payload: { isTop: number; page?: number; per_page: number }) => {
    if (url !== '/announcements/list') throw new Error(`unexpected POST ${url}`)
    if (payload.isTop === 1) {
      return {
        data: {
          success: true,
          message: '',
          data: { list: pinned, pagination: { current_page: 1, per_page: 100, total: pinned.length, last_page: 1 } },
        },
      }
    }
    return {
      data: {
        success: true,
        message: '',
        data: {
          list: general,
          pagination: { current_page: payload.page ?? 1, per_page: payload.per_page, total: general.length, last_page: 1 },
        },
      },
    }
  })
}

const CATEGORIES = [
  { id: 3, name: '課程異動', sort: 2 },
  { id: 2, name: '系統維護', sort: 1 },
]

/** 最近一次一般公告 (isTop: 0) 的請求內容 */
const lastGeneralPayload = () => {
  const calls = api.post.mock.calls.filter((c) => (c[1] as { isTop: number }).isTop === 0)
  return calls.at(-1)?.[1] as Record<string, unknown>
}

describe('AnnouncementsDialog', () => {
  let wrapper: VueWrapper | undefined
  let ui: ReturnType<typeof useUiStore>
  const errorHandler = vi.fn()

  const mountDialog = async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    ui = useUiStore()
    wrapper = mount(AnnouncementsDialog, {
      attachTo: document.body,
      global: { plugins: [pinia], stubs, config: { errorHandler } },
    })
    await flushPromises()
    return wrapper
  }

  const openDialog = async () => {
    ui.openDialog('announcements')
    await flushPromises()
  }

  beforeEach(() => {
    api.get.mockReset()
    api.post.mockReset()
    cache.isRead.mockReset().mockReturnValue(false)
    cache.markAsRead.mockReset()
    cache.loadReadStatus.mockReset()
    errorHandler.mockReset()
    setupApi()
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    document.body.innerHTML = ''
  })

  it('activeDialog 為 null 時沒有發出任何 API 請求，也沒有顯示內容', async () => {
    const w = await mountDialog()
    expect(ui.activeDialog).toBeNull()
    expect(api.get).not.toHaveBeenCalled()
    expect(api.post).not.toHaveBeenCalled()
    expect(w.find('[data-testid="announcements-dialog"]').exists()).toBe(false)
  })

  it('開啟其他彈窗（notifications）時也不發出請求', async () => {
    await mountDialog()
    ui.openDialog('notifications')
    await flushPromises()
    expect(api.get).not.toHaveBeenCalled()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('activeDialog 設為 announcements 後顯示彈窗，並請求分類與列表', async () => {
    setupApi({ categories: CATEGORIES, general: [item(10)] })
    const w = await mountDialog()
    await openDialog()

    expect(w.find('[data-testid="announcements-dialog"]').exists()).toBe(true)
    expect(w.findComponent(DialogStub).props('header')).toBe('學員公告')
    expect(w.findComponent(DialogStub).props('visible')).toBe(true)
    expect(api.get).toHaveBeenCalledWith('/announcements/categories')
    expect(api.post).toHaveBeenCalledWith('/announcements/list', expect.objectContaining({ isTop: 1 }))
    expect(api.post).toHaveBeenCalledWith(
      '/announcements/list',
      expect.objectContaining({ isTop: 0, page: 1, per_page: 20 }),
    )
  })

  it('分類按鈕數量為分類數 + 1，第一個是「全部公告」且有 active，依 sort 排序', async () => {
    setupApi({ categories: CATEGORIES, general: [item(10)] })
    const w = await mountDialog()
    await openDialog()

    const buttons = w.findAll('[data-testid="ann-category"]')
    expect(buttons).toHaveLength(CATEGORIES.length + 1)
    expect(buttons[0]!.text()).toBe('全部公告')
    expect(buttons[0]!.classes()).toContain('active')
    expect(buttons[1]!.text()).toBe('系統維護')
    expect(buttons[2]!.text()).toBe('課程異動')
    expect(buttons[1]!.classes()).not.toContain('active')
    expect(buttons[2]!.classes()).not.toContain('active')
  })

  it('沒有任何分類時只有「全部公告」一個按鈕', async () => {
    setupApi({ categories: [], general: [item(10)] })
    const w = await mountDialog()
    await openDialog()
    const buttons = w.findAll('[data-testid="ann-category"]')
    expect(buttons).toHaveLength(1)
    expect(buttons[0]!.text()).toBe('全部公告')
  })

  it('有置頂公告時渲染 ann-pinned，沒有時不渲染（對照）', async () => {
    setupApi({ pinned: [item(1, { is_top: 1, title: '置頂公告' })], general: [item(10)] })
    let w = await mountDialog()
    await openDialog()
    expect(w.find('[data-testid="ann-pinned"]').exists()).toBe(true)
    expect(w.find('[data-testid="ann-pinned"]').text()).toContain('置頂公告')
    expect(w.find('[data-testid="ann-general"]').exists()).toBe(true)
    wrapper?.unmount()

    setupApi({ pinned: [], general: [item(10)] })
    w = await mountDialog()
    await openDialog()
    expect(w.find('[data-testid="ann-general"]').exists()).toBe(true)
    expect(w.find('[data-testid="ann-pinned"]').exists()).toBe(false)
  })

  it('置頂與一般都為空時顯示「暫無資料」；有資料時不顯示（對照）', async () => {
    setupApi({ pinned: [], general: [] })
    let w = await mountDialog()
    await openDialog()
    expect(w.find('[data-testid="announcements-dialog"]').text()).toContain('暫無資料')
    wrapper?.unmount()

    setupApi({ pinned: [], general: [item(10)] })
    w = await mountDialog()
    await openDialog()
    expect(w.find('[data-testid="announcements-dialog"]').exists()).toBe(true)
    expect(w.find('[data-testid="announcements-dialog"]').text()).not.toContain('暫無資料')
  })

  it('一般公告列出每一筆，並帶有分頁器（每頁 20）', async () => {
    setupApi({ general: [item(10), item(11), item(12)] })
    const w = await mountDialog()
    await openDialog()
    const general = w.find('[data-testid="ann-general"]')
    expect(general.findAll('[data-panel-value]').map((p) => p.attributes('data-panel-value'))).toEqual([
      '10',
      '11',
      '12',
    ])
    const paginator = general.find('[data-testid="paginator-stub"]')
    expect(paginator.exists()).toBe(true)
    expect(paginator.attributes('data-rows')).toBe('20')
    expect(paginator.attributes('data-total')).toBe('3')
  })

  it('點擊某個分類後以該分類編號重新請求列表，且該按鈕變為 active', async () => {
    setupApi({ categories: CATEGORIES, general: [item(10)] })
    const w = await mountDialog()
    await openDialog()
    expect(lastGeneralPayload()).not.toHaveProperty('category')
    const before = api.post.mock.calls.length

    await w.findAll('[data-testid="ann-category"]')[1]!.trigger('click')
    await flushPromises()

    expect(api.post.mock.calls.length).toBeGreaterThan(before)
    expect(lastGeneralPayload()).toMatchObject({ isTop: 0, page: 1, category: 2 })
    const buttons = w.findAll('[data-testid="ann-category"]')
    expect(buttons[1]!.classes()).toContain('active')
    expect(buttons[0]!.classes()).not.toContain('active')
  })

  it('選了分類後再點「全部公告」，請求不帶 category', async () => {
    setupApi({ categories: CATEGORIES, general: [item(10)] })
    const w = await mountDialog()
    await openDialog()
    await w.findAll('[data-testid="ann-category"]')[1]!.trigger('click')
    await flushPromises()
    expect(lastGeneralPayload()).toHaveProperty('category', 2)

    await w.findAll('[data-testid="ann-category"]')[0]!.trigger('click')
    await flushPromises()
    expect(lastGeneralPayload()).not.toHaveProperty('category')
  })

  it('關閉再開啟後分類回到「全部公告」，並以第 1 頁、不帶 category 重新請求', async () => {
    setupApi({ categories: CATEGORIES, general: [item(10)] })
    const w = await mountDialog()
    await openDialog()
    await w.findAll('[data-testid="ann-category"]')[2]!.trigger('click')
    await flushPromises()
    expect(w.findAll('[data-testid="ann-category"]')[2]!.classes()).toContain('active')

    ui.closeDialog()
    await flushPromises()
    expect(w.find('[data-testid="announcements-dialog"]').exists()).toBe(false)
    const callsWhileClosed = api.post.mock.calls.length

    await openDialog()
    expect(api.post.mock.calls.length).toBeGreaterThan(callsWhileClosed)
    const buttons = w.findAll('[data-testid="ann-category"]')
    expect(buttons).toHaveLength(CATEGORIES.length + 1)
    expect(buttons[0]!.classes()).toContain('active')
    expect(buttons[2]!.classes()).not.toContain('active')
    expect(lastGeneralPayload()).toMatchObject({ isTop: 0, page: 1 })
    expect(lastGeneralPayload()).not.toHaveProperty('category')
  })

  it('Dialog 發出 update:visible(false) 時 activeDialog 變為 null', async () => {
    const w = await mountDialog()
    await openDialog()
    expect(ui.activeDialog).toBe('announcements')

    w.findComponent(DialogStub).vm.$emit('update:visible', false)
    await flushPromises()

    expect(ui.activeDialog).toBeNull()
    expect(w.find('[data-testid="announcements-dialog"]').exists()).toBe(false)
  })

  it('展開面板即呼叫 markAsRead(id)；收合不再呼叫；未展開的不受影響', async () => {
    setupApi({ pinned: [item(1, { is_top: 1 })], general: [item(10), item(11)] })
    const w = await mountDialog()
    await openDialog()
    expect(cache.markAsRead).not.toHaveBeenCalled()

    await w.find('[data-panel-value="11"] [data-role="panel-header"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-panel-value="11"]').attributes('data-expanded')).toBe('true')
    expect(cache.markAsRead).toHaveBeenCalledWith(11)
    expect(cache.markAsRead).not.toHaveBeenCalledWith(10)

    await w.find('[data-panel-value="1"] [data-role="panel-header"]').trigger('click')
    await flushPromises()
    expect(cache.markAsRead).toHaveBeenCalledWith(1)
  })

  it('每筆公告依 isRead 顯示「未讀」或「已讀」', async () => {
    cache.isRead.mockImplementation((id: number) => id === 11)
    setupApi({ general: [item(10), item(11)] })
    const w = await mountDialog()
    await openDialog()
    expect(w.find('[data-panel-value="10"]').text()).toContain('未讀')
    expect(w.find('[data-panel-value="10"]').text()).not.toContain('已讀')
    expect(w.find('[data-panel-value="11"]').text()).toContain('已讀')
    expect(w.find('[data-panel-value="11"]').text()).not.toContain('未讀')
  })

  it('開啟時載入已讀狀態', async () => {
    await mountDialog()
    await openDialog()
    expect(cache.loadReadStatus).toHaveBeenCalled()
  })

  it('公告內文維持以 HTML 渲染（現行行為）', async () => {
    setupApi({ general: [item(10, { content: '<strong data-testid="rich">重要</strong>' })] })
    const w = await mountDialog()
    await openDialog()
    expect(w.find('[data-panel-value="10"] [data-testid="rich"]').exists()).toBe(true)
  })

  it('路由變更（fullPath 與 path 改變）不會讓彈窗自己關閉', async () => {
    const w = await mountDialog()
    await openDialog()
    expect(w.find('[data-testid="announcements-dialog"]').exists()).toBe(true)

    const route = useRoute()
    route.fullPath = '/myCourses?foo=1'
    await flushPromises()
    route.path = '/watch-history'
    route.fullPath = '/watch-history'
    await flushPromises()

    expect(ui.activeDialog).toBe('announcements')
    expect(w.find('[data-testid="announcements-dialog"]').exists()).toBe(true)
  })

  describe('請求順序與失敗狀態', () => {
    const listResponse = (list: ReturnType<typeof item>[], page = 1) => ({
      data: {
        success: true,
        message: '',
        data: { list, pagination: { current_page: page, per_page: 20, total: list.length, last_page: 1 } },
      },
    })

    it('快速切換分類 A → B，A 的回應比 B 晚到：畫面顯示 B 的資料', async () => {
      setupApi({ categories: CATEGORIES, general: [item(10, { title: '全部的公告' })] })
      const base = api.post.getMockImplementation()!
      let resolveA!: (v: unknown) => void
      let resolveB!: (v: unknown) => void
      api.post.mockImplementation(async (url: string, payload: Record<string, unknown>) => {
        if (payload.isTop === 0 && payload.category === 2) return new Promise((r) => (resolveA = r))
        if (payload.isTop === 0 && payload.category === 3) return new Promise((r) => (resolveB = r))
        return base(url, payload)
      })
      const w = await mountDialog()
      await openDialog()
      const buttons = w.findAll('[data-testid="ann-category"]')
      await buttons[1]!.trigger('click') // A = 分類 2
      await buttons[2]!.trigger('click') // B = 分類 3
      expect(resolveA).toBeTypeOf('function')
      expect(resolveB).toBeTypeOf('function')

      resolveB(listResponse([item(30, { title: 'B 的公告' })]))
      await flushPromises()
      expect(w.find('[data-testid="ann-general"]').text()).toContain('B 的公告')

      resolveA(listResponse([item(20, { title: 'A 的公告' })]))
      await flushPromises()
      const general = w.find('[data-testid="ann-general"]')
      expect(general.text()).toContain('B 的公告')
      expect(general.text()).not.toContain('A 的公告')
      expect(general.find('[data-panel-value="20"]').exists()).toBe(false)
      expect(w.findAll('[data-testid="ann-category"]')[2]!.classes()).toContain('active')
    })

    it('分類還在載入時關閉彈窗：之後不再發出列表請求（對照：不關閉時會發出）', async () => {
      // 對照組：分類回來後正常發出列表請求
      let resolveCats!: (v: unknown) => void
      setupApi({ categories: CATEGORIES, general: [item(10)] })
      const baseGet = api.get.getMockImplementation()!
      api.get.mockImplementation((url: string) => new Promise((r) => (resolveCats = (v) => r(v ?? baseGet(url)))))
      let w = await mountDialog()
      await openDialog()
      expect(api.post).not.toHaveBeenCalled()
      resolveCats(undefined)
      await flushPromises()
      expect(api.post).toHaveBeenCalledWith('/announcements/list', expect.objectContaining({ isTop: 0 }))
      wrapper?.unmount()

      // 實驗組：分類尚未回來就關閉
      api.post.mockClear()
      api.get.mockImplementation((url: string) => new Promise((r) => (resolveCats = (v) => r(v ?? baseGet(url)))))
      w = await mountDialog()
      await openDialog()
      expect(api.get).toHaveBeenCalled()
      ui.closeDialog()
      await flushPromises()
      resolveCats(undefined)
      await flushPromises()

      expect(api.post).not.toHaveBeenCalled()
      expect(w.find('[data-testid="announcements-dialog"]').exists()).toBe(false)
    })

    /** 一般公告 (isTop: 0) 請求一律失敗，其餘照 fixture */
    const failGeneralRequests = () => {
      const base = api.post.getMockImplementation()!
      api.post.mockImplementation(async (url: string, payload: Record<string, unknown>) => {
        if (payload.isTop === 0) throw new Error('network down')
        return base(url, payload)
      })
    }

    it('一般公告請求失敗、置頂也為空：顯示「暫無資料」，沒有失敗說明與重試按鈕，不拋出未處理的錯誤', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const unhandled = vi.fn()
      process.on('unhandledRejection', unhandled)
      try {
        setupApi({ pinned: [], general: [] })
        failGeneralRequests()
        const w = await mountDialog()
        await openDialog()
        await new Promise((resolve) => setTimeout(resolve, 20))
        await flushPromises()

        // 失敗路徑確實跑過
        expect(errorSpy).toHaveBeenCalled()
        const root = w.find('[data-testid="announcements-dialog"]')
        expect(root.text()).toContain('暫無資料')
        expect(root.text()).not.toContain('公告載入失敗')
        expect(root.text()).not.toContain('重新載入')
        expect(root.findAll('button').some((b) => b.text().includes('重新載入'))).toBe(false)
        expect(errorHandler).not.toHaveBeenCalled()
        expect(unhandled).not.toHaveBeenCalled()
      } finally {
        process.off('unhandledRejection', unhandled)
        errorSpy.mockRestore()
      }
    })

    it('一般公告請求失敗、有置頂公告：ann-pinned 正常顯示，有「目前沒有其他公告。」，沒有重試按鈕', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        setupApi({ pinned: [item(1, { is_top: 1, title: '置頂公告' })], general: [] })
        failGeneralRequests()
        const w = await mountDialog()
        await openDialog()

        expect(errorSpy).toHaveBeenCalled()
        const root = w.find('[data-testid="announcements-dialog"]')
        expect(w.find('[data-testid="ann-pinned"]').exists()).toBe(true)
        expect(w.find('[data-testid="ann-pinned"]').text()).toContain('置頂公告')
        expect(root.text()).toContain('目前沒有其他公告。')
        expect(root.text()).not.toContain('公告載入失敗')
        expect(root.text()).not.toContain('重新載入')
        expect(root.findAll('button').some((b) => b.text().includes('重新載入'))).toBe(false)
      } finally {
        errorSpy.mockRestore()
      }
    })

    it('請求成功時沒有失敗說明、重試按鈕，也沒有「目前沒有其他公告。」（對照組）', async () => {
      setupApi({ pinned: [item(1, { is_top: 1 })], general: [item(10)] })
      const w = await mountDialog()
      await openDialog()
      const text = w.find('[data-testid="announcements-dialog"]').text()
      expect(text).not.toContain('公告載入失敗')
      expect(text).not.toContain('重新載入')
      expect(text).not.toContain('目前沒有其他公告。')
    })
  })

  it('Dialog 沒有收到 dismissableMask 與 blockScroll', async () => {
    const w = await mountDialog()
    await openDialog()
    const dialog = w.findComponent(DialogStub)
    expect(dialog.props('visible')).toBe(true)
    expect([false, undefined]).toContain(dialog.props('dismissableMask'))
    expect([false, undefined]).toContain(dialog.props('blockScroll'))
  })

  describe('鍵盤事件', () => {
    const press = async (target: Element, key: string) => {
      const spy = vi.fn()
      window.addEventListener('keydown', spy)
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
      window.removeEventListener('keydown', spy)
      return spy
    }

    it('內容根元素內的 ArrowUp 不會到達 window（對照：同一事件在彈窗外會到達）', async () => {
      const w = await mountDialog()
      await openDialog()
      const root = w.find('[data-testid="announcements-dialog"]').element

      expect(await press(document.body, 'ArrowUp')).toHaveBeenCalledTimes(1)
      expect(await press(root, 'ArrowUp')).not.toHaveBeenCalled()
      expect(await press(root, ' ')).not.toHaveBeenCalled()
    })

    it('Escape 會到達 window（讓 Dialog 的 closeOnEscape 可運作）', async () => {
      const w = await mountDialog()
      await openDialog()
      const root = w.find('[data-testid="announcements-dialog"]').element
      expect(await press(root, 'Escape')).toHaveBeenCalledTimes(1)
    })
  })
})
