import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, inject, provide, type PropType } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import NotificationsDialog from '~/components/shell/NotificationsDialog.vue'
import { useUiStore } from '~/stores/ui'

interface Notif {
  id: number
  title: string
  body: string
  created_at: string
}

// === 通知暫存的模擬：與真實 composable 一樣是共享的 ref ===
const store = await vi.hoisted(async () => {
  const { ref, reactive } = await import('vue')
  const self = {
    notifications: ref<unknown[]>([]),
    isSyncing: ref(false),
    totalRecords: ref(0),
    readMap: reactive<Record<number, boolean>>({}),
    /** 下一次 fetchNotifications 要載入的資料 */
    nextList: [] as unknown[],
    isRead: vi.fn((id: number) => !!self.readMap[id]),
    markAsRead: vi.fn((id: number) => {
      self.readMap[id] = true
    }),
    loadReadStatus: vi.fn(),
    fetchNotifications: vi.fn(async (_page?: number, _rows?: number) => {
      self.notifications.value = [...self.nextList]
      self.totalRecords.value = self.nextList.length
    }),
  }
  return self
})
vi.mock('~/composables/useNotificationCache', () => ({
  useNotificationCache: () => ({
    notifications: store.notifications,
    isSyncing: store.isSyncing,
    totalRecords: store.totalRecords,
    isRead: store.isRead,
    markAsRead: store.markAsRead,
    loadReadStatus: store.loadReadStatus,
    fetchNotifications: store.fetchNotifications,
  }),
}))
// 後端 API 一律模擬，避免真的發請求
const { api } = vi.hoisted(() => ({ api: { get: vi.fn(), post: vi.fn() } }))
vi.mock('~/composables/useBackendApi', () => ({ useBackendApi: () => api }))

// 目前路由由測試控制（只替換 useRoute，不替換 useRouter）
mockNuxtImport('useRoute', async () => {
  const { reactive } = await import('vue')
  const state = reactive({ path: '/myCourses', fullPath: '/myCourses', params: {}, query: {} })
  return () => state
})

