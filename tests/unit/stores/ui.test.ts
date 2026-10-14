import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createApp, nextTick } from 'vue'
import { setActivePinia, createPinia } from 'pinia'
import { createPersistedState } from 'pinia-plugin-persistedstate'
import { useUiStore, isAppDialog } from '~/stores/ui'

describe('UI Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('初始狀態', () => {
    const store = useUiStore()
    expect(store.activeDialog).toBeNull()
    expect(store.dialogTargetId).toBeNull()
    expect(store.isSidebarCollapsed).toBe(false)
    expect(store.isMobileNavOpen).toBe(false)
  })

  it('openDialog 帶編號時兩個欄位都被設定', () => {
    const store = useUiStore()
    store.openDialog('notifications', '7')
    expect(store.activeDialog).toBe('notifications')
    expect(store.dialogTargetId).toBe('7')
  })

  it('openDialog 未帶編號時清掉前一次的編號', () => {
    const store = useUiStore()
    store.openDialog('notifications', '7')
    store.openDialog('announcements')
    expect(store.activeDialog).toBe('announcements')
    expect(store.dialogTargetId).toBeNull()
  })

  it('closeDialog 後兩個欄位都回到 null', () => {
    const store = useUiStore()
    store.openDialog('notifications', '7')
    store.closeDialog()
    expect(store.activeDialog).toBeNull()
    expect(store.dialogTargetId).toBeNull()
  })

  describe('isAppDialog', () => {
    it.each(['announcements', 'notifications'])('%s 為真', (value) => {
      expect(isAppDialog(value)).toBe(true)
    })

    it.each([
      ['x', 'x'],
      ['空字串', ''],
      ['null', null],
      ['undefined', undefined],
      ['數字 1', 1],
      ['陣列', ['announcements']],
    ])('%s 為假', (_name, value) => {
      expect(isAppDialog(value)).toBe(false)
    })
  })
})

describe('UI Store：AI 助教面板狀態', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('初始 isAiPanelOpen 為假', () => {
    const store = useUiStore()
    expect(store.isAiPanelOpen).toBe(false)
  })

  it('openAiPanel() 後 isAiPanelOpen 為真', () => {
    const store = useUiStore()
    store.openAiPanel()
    expect(store.isAiPanelOpen).toBe(true)
  })

  it('openAiPanel() 連續呼叫兩次仍為真（是開啟，不是切換）', () => {
    const store = useUiStore()
    store.openAiPanel()
    store.openAiPanel()
    expect(store.isAiPanelOpen).toBe(true)
  })

  it('closeAiPanel() 後 isAiPanelOpen 為假', () => {
    const store = useUiStore()
    store.openAiPanel()
    store.closeAiPanel()
    expect(store.isAiPanelOpen).toBe(false)
  })

  it('面板本來就是關閉時呼叫 closeAiPanel()，仍為假', () => {
    const store = useUiStore()
    store.closeAiPanel()
    expect(store.isAiPanelOpen).toBe(false)
  })

  it('toggleAiPanel() 呼叫一次為真，兩次後回到假', () => {
    const store = useUiStore()
    store.toggleAiPanel()
    expect(store.isAiPanelOpen).toBe(true)
    store.toggleAiPanel()
    expect(store.isAiPanelOpen).toBe(false)
  })

  it('AI 面板狀態與彈窗、抽屜、側邊欄狀態互不影響', () => {
    const store = useUiStore()
    store.openAiPanel()
    expect(store.activeDialog).toBeNull()
    expect(store.isMobileNavOpen).toBe(false)
    expect(store.isSidebarCollapsed).toBe(false)

    store.openDialog('announcements')
    store.isMobileNavOpen = true
    store.isSidebarCollapsed = true
    expect(store.isAiPanelOpen).toBe(true)

    store.closeDialog()
    expect(store.isAiPanelOpen).toBe(true)
  })
})

describe('UI Store：持久化只包含 isSidebarCollapsed', () => {
  /**
   * 建立掛上 pinia-plugin-persistedstate 的 pinia。
   * 外掛要等 pinia 安裝到 Vue 應用程式後才會生效，所以多一步 app.use(pinia)。
   */
  const createPersistedPinia = () => {
    const pinia = createPinia()
    pinia.use(createPersistedState())
    createApp({ render: () => null }).use(pinia)
    setActivePinia(pinia)
    return pinia
  }

  beforeEach(() => {
    localStorage.removeItem('ui')
  })

  afterEach(() => {
    localStorage.removeItem('ui')
  })

  it('openAiPanel() 與 isSidebarCollapsed = true 之後，localStorage 的 ui 有 isSidebarCollapsed 但沒有 isAiPanelOpen', async () => {
    createPersistedPinia()
    const store = useUiStore()
    store.openAiPanel()
    store.isSidebarCollapsed = true
    // pinia 的 $subscribe 預設在下一個 tick 才觸發寫入
    await nextTick()

    const raw = localStorage.getItem('ui')
    expect(raw).not.toBeNull()
    const saved = JSON.parse(raw as string)
    expect(saved).toHaveProperty('isSidebarCollapsed', true)
    expect(saved).not.toHaveProperty('isAiPanelOpen')
    expect(Object.keys(saved)).toEqual(['isSidebarCollapsed'])
  })

  it('重新建立 store 時還原 isSidebarCollapsed，isAiPanelOpen 回到假', async () => {
    createPersistedPinia()
    const first = useUiStore()
    first.openAiPanel()
    first.isSidebarCollapsed = true
    await nextTick()

    createPersistedPinia()
    const second = useUiStore()
    expect(second.isSidebarCollapsed).toBe(true)
    expect(second.isAiPanelOpen).toBe(false)
  })

  it('即使儲存內容被塞進 isAiPanelOpen: true，也不會還原', () => {
    localStorage.setItem('ui', JSON.stringify({ isSidebarCollapsed: true, isAiPanelOpen: true }))

    createPersistedPinia()
    const store = useUiStore()
    expect(store.isSidebarCollapsed).toBe(true)
    expect(store.isAiPanelOpen).toBe(false)
  })
})
