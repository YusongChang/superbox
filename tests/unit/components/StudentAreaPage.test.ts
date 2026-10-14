import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import StudentAreaPage from '~/components/ui/StudentAreaPage.vue'
import PageHero from '~/components/ui/PageHero.vue'

// 同步狀態由測試控制
const sync = await vi.hoisted(async () => {
  const { ref } = await import('vue')
  return { isReady: ref(false), isSyncing: ref(false) }
})
vi.mock('~/composables/useStudentAreaSync', () => ({
  useStudentAreaSync: () => ({ isReady: sync.isReady, isSyncing: sync.isSyncing }),
}))

// 遮罩內的 ProgressSpinner 換成最小替身，避免動畫與 PrimeVue 細節干擾
const ProgressSpinnerStub = defineComponent({
  name: 'ProgressSpinner',
  setup: () => () => h('div', { 'data-testid': 'spinner-stub' }),
})

describe('StudentAreaPage', () => {
  let wrapper: VueWrapper | undefined

  const mountPage = async (
    opts: { title?: string; subtitle?: string; actions?: boolean } = {},
  ) => {
    const w = mount(StudentAreaPage, {
      props: { title: opts.title ?? '觀看紀錄', subtitle: opts.subtitle },
      slots: {
        default: '<p data-testid="tab-slot">分頁內容</p>',
        ...(opts.actions ? { actions: '<button data-testid="hero-action">匯出</button>' } : {}),
      },
      global: { stubs: { ProgressSpinner: ProgressSpinnerStub } },
    })
    wrapper = w
    await flushPromises()
    return w
  }

  beforeEach(() => {
    sync.isReady.value = false
    sync.isSyncing.value = false
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
  })

  it('isReady 為假：有同步遮罩，預設 slot 沒有渲染，也沒有內容容器', async () => {
    const w = await mountPage()
    expect(w.find('[data-testid="student-area-page"]').exists()).toBe(true)
    expect(w.find('[data-testid="student-area-sync-mask"]').exists()).toBe(true)
    expect(w.find('[data-testid="tab-slot"]').exists()).toBe(false)
    expect(w.find('[data-testid="student-area-content"]').exists()).toBe(false)
  })

  it('遮罩顯示「獲取資料中請稍後...」', async () => {
    const w = await mountPage()
    expect(w.find('[data-testid="student-area-sync-mask"]').text()).toContain('獲取資料中請稍後...')
  })

  it('isReady 為真且 isSyncing 為假：沒有遮罩，slot 有渲染', async () => {
    sync.isReady.value = true
    const w = await mountPage()
    expect(w.find('[data-testid="tab-slot"]').exists()).toBe(true)
    expect(w.find('[data-testid="student-area-sync-mask"]').exists()).toBe(false)
  })

  it('isReady 為真且 isSyncing 為真：遮罩與 slot 並存', async () => {
    sync.isReady.value = true
    sync.isSyncing.value = true
    const w = await mountPage()
    expect(w.find('[data-testid="student-area-sync-mask"]').exists()).toBe(true)
    expect(w.find('[data-testid="tab-slot"]').exists()).toBe(true)
  })

  it('狀態由未就緒變為就緒、再開始同步時，畫面隨之更新', async () => {
    const w = await mountPage()
    expect(w.find('[data-testid="student-area-sync-mask"]').exists()).toBe(true)
    expect(w.find('[data-testid="tab-slot"]').exists()).toBe(false)

    sync.isReady.value = true
    await flushPromises()
    expect(w.find('[data-testid="student-area-sync-mask"]').exists()).toBe(false)
    expect(w.find('[data-testid="tab-slot"]').exists()).toBe(true)

    sync.isSyncing.value = true
    await flushPromises()
    expect(w.find('[data-testid="student-area-sync-mask"]').exists()).toBe(true)
    expect(w.find('[data-testid="tab-slot"]').exists()).toBe(true)
  })

  it('isReady 為真時有 student-area-content 容器，slot 在其中', async () => {
    sync.isReady.value = true
    const w = await mountPage()
    const content = w.find('[data-testid="student-area-content"]')
    expect(content.exists()).toBe(true)
    expect(content.find('[data-testid="tab-slot"]').exists()).toBe(true)
  })

  it('title 與 subtitle 傳給 PageHero 並顯示', async () => {
    const w = await mountPage({ title: '我的筆記', subtitle: '整理你的學習筆記' })
    const hero = w.findComponent(PageHero)
    expect(hero.exists()).toBe(true)
    expect(hero.props('title')).toBe('我的筆記')
    expect(hero.props('subtitle')).toBe('整理你的學習筆記')
    expect(hero.text()).toContain('我的筆記')
  })

  it('actions slot 的內容出現在 PageHero 內', async () => {
    const w = await mountPage({ actions: true })
    const hero = w.findComponent(PageHero)
    expect(hero.find('[data-testid="hero-action"]').exists()).toBe(true)
    expect(hero.find('[data-testid="hero-action"]').text()).toBe('匯出')
  })

  it('沒有 actions slot 時 PageHero 不渲染操作區（對照組）', async () => {
    const w = await mountPage({ actions: false })
    expect(w.findComponent(PageHero).exists()).toBe(true)
    expect(w.find('[data-testid="hero-action"]').exists()).toBe(false)
  })
})