// === PrimeVue 元件替身 ===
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
  setup(props, { emit }) {
    return () =>
      h('button', {
        'data-testid': 'paginator-stub',
        'data-rows': String(props.rows),
        onClick: () => emit('page', { first: 20, rows: props.rows, page: 1 }),
      })
  },
})
const TagStub = defineComponent({
  name: 'Tag',
  props: { value: String, severity: String },
  setup(props, { slots }) {
    return () => h('span', { 'data-role': 'tag', 'data-severity': props.severity }, slots.default?.() ?? props.value)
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
  Tag: TagStub,
  ProgressSpinner: ProgressSpinnerStub,
}

const notif = (id: number, over: Partial<Notif> = {}) => ({
  id,
  title: `通知${id}`,
  body: `內文${id}`,
  status: 'success',
  error_code: 0,
  message: '',
  azure_status: 0,
  created_at: '2026-10-01 10:00:00',
  ...over,
})

const panelExpanded = (w: VueWrapper, id: number | string) =>
  w.find(`[data-panel-value="${id}"]`).attributes('data-expanded')

describe('NotificationsDialog', () => {
  let wrapper: VueWrapper | undefined
  let ui: ReturnType<typeof useUiStore>
  const errorHandler = vi.fn()

  const mountDialog = async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    ui = useUiStore()
    wrapper = mount(NotificationsDialog, {
      attachTo: document.body,
      global: { plugins: [pinia], stubs, config: { errorHandler } },
    })
    await flushPromises()
    return wrapper
  }

  /** 開啟彈窗；targetId 對應 ?dialogId=… */
  const openDialog = async (targetId?: string) => {
    ui.openDialog('notifications', targetId)
    await flushPromises()
  }

  const setList = (list: unknown[]) => {
    store.nextList = list
  }

  beforeEach(() => {
    store.notifications.value = []
    store.totalRecords.value = 0
    store.isSyncing.value = false
    for (const k of Object.keys(store.readMap)) store.readMap[Number(k)] = false
    store.nextList = []
    store.isRead.mockClear()
    store.markAsRead.mockClear()
    store.loadReadStatus.mockClear()
    store.fetchNotifications.mockClear()
    api.get.mockReset()
    api.post.mockReset()
    errorHandler.mockReset()
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    document.body.innerHTML = ''
  })

  it('彈窗未開啟時不載入通知，也沒有內容', async () => {
    const w = await mountDialog()
    expect(store.loadReadStatus).not.toHaveBeenCalled()
    expect(store.fetchNotifications).not.toHaveBeenCalled()
    expect(w.find('[data-testid="notifications-dialog"]').exists()).toBe(false)
  })

  it('開啟時呼叫 loadReadStatus 與 fetchNotifications(1, 20)，標題為「推播通知」', async () => {
    setList([notif(1)])
    const w = await mountDialog()
    await openDialog()
    expect(w.find('[data-testid="notifications-dialog"]').exists()).toBe(true)
    expect(w.findComponent(DialogStub).props('header')).toBe('推播通知')
    expect(store.loadReadStatus).toHaveBeenCalledTimes(1)
    expect(store.fetchNotifications).toHaveBeenCalledWith(1, 20)
  })

  it('關閉再開啟時重新載入', async () => {
    setList([notif(1)])
    await mountDialog()
    await openDialog()
    expect(store.fetchNotifications).toHaveBeenCalledTimes(1)

    ui.closeDialog()
    await flushPromises()
    await openDialog()
    expect(store.fetchNotifications).toHaveBeenCalledTimes(2)
    expect(store.loadReadStatus).toHaveBeenCalledTimes(2)
  })

  it('列表為空時顯示「暫無推播通知」；有資料時不顯示（對照）', async () => {
    setList([])
    let w = await mountDialog()
    await openDialog()
    expect(w.find('[data-testid="notifications-dialog"]').text()).toContain('暫無推播通知')
    wrapper?.unmount()

    setList([notif(1)])
    w = await mountDialog()
    await openDialog()
    expect(w.find('[data-testid="notifications-dialog"]').exists()).toBe(true)
    expect(w.find('[data-testid="notifications-dialog"]').text()).not.toContain('暫無推播通知')
    expect(w.find('[data-panel-value="1"]').exists()).toBe(true)
  })

  it('每筆通知一個面板（value 為編號字串），標題列依 isRead 顯示「未讀」或「已讀」', async () => {
    store.readMap[2] = true
    setList([notif(1), notif(2)])
    const w = await mountDialog()
    await openDialog()
    expect(w.findAll('[data-panel-value]').map((p) => p.attributes('data-panel-value'))).toEqual(['1', '2'])
    expect(w.find('[data-panel-value="1"]').text()).toContain('未讀')
    expect(w.find('[data-panel-value="1"]').text()).toContain('通知1')
    expect(w.find('[data-panel-value="2"]').text()).toContain('已讀')
    expect(w.find('[data-panel-value="2"]').text()).not.toContain('未讀')
  })

  it('面板內容顯示 created_at 與 body', async () => {
    setList([notif(1, { created_at: '2026-09-30 08:15:00', body: '第一行\n第二行' })])
    const w = await mountDialog()
    await openDialog()
    const content = w.find('[data-panel-value="1"] [data-role="panel-content"]')
    expect(content.text()).toContain('2026-09-30 08:15:00')
    expect(content.text()).toContain('第一行')
    expect(content.text()).toContain('第二行')
  })

  it('body 含 <b>x</b> 時以文字顯示，不被當成 HTML', async () => {
    setList([notif(1, { body: '請看 <b>x</b>' })])
    const w = await mountDialog()
    await openDialog()
    const content = w.find('[data-panel-value="1"] [data-role="panel-content"]')
    expect(content.text()).toContain('<b>x</b>')
    expect(content.find('b').exists()).toBe(false)
    expect(w.find('[data-testid="notifications-dialog"] b').exists()).toBe(false)
  })

  it('點擊面板標題展開該面板並對它呼叫 markAsRead，其他面板不受影響', async () => {
    setList([notif(1), notif(2)])
    const w = await mountDialog()
    await openDialog()
    expect(store.markAsRead).not.toHaveBeenCalled()

    await w.find('[data-panel-value="2"] [data-role="panel-header"]').trigger('click')
    await flushPromises()

    expect(panelExpanded(w, 2)).toBe('true')
    expect(panelExpanded(w, 1)).toBe('false')
    expect(store.markAsRead).toHaveBeenCalledWith(2)
    expect(store.markAsRead).not.toHaveBeenCalledWith(1)
  })

  it('有未讀通知時沒有「本頁未讀」文字，notif-mark-all 仍存在且可按', async () => {
    setList([notif(1), notif(2)])
    const w = await mountDialog()
    await openDialog()
    expect(w.find('[data-panel-value="1"]').text()).toContain('未讀')

    const root = w.find('[data-testid="notifications-dialog"]')
    expect(root.text()).not.toContain('本頁未讀')
    const button = root.find('[data-testid="notif-mark-all"]')
    expect(button.exists()).toBe(true)
    expect(button.text()).toContain('全部標為已讀')
    expect(button.attributes('disabled')).toBeUndefined()
  })

  it('Dialog 沒有收到 dismissableMask 與 blockScroll', async () => {
    setList([notif(1)])
    const w = await mountDialog()
    await openDialog()
    const dialog = w.findComponent(DialogStub)
    expect(dialog.props('visible')).toBe(true)
    expect([false, undefined]).toContain(dialog.props('dismissableMask'))
    expect([false, undefined]).toContain(dialog.props('blockScroll'))
  })

  describe('全部標為已讀', () => {
    it('三筆中兩筆未讀：點擊 notif-mark-all，每個未讀編號恰好呼叫一次 markAsRead', async () => {
      store.readMap[3] = true
      setList([notif(1), notif(2), notif(3)])
      const w = await mountDialog()
      await openDialog()

      const button = w.find('[data-testid="notif-mark-all"]')
      expect(button.exists()).toBe(true)
      expect(button.attributes('disabled')).toBeUndefined()
      await button.trigger('click')
      await flushPromises()

      const ids = store.markAsRead.mock.calls.map((c) => c[0])
      expect(ids.filter((id) => id === 1)).toHaveLength(1)
      expect(ids.filter((id) => id === 2)).toHaveLength(1)
      // 已讀的那筆可呼叫（markAsRead 本身會略過）也可不呼叫，但最多一次，且不會有列表以外的編號
      expect(ids.filter((id) => id === 3).length).toBeLessThanOrEqual(1)
      expect(ids.every((id) => [1, 2, 3].includes(id as number))).toBe(true)
      expect(store.readMap[1]).toBe(true)
      expect(store.readMap[2]).toBe(true)
    })

    it('點擊後所有通知變為已讀，按鈕隨之停用', async () => {
      setList([notif(1), notif(2)])
      const w = await mountDialog()
      await openDialog()
      await w.find('[data-testid="notif-mark-all"]').trigger('click')
      await flushPromises()

      expect(w.find('[data-testid="notif-mark-all"]').attributes('disabled')).toBeDefined()
      expect(w.find('[data-panel-value="1"]').text()).toContain('已讀')
      expect(w.find('[data-panel-value="2"]').text()).toContain('已讀')
    })

    it('全部已讀時 notif-mark-all 為停用，點擊不呼叫 markAsRead', async () => {
      store.readMap[1] = true
      store.readMap[2] = true
      setList([notif(1), notif(2)])
      const w = await mountDialog()
      await openDialog()

      const button = w.find('[data-testid="notif-mark-all"]')
      expect(button.exists()).toBe(true)
      expect(button.attributes('disabled')).toBeDefined()
      await button.trigger('click')
      await flushPromises()
      expect(store.markAsRead).not.toHaveBeenCalled()
    })
  })

  it('載入尚未完成時 notif-mark-all 為停用，載入完成後（有未讀）啟用', async () => {
    // 暫存裡已有未讀通知，所以停用只能來自「尚未載入完成」
    store.notifications.value = [notif(1), notif(2)]
    let finish!: () => void
    store.fetchNotifications.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = () => {
            store.nextList = [notif(1), notif(2)]
            store.notifications.value = [...store.nextList]
            resolve()
          }
        }),
    )
    const w = await mountDialog()
    await openDialog()

    const button = () => w.find('[data-testid="notif-mark-all"]')
    expect(button().exists()).toBe(true)
    expect(button().attributes('disabled')).toBeDefined()
    await button().trigger('click')
    expect(store.markAsRead).not.toHaveBeenCalled()

    finish()
    await flushPromises()
    expect(button().attributes('disabled')).toBeUndefined()
  })

  it('帶目標開啟並展開後關閉，再不帶目標開啟：沒有任何面板展開', async () => {
    setList([notif(1), notif(2), notif(3)])
    const w = await mountDialog()
    await openDialog('2')
    expect(panelExpanded(w, 2)).toBe('true')

    ui.closeDialog()
    await flushPromises()
    await openDialog()

    const panels = w.findAll('[data-panel-value]')
    expect(panels).toHaveLength(3)
    expect(panels.every((p) => p.attributes('data-expanded') === 'false')).toBe(true)
  })

  describe('指定項目（dialogTargetId）', () => {
    it('"2" 且列表含編號 2：該面板展開並呼叫 markAsRead(2)，其他面板不展開', async () => {
      setList([notif(1), notif(2), notif(3)])
      const w = await mountDialog()
      await openDialog('2')

      expect(w.find('[data-panel-value="2"]').exists()).toBe(true)
      expect(panelExpanded(w, 2)).toBe('true')
      expect(panelExpanded(w, 1)).toBe('false')
      expect(panelExpanded(w, 3)).toBe('false')
      expect(store.markAsRead).toHaveBeenCalledWith(2)
      expect(store.markAsRead).not.toHaveBeenCalledWith(1)
      expect(store.markAsRead).not.toHaveBeenCalledWith(3)
    })

    it('"999" 不在列表：沒有面板展開，不呼叫 markAsRead，也不報錯', async () => {
      setList([notif(1), notif(2)])
      const w = await mountDialog()
      await openDialog('999')

      const panels = w.findAll('[data-panel-value]')
      expect(panels.length).toBe(2)
      expect(panels.every((p) => p.attributes('data-expanded') === 'false')).toBe(true)
      expect(store.markAsRead).not.toHaveBeenCalled()
      expect(errorHandler).not.toHaveBeenCalled()
    })

    it('dialogTargetId 為 null：沒有面板展開', async () => {
      setList([notif(1), notif(2)])
      const w = await mountDialog()
      await openDialog()

      expect(ui.dialogTargetId).toBeNull()
      const panels = w.findAll('[data-panel-value]')
      expect(panels.length).toBe(2)
      expect(panels.every((p) => p.attributes('data-expanded') === 'false')).toBe(true)
      expect(store.markAsRead).not.toHaveBeenCalled()
    })

    it('dialogTargetId 不是數字（防禦）：不展開、不報錯', async () => {
      setList([notif(1), notif(2)])
      const w = await mountDialog()
      await openDialog('abc')

      const panels = w.findAll('[data-panel-value]')
      expect(panels.length).toBe(2)
      expect(panels.every((p) => p.attributes('data-expanded') === 'false')).toBe(true)
      expect(errorHandler).not.toHaveBeenCalled()
    })
  })

  it('換頁時以新頁碼重新載入並收合所有面板', async () => {
    setList([notif(1), notif(2)])
    const w = await mountDialog()
    await openDialog()
    await w.find('[data-panel-value="1"] [data-role="panel-header"]').trigger('click')
    await flushPromises()
    expect(panelExpanded(w, 1)).toBe('true')

    const paginator = w.find('[data-testid="paginator-stub"]')
    expect(paginator.exists()).toBe(true)
    expect(paginator.attributes('data-rows')).toBe('20')
    await paginator.trigger('click')
    await flushPromises()

    expect(store.fetchNotifications).toHaveBeenLastCalledWith(2, 20)
    expect(panelExpanded(w, 1)).toBe('false')
  })

  it('Dialog 發出 update:visible(false) 時 activeDialog 變為 null', async () => {
    setList([notif(1)])
    const w = await mountDialog()
    await openDialog()
    expect(ui.activeDialog).toBe('notifications')

    w.findComponent(DialogStub).vm.$emit('update:visible', false)
    await flushPromises()

    expect(ui.activeDialog).toBeNull()
    expect(w.find('[data-testid="notifications-dialog"]').exists()).toBe(false)
  })

  it('路由變更（fullPath 與 path 改變）不會讓彈窗自己關閉', async () => {
    setList([notif(1)])
    const w = await mountDialog()
    await openDialog()

    const route = useRoute()
    route.fullPath = '/myCourses?foo=1'
    await flushPromises()
    route.path = '/watch-history'
    route.fullPath = '/watch-history'
    await flushPromises()

    expect(ui.activeDialog).toBe('notifications')
    expect(w.find('[data-testid="notifications-dialog"]').exists()).toBe(true)
  })

  describe('鍵盤事件', () => {
    const press = (target: Element, key: string) => {
      const spy = vi.fn()
      window.addEventListener('keydown', spy)
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
      window.removeEventListener('keydown', spy)
      return spy
    }

    it('內容根元素內的 ArrowUp 不會到達 window（對照：同一事件在彈窗外會到達）', async () => {
      setList([notif(1)])
      const w = await mountDialog()
      await openDialog()
      const root = w.find('[data-testid="notifications-dialog"]').element

      expect(press(document.body, 'ArrowUp')).toHaveBeenCalledTimes(1)
      expect(press(root, 'ArrowUp')).not.toHaveBeenCalled()
      expect(press(root, ' ')).not.toHaveBeenCalled()
    })

    it('Escape 會到達 window（讓 Dialog 的 closeOnEscape 可運作）', async () => {
      setList([notif(1)])
      const w = await mountDialog()
      await openDialog()
      const root = w.find('[data-testid="notifications-dialog"]').element
      expect(press(root, 'Escape')).toHaveBeenCalledTimes(1)
    })
  })
})
