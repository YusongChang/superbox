import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { useDialogQuery } from '~/composables/useDialogQuery'
import { useUiStore } from '~/stores/ui'

// 目前路由由測試控制（導向受 auth 保護的頁面會被轉走，不能真的 push）；
// 只替換 useRoute，router.replace 以 spy 觀察
mockNuxtImport('useRoute', async () => {
  const { reactive } = await import('vue')
  const state = reactive({
    path: '/myCourses',
    fullPath: '/myCourses',
    hash: '',
    params: {},
    query: {} as Record<string, unknown>,
  })
  return () => state
})

const setQuery = (query: Record<string, unknown>) => {
  useRoute().query = query as never
}

describe('useDialogQuery', () => {
  let wrapper: VueWrapper | undefined
  let replace: ReturnType<typeof vi.spyOn>
  let ui: ReturnType<typeof useUiStore>

  /** 先設定網址參數，再掛載呼叫 useDialogQuery 的元件（模擬版面掛載） */
  const mountWith = async (
    query: Record<string, unknown>,
    opts: { hash?: string; replaceResult?: () => Promise<void> } = {},
  ) => {
    useRoute().hash = opts.hash ?? ''
    setQuery(query)
    const pinia = createPinia()
    setActivePinia(pinia)
    ui = useUiStore()
    replace = vi.spyOn(useRouter(), 'replace').mockImplementation((opts.replaceResult ?? (() => Promise.resolve())) as never)
    const Harness = defineComponent({
      setup() {
        useDialogQuery()
        return () => h('div')
      },
    })
    wrapper = mount(Harness, { global: { plugins: [pinia] } })
    await flushPromises()
  }

  const replacedQuery = () => (replace.mock.calls[0]![0] as { query: Record<string, unknown> }).query

  beforeEach(() => {
    setQuery({})
    useRoute().hash = ''
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    vi.restoreAllMocks()
    setQuery({})
  })

  it('?dialog=announcements：開啟公告彈窗，dialogTargetId 為 null，並移除 dialog 參數', async () => {
    await mountWith({ dialog: 'announcements' })
    expect(ui.activeDialog).toBe('announcements')
    expect(ui.dialogTargetId).toBeNull()
    expect(replace).toHaveBeenCalledTimes(1)
    expect(replacedQuery()).not.toHaveProperty('dialog')
  })

  it('?dialog=notifications&dialogId=42：dialogTargetId 為 "42"，兩個參數都被移除', async () => {
    await mountWith({ dialog: 'notifications', dialogId: '42' })
    expect(ui.activeDialog).toBe('notifications')
    expect(ui.dialogTargetId).toBe('42')
    expect(replace).toHaveBeenCalledTimes(1)
    expect(replacedQuery()).not.toHaveProperty('dialog')
    expect(replacedQuery()).not.toHaveProperty('dialogId')
  })

  it('?dialog=notifications&dialogId=abc：彈窗開啟但 dialogTargetId 為 null，兩個參數都被移除', async () => {
    await mountWith({ dialog: 'notifications', dialogId: 'abc' })
    expect(ui.activeDialog).toBe('notifications')
    expect(ui.dialogTargetId).toBeNull()
    expect(replace).toHaveBeenCalledTimes(1)
    expect(replacedQuery()).toEqual({})
  })

  it('dialogId 是陣列時不當作編號，dialogTargetId 為 null', async () => {
    await mountWith({ dialog: 'notifications', dialogId: ['1', '2'] })
    expect(ui.activeDialog).toBe('notifications')
    expect(ui.dialogTargetId).toBeNull()
    expect(replacedQuery()).toEqual({})
  })

  it.each([
    ['<script>', '<script>'],
    ['未知的名稱 x', 'x'],
    ['重複參數（陣列）', ['a', 'b']],
    ['陣列內含合法名稱', ['announcements', 'notifications']],
  ])('dialog 為%s：activeDialog 維持 null，參數仍被移除', async (_name, value) => {
    await mountWith({ dialog: value })
    expect(ui.activeDialog).toBeNull()
    expect(ui.dialogTargetId).toBeNull()
    expect(replace).toHaveBeenCalledTimes(1)
    expect(replacedQuery()).not.toHaveProperty('dialog')
  })

  it('?dialog=announcements&foo=1：移除後 query 為 { foo: "1" }', async () => {
    await mountWith({ dialog: 'announcements', foo: '1' })
    expect(ui.activeDialog).toBe('announcements')
    expect(replace).toHaveBeenCalledTimes(1)
    expect(replacedQuery()).toEqual({ foo: '1' })
  })

  it('其他參數（token、ch、return_to）原樣保留，不被讀寫', async () => {
    await mountWith({
      dialog: 'notifications',
      dialogId: '7',
      token: 'abc',
      ch: '3',
      return_to: '/courses/1/2',
    })
    expect(replacedQuery()).toEqual({ token: 'abc', ch: '3', return_to: '/courses/1/2' })
  })

  it('只有 dialogId 沒有 dialog：不開啟彈窗，但仍移除 dialogId', async () => {
    await mountWith({ dialogId: '5', foo: '1' })
    expect(ui.activeDialog).toBeNull()
    expect(replace).toHaveBeenCalledTimes(1)
    expect(replacedQuery()).toEqual({ foo: '1' })
  })

  it('沒有 dialog 與 dialogId 參數時 router.replace 不被呼叫，也不開啟彈窗', async () => {
    await mountWith({ foo: '1' })
    expect(ui.activeDialog).toBeNull()
    expect(replace).not.toHaveBeenCalled()
  })

  it('router.replace 的參數有 query 與 hash，沒有 path 與 name；沒有 hash 時 hash 為空字串', async () => {
    await mountWith({ dialog: 'announcements', foo: '1' })
    expect(replace).toHaveBeenCalledTimes(1)
    const arg = replace.mock.calls[0]![0] as Record<string, unknown>
    expect(Object.keys(arg).sort()).toEqual(['hash', 'query'])
    expect(arg.hash).toBe('')
    expect(arg).not.toHaveProperty('path')
    expect(arg).not.toHaveProperty('name')
  })

  it('route.hash 為 #x 時 router.replace 以 hash: "#x" 呼叫，query 仍已移除參數', async () => {
    await mountWith({ dialog: 'announcements', foo: '1' }, { hash: '#x' })
    expect(replace).toHaveBeenCalledTimes(1)
    expect(replace).toHaveBeenCalledWith({ query: { foo: '1' }, hash: '#x' })
  })

  it('router.replace 回傳被拒絕的 promise 時不產生未處理的錯誤，彈窗仍已開啟', async () => {
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    try {
      await mountWith(
        { dialog: 'notifications', dialogId: '3' },
        { replaceResult: () => Promise.reject(new Error('navigation aborted')) },
      )
      await new Promise((resolve) => setTimeout(resolve, 20))
      await flushPromises()
      expect(replace).toHaveBeenCalledTimes(1)
      expect(unhandled).not.toHaveBeenCalled()
      expect(ui.activeDialog).toBe('notifications')
    } finally {
      process.off('unhandledRejection', unhandled)
    }
  })

  it('?dialog=（空字串）：不開彈窗，參數仍被移除', async () => {
    await mountWith({ dialog: '', foo: '1' })
    expect(ui.activeDialog).toBeNull()
    expect(replace).toHaveBeenCalledTimes(1)
    expect(replacedQuery()).toEqual({ foo: '1' })
  })

  it('移除參數後的第二次執行不會再呼叫 openDialog 或 closeDialog，彈窗維持開啟', async () => {
    await mountWith({ dialog: 'notifications', dialogId: '9' })
    const open = vi.spyOn(ui, 'openDialog')
    const close = vi.spyOn(ui, 'closeDialog')
    expect(replace).toHaveBeenCalledTimes(1)

    // 模擬 router.replace 生效：網址只剩其他參數，route.query 換成新物件
    setQuery(replacedQuery())
    await nextTick()
    await flushPromises()

    expect(open).not.toHaveBeenCalled()
    expect(close).not.toHaveBeenCalled()
    expect(replace).toHaveBeenCalledTimes(1)
    expect(ui.activeDialog).toBe('notifications')
    expect(ui.dialogTargetId).toBe('9')
  })

  it('掛載後網址又出現 dialog 參數時會再次開啟（監聽 route.query 變化）', async () => {
    await mountWith({})
    expect(ui.activeDialog).toBeNull()
    expect(replace).not.toHaveBeenCalled()

    setQuery({ dialog: 'announcements' })
    await nextTick()
    await flushPromises()

    expect(ui.activeDialog).toBe('announcements')
    expect(replace).toHaveBeenCalledTimes(1)
  })
})
