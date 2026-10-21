import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PlayerSidePanel from '~/components/player/PlayerSidePanel.vue'
import { useUiStore } from '~/stores/ui'

// 各子元件的掛載次數：用來確認「第一次選中才掛載」與「切換、關閉後不卸載」
const mounted = vi.hoisted(() => ({ structure: 0, subtitles: 0, description: 0, ai: 0 }))

vi.mock('~/components/player/CourseStructure.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'CourseStructure',
      props: [
        'videos',
        'activeVideoFile',
        'classId',
        'courseTitle',
        'totalDuration',
        'globalProgress',
        'favoriteIds',
        'loading',
      ],
      emits: ['navigate', 'toggle-favorite'],
      setup() {
        mounted.structure++
        return () => h('div', { 'data-testid': 'structure-stub' })
      },
    }),
  }
})

vi.mock('~/components/player/SubtitleHelper.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'SubtitleHelper',
      props: { currentTime: { type: Number, default: 0 } },
      emits: ['jump'],
      setup() {
        mounted.subtitles++
        return () => h('div', { 'data-testid': 'subtitles-stub' })
      },
    }),
  }
})

vi.mock('~/components/player/CourseDescription.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'CourseDescription',
      props: { videoName: { type: String, default: '' } },
      setup() {
        mounted.description++
        return () => h('div', { 'data-testid': 'description-stub' })
      },
    }),
  }
})

vi.mock('~/components/player/AiAssistantPanel.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'AiAssistantPanel',
      props: {
        videoName: { type: String, default: '' },
        courseSeq: { type: String, default: '' },
        subjectName: { type: String, default: '' },
        videoFiles: { type: Array, default: () => [] },
      },
      emits: ['play-source'],
      setup() {
        mounted.ai++
        return () => h('div', { 'data-testid': 'ai-panel-stub' })
      },
    }),
  }
})

const videos = [
  { CourID: 1, CourName: '會計學 王老師 第1堂', VideoFile: 'V1', VideoLength: 60, VideoPoints: '', progress: 0 },
  { CourID: 2, CourName: '會計學 王老師 第2堂', VideoFile: 'V2', VideoLength: 60, VideoPoints: '', progress: 50 },
]

const baseProps = {
  videos,
  activeVideoFile: 'V1',
  classId: '100',
  courseTitle: '會計學 王老師',
  totalDuration: '2小時0分',
  globalProgress: 25,
  favoriteIds: ['V2'],
  favoriteLoading: false,
  currentTime: 33,
  courseSeq: '100',
  subjectName: '會計學 王老師',
  collapsed: false,
  locked: false,
}

const TABS = [
  { key: 'lessons', label: '課堂' },
  { key: 'subtitles', label: '字幕' },
  { key: 'materials', label: '教材' },
] as const

const q = (id: string) => `[data-testid="${id}"]`

// happy-dom 的 matchMedia、scrollIntoView 不受控制，由測試自行模擬並在 afterEach 還原
const originalMatchMedia = window.matchMedia
const originalScrollIntoView = Element.prototype.scrollIntoView

/** matchMedia 的 change 監聽函式（元件只讀 event.matches） */
type ChangeListener = (event: { matches: boolean }) => void

describe('PlayerSidePanel', () => {
  let wrapper: VueWrapper
  let mobileMatches: boolean
  let matchMedia: ReturnType<typeof vi.fn>
  let scrollIntoView: ReturnType<typeof vi.fn>
  let scrollTo: MockInstance<typeof window.scrollTo>
  // 各次 matchMedia() 回傳的物件共用同一組監聽替身；掛載時登記的 change 監聽存在 changeListeners
  let changeListeners: ChangeListener[]
  let addEventListener: ReturnType<typeof vi.fn>
  let removeEventListener: ReturnType<typeof vi.fn>

  const mountPanel = (props: Record<string, unknown> = {}) => {
    const pinia = createPinia()
    setActivePinia(pinia)
    wrapper = mount(PlayerSidePanel, {
      props: { ...baseProps, ...props },
      attachTo: document.body,
      global: { plugins: [pinia] },
    })
    return { w: wrapper, ui: useUiStore() }
  }

  const root = () => wrapper.find(q('player-side-panel'))
  const click = (id: string) => wrapper.find(q(id)).trigger('click')
  const emittedCollapsed = () => wrapper.emitted('update:collapsed')

  const expectVisible = (id: string) => {
    const el = wrapper.find(q(id))
    expect(el.exists(), `${id} 應存在`).toBe(true)
    expect(el.isVisible(), `${id} 應可見`).toBe(true)
  }

  /** 仍存在於 DOM（沒有被卸載），但被 v-show 隱藏 */
  const expectHiddenButMounted = (id: string) => {
    const el = wrapper.find(q(id))
    expect(el.exists(), `${id} 應仍在 DOM 中`).toBe(true)
    expect(el.isVisible(), `${id} 應被隱藏`).toBe(false)
  }

  const selected = () =>
    TABS.map((tab) => wrapper.find(q(`side-tab-${tab.key}`)).attributes('aria-selected'))

  beforeEach(() => {
    mounted.structure = 0
    mounted.subtitles = 0
    mounted.description = 0
    mounted.ai = 0

    mobileMatches = false
    changeListeners = []
    addEventListener = vi.fn((type: string, listener: ChangeListener) => {
      if (type === 'change') changeListeners.push(listener)
    })
    removeEventListener = vi.fn((type: string, listener: ChangeListener) => {
      if (type === 'change') changeListeners = changeListeners.filter((l) => l !== listener)
    })
    matchMedia = vi.fn((query: string) => ({
      matches: query === '(max-width: 1023px)' ? mobileMatches : false,
      media: query,
      addEventListener,
      removeEventListener,
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }))
    vi.stubGlobal('matchMedia', matchMedia)
    window.matchMedia = matchMedia as unknown as typeof window.matchMedia

    scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView as unknown as typeof Element.prototype.scrollIntoView

    // 手機切換課堂會呼叫 window.scrollTo；不讓它真的捲動
    scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  })

  afterEach(() => {
    // 有些案例已自行卸載，不重複卸載（會出現 Vue 的警告）
    if (wrapper?.exists()) wrapper.unmount()
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
    window.matchMedia = originalMatchMedia
    Element.prototype.scrollIntoView = originalScrollIntoView
    scrollTo.mockRestore()
  })

  describe('預設與結構', () => {
    it('預設：side-tab-lessons 為 aria-selected="true"、side-content-lessons 可見，沒有 side-content-subtitles、side-content-materials', () => {
      mountPanel()
      expect(wrapper.find(q('side-tab-lessons')).attributes('aria-selected')).toBe('true')
      expect(wrapper.find(q('side-tab-lessons')).classes()).toContain('is-active')
      expectVisible('side-content-lessons')
      expect(wrapper.find(q('side-content-subtitles')).exists()).toBe(false)
      expect(wrapper.find(q('side-content-materials')).exists()).toBe(false)
      expect(selected()).toEqual(['true', 'false', 'false'])
    })

    it('根元素是 aside[data-testid="player-side-panel"].player-side-panel，預設沒有 is-collapsed', () => {
      mountPanel()
      expect(root().exists()).toBe(true)
      expect(root().element.tagName).toBe('ASIDE')
      expect(root().classes()).toContain('player-side-panel')
      expect(root().classes()).not.toContain('is-collapsed')
    })

    it('分頁列是 role="tablist"，內含三個 role="tab"、type="button" 的按鈕與正確文字', () => {
      mountPanel()
      const tabs = wrapper.find(q('side-tabs'))
      expect(tabs.exists()).toBe(true)
      expect(tabs.attributes('role')).toBe('tablist')
      expect(tabs.findAll('button')).toHaveLength(3)
      for (const tab of TABS) {
        const button = tabs.find(q(`side-tab-${tab.key}`))
        expect(button.exists()).toBe(true)
        expect(button.element.tagName).toBe('BUTTON')
        expect(button.attributes('type')).toBe('button')
        expect(button.attributes('role')).toBe('tab')
        expect(button.text()).toBe(tab.label)
      }
    })

    it('分頁列與分頁內容都在 side-tabs-area 內；☰ 與 AI 面板不在其中', async () => {
      const { ui } = mountPanel()
      ui.openAiPanel()
      await flushPromises()
      const area = wrapper.find(q('side-tabs-area'))
      expect(area.exists()).toBe(true)
      expect(area.find(q('side-tabs')).exists()).toBe(true)
      expect(area.find(q('side-content-lessons')).exists()).toBe(true)
      expect(area.find(q('side-panel-toggle')).exists()).toBe(false)
      expect(area.find(q('side-ai')).exists()).toBe(false)
    })

    it('沒有開過 AI 面板時不渲染 side-ai，AiAssistantPanel 也沒有掛載', () => {
      mountPanel()
      expect(wrapper.find(q('side-ai')).exists()).toBe(false)
      expect(mounted.ai).toBe(0)
    })
  })

  describe('分頁切換', () => {
    it('點 side-tab-materials：side-content-materials 可見、CourseDescription 收到的 videoName 等於 activeVideoFile', async () => {
      mountPanel({ activeVideoFile: 'V2' })
      await click('side-tab-materials')

      expectVisible('side-content-materials')
      expect(wrapper.findComponent({ name: 'CourseDescription' }).props('videoName')).toBe('V2')
      expect(wrapper.find(q('side-tab-materials')).attributes('aria-selected')).toBe('true')
      expect(wrapper.find(q('side-tab-materials')).classes()).toContain('is-active')
      expect(selected()).toEqual(['false', 'false', 'true'])
      expectHiddenButMounted('side-content-lessons')
    })

    it('再點 side-tab-lessons：side-content-materials 仍存在但不可見，課堂內容回來', async () => {
      mountPanel()
      await click('side-tab-materials')
      await click('side-tab-lessons')

      expectHiddenButMounted('side-content-materials')
      expectVisible('side-content-lessons')
      expect(selected()).toEqual(['true', 'false', 'false'])
      expect(wrapper.find(q('side-tab-materials')).classes()).not.toContain('is-active')
    })

    it('點 side-tab-subtitles：side-content-subtitles 可見，SubtitleHelper 收到 currentTime', async () => {
      mountPanel({ currentTime: 33 })
      await click('side-tab-subtitles')

      expectVisible('side-content-subtitles')
      expect(wrapper.findComponent({ name: 'SubtitleHelper' }).props('currentTime')).toBe(33)
      expect(selected()).toEqual(['false', 'true', 'false'])
    })

    it('分頁內容第一次選中才掛載，之後來回切換不重新掛載', async () => {
      mountPanel()
      expect([mounted.structure, mounted.subtitles, mounted.description]).toEqual([1, 0, 0])

      await click('side-tab-subtitles')
      expect([mounted.structure, mounted.subtitles, mounted.description]).toEqual([1, 1, 0])

      await click('side-tab-materials')
      await click('side-tab-lessons')
      await click('side-tab-subtitles')
      await click('side-tab-materials')
      expect([mounted.structure, mounted.subtitles, mounted.description]).toEqual([1, 1, 1])
    })

    it('props 變更時（切換課堂）教材與字幕分頁即時收到新值', async () => {
      mountPanel()
      await click('side-tab-subtitles')
      await click('side-tab-materials')

      await wrapper.setProps({ activeVideoFile: 'V2', currentTime: 80 })

      expect(wrapper.findComponent({ name: 'CourseDescription' }).props('videoName')).toBe('V2')
      expect(wrapper.findComponent({ name: 'SubtitleHelper' }).props('currentTime')).toBe(80)
      expect(mounted.description).toBe(1)
    })
  })

  describe('課堂分頁與事件轉發', () => {
    it("CourseStructure 發出 navigate('V2') 與 toggle-favorite('V3')：元件以相同參數轉發", () => {
      mountPanel()
      const structure = wrapper.findComponent({ name: 'CourseStructure' })

      structure.vm.$emit('navigate', 'V2')
      structure.vm.$emit('toggle-favorite', 'V3')

      expect(wrapper.emitted('navigate')).toEqual([['V2']])
      expect(wrapper.emitted('toggle-favorite')).toEqual([['V3']])
    })

    it('favoriteLoading 轉成 CourseStructure 的 loading', async () => {
      mountPanel({ favoriteLoading: false })
      const structure = wrapper.findComponent({ name: 'CourseStructure' })
      expect(structure.props('loading')).toBe(false)

      await wrapper.setProps({ favoriteLoading: true })
      expect(structure.props('loading')).toBe(true)

      await wrapper.setProps({ favoriteLoading: false })
      expect(structure.props('loading')).toBe(false)
    })

    it('其餘 props 原樣轉交給 CourseStructure', () => {
      mountPanel()
      const structure = wrapper.findComponent({ name: 'CourseStructure' })
      expect(structure.props('videos')).toEqual(videos)
      expect(structure.props('activeVideoFile')).toBe('V1')
      expect(structure.props('classId')).toBe('100')
      expect(structure.props('courseTitle')).toBe('會計學 王老師')
      expect(structure.props('totalDuration')).toBe('2小時0分')
      expect(structure.props('globalProgress')).toBe(25)
      expect(structure.props('favoriteIds')).toEqual(['V2'])
    })

    it('SubtitleHelper 發出 jump(7)：元件發出 jump(7)', async () => {
      mountPanel()
      await click('side-tab-subtitles')

      wrapper.findComponent({ name: 'SubtitleHelper' }).vm.$emit('jump', 7)

      expect(wrapper.emitted('jump')).toEqual([[7]])
    })

    it('SubtitleHelper 連同第二個參數發出 jump：元件只轉發秒數', async () => {
      mountPanel()
      await click('side-tab-subtitles')

      wrapper.findComponent({ name: 'SubtitleHelper' }).vm.$emit('jump', 7, false)

      expect(wrapper.emitted('jump')).toEqual([[7]])
    })

    it('locked 為真：side-content-lessons 有 is-locked；locked 為假沒有', async () => {
      mountPanel({ locked: false })
      expect(wrapper.find(q('side-content-lessons')).classes()).not.toContain('is-locked')

      await wrapper.setProps({ locked: true })
      expect(wrapper.find(q('side-content-lessons')).classes()).toContain('is-locked')

      await wrapper.setProps({ locked: false })
      expect(wrapper.find(q('side-content-lessons')).classes()).not.toContain('is-locked')
    })

    it('locked 只鎖課堂分頁：分頁列仍可切換，其他分頁內容沒有 is-locked', async () => {
      mountPanel({ locked: true })
      await click('side-tab-subtitles')
      await click('side-tab-materials')

      expectVisible('side-content-materials')
      expect(wrapper.find(q('side-content-subtitles')).classes()).not.toContain('is-locked')
      expect(wrapper.find(q('side-content-materials')).classes()).not.toContain('is-locked')
      expect(wrapper.find(q('side-tabs')).classes()).not.toContain('is-locked')
      expect(wrapper.find(q('side-content-lessons')).classes()).toContain('is-locked')
    })
  })

  describe('☰ 收合', () => {
    it('點 side-panel-toggle：emit update:collapsed 為 [true]', async () => {
      mountPanel({ collapsed: false })
      await click('side-panel-toggle')

      expect(emittedCollapsed()).toEqual([[true]])
    })

    it('展開時：aria-label 為「收合面板」、aria-expanded 為 "true"、沒有 is-collapsed', () => {
      mountPanel({ collapsed: false })
      const toggle = wrapper.find(q('side-panel-toggle'))
      expect(toggle.element.tagName).toBe('BUTTON')
      expect(toggle.attributes('type')).toBe('button')
      expect(toggle.attributes('aria-label')).toBe('收合面板')
      expect(toggle.attributes('aria-expanded')).toBe('true')
      expect(root().classes()).not.toContain('is-collapsed')
    })

    it('collapsed 為真：aria-label 為「展開面板」、aria-expanded 為 "false"、根元素有 is-collapsed', () => {
      mountPanel({ collapsed: true })
      const toggle = wrapper.find(q('side-panel-toggle'))
      expect(toggle.attributes('aria-label')).toBe('展開面板')
      expect(toggle.attributes('aria-expanded')).toBe('false')
      expect(root().classes()).toContain('is-collapsed')
    })

    it('collapsed 為真時點 side-panel-toggle：emit update:collapsed 為 [false]', async () => {
      mountPanel({ collapsed: true })
      await click('side-panel-toggle')

      expect(emittedCollapsed()).toEqual([[false]])
    })

    it('collapsed 為真：只剩 ☰，side-tabs-area 仍在 DOM 但被隱藏', () => {
      mountPanel({ collapsed: true })
      expectVisible('side-panel-toggle')
      expectHiddenButMounted('side-tabs-area')
    })

    it('collapsed 由真變假：side-tabs-area 與目前分頁重新可見', async () => {
      mountPanel({ collapsed: true })
      await click('side-tab-subtitles')

      await wrapper.setProps({ collapsed: false })

      expectVisible('side-tabs-area')
      expectVisible('side-content-subtitles')
      expect(root().classes()).not.toContain('is-collapsed')
    })

    it('窄螢幕（matchMedia 符合 max-width: 1023px）時 collapsed 視為假：分頁區與 AI 面板照常顯示', async () => {
      // 契約：< 1024px 沒有 ☰ 可以展開，所以收合狀態不能讓內容消失（CSS 無法在 happy-dom 驗證，這裡驗證 DOM）
      mobileMatches = true
      const { ui } = mountPanel({ collapsed: true })
      await flushPromises()

      expectVisible('side-tabs-area')
      expectVisible('side-content-lessons')

      ui.openAiPanel()
      await flushPromises()
      expectVisible('side-ai')
      expectHiddenButMounted('side-tabs-area')
    })
  })

  describe('視窗寬度變化（matchMedia 的 change 事件）', () => {
    it('收合狀態下，視窗縮窄到單欄時 side-tabs-area 顯示，放寬回桌面時再隱藏', async () => {
      mobileMatches = false
      mountPanel({ collapsed: true })
      await flushPromises()
      expect(changeListeners).toHaveLength(1)
      expectHiddenButMounted('side-tabs-area')

      changeListeners[0]!({ matches: true })
      await flushPromises()
      expectVisible('side-tabs-area')

      changeListeners[0]!({ matches: false })
      await flushPromises()
      expectHiddenButMounted('side-tabs-area')
    })

    it('卸載時以掛載時登記的同一個函式移除 change 監聽，不留下殘餘的監聽', () => {
      mountPanel()
      expect(changeListeners).toHaveLength(1)
      const listener = changeListeners[0]!
      expect(addEventListener).toHaveBeenCalledWith('change', listener)

      wrapper.unmount()

      expect(removeEventListener).toHaveBeenCalledWith('change', listener)
      expect(changeListeners).toHaveLength(0)
    })
  })

  describe('AI 面板', () => {
    it('uiStore.openAiPanel()：side-ai 可見、side-tabs-area 不可見、AiAssistantPanel 收到 videoName、courseSeq、subjectName', async () => {
      const { ui } = mountPanel({
        activeVideoFile: 'V2',
        courseSeq: '100',
        subjectName: '會計學 王老師',
      })
      ui.openAiPanel()
      await flushPromises()

      expectVisible('side-ai')
      expectHiddenButMounted('side-tabs-area')
      const ai = wrapper.findComponent({ name: 'AiAssistantPanel' })
      expect(ai.exists()).toBe(true)
      expect(ai.props()).toEqual({
        videoName: 'V2',
        courseSeq: '100',
        subjectName: '會計學 王老師',
        videoFiles: ['V1', 'V2'],
      })
      expect(wrapper.find(q('side-ai')).find(q('ai-panel-stub')).exists()).toBe(true)
    })

    it('AI 面板開啟時 ☰ 仍在 DOM 中（桌面版由 CSS 隱藏）', async () => {
      const { ui } = mountPanel()
      ui.openAiPanel()
      await flushPromises()

      expectVisible('side-panel-toggle')
    })

    it('先選「字幕」，開啟後關閉 AI 面板：回到 side-tab-subtitles 選中', async () => {
      const { ui } = mountPanel()
      await click('side-tab-subtitles')

      ui.openAiPanel()
      await flushPromises()
      expectHiddenButMounted('side-tabs-area')

      ui.closeAiPanel()
      await flushPromises()

      expectVisible('side-tabs-area')
      expect(wrapper.find(q('side-tab-subtitles')).attributes('aria-selected')).toBe('true')
      expect(selected()).toEqual(['false', 'true', 'false'])
      expectVisible('side-content-subtitles')
      expectHiddenButMounted('side-ai')
    })

    it('AI 面板開啟期間，分頁內容不被卸載', async () => {
      const { ui } = mountPanel()
      await click('side-tab-subtitles')
      ui.openAiPanel()
      await flushPromises()

      expect(wrapper.find(q('side-content-lessons')).exists()).toBe(true)
      expect(wrapper.find(q('side-content-subtitles')).exists()).toBe(true)
      expect([mounted.structure, mounted.subtitles]).toEqual([1, 1])
    })

    it('AI 對話保留：開啟、關閉、再開啟，AiAssistantPanel 掛載次數為 1', async () => {
      const { ui } = mountPanel()
      ui.openAiPanel()
      await flushPromises()
      expect(mounted.ai).toBe(1)

      ui.closeAiPanel()
      await flushPromises()
      expectHiddenButMounted('side-ai')
      expect(mounted.ai).toBe(1)

      ui.openAiPanel()
      await flushPromises()
      expectVisible('side-ai')
      expect(mounted.ai).toBe(1)
      expect(wrapper.findAllComponents({ name: 'AiAssistantPanel' })).toHaveLength(1)
    })

    it('掛載時 uiStore.isAiPanelOpen 已為真：直接顯示 AI 面板而不是分頁', async () => {
      const pinia = createPinia()
      setActivePinia(pinia)
      useUiStore().openAiPanel()
      wrapper = mount(PlayerSidePanel, {
        props: { ...baseProps },
        attachTo: document.body,
        global: { plugins: [pinia] },
      })
      await flushPromises()

      expectVisible('side-ai')
      expectHiddenButMounted('side-tabs-area')
      expect(mounted.ai).toBe(1)
    })

    it('AI 面板內的 videoName 跟著 activeVideoFile 變動', async () => {
      const { ui } = mountPanel()
      ui.openAiPanel()
      await flushPromises()

      await wrapper.setProps({ activeVideoFile: 'V2' })

      expect(wrapper.findComponent({ name: 'AiAssistantPanel' }).props('videoName')).toBe('V2')
    })

    it('collapsed 為真時 openAiPanel()：emit update:collapsed 為 [false]', async () => {
      const { ui } = mountPanel({ collapsed: true })
      ui.openAiPanel()
      await flushPromises()

      expect(emittedCollapsed()).toEqual([[false]])
    })

    it('collapsed 為假時 openAiPanel()：沒有 emit update:collapsed', async () => {
      const { ui } = mountPanel({ collapsed: false })
      ui.openAiPanel()
      await flushPromises()

      expect(emittedCollapsed()).toBeUndefined()
    })

    it('collapsed 為真時開啟再關閉 AI 面板：只有開啟那一次 emit update:collapsed [false]', async () => {
      const { ui } = mountPanel({ collapsed: true })
      ui.openAiPanel()
      await flushPromises()
      ui.closeAiPanel()
      await flushPromises()

      expect(emittedCollapsed()).toEqual([[false]])
    })

    it('收合狀態下按 AI助教：父層依 update:collapsed 展開後，AI 面板才看得到', async () => {
      const pinia = createPinia()
      setActivePinia(pinia)
      const ui = useUiStore()
      wrapper = mount(PlayerSidePanel, {
        props: {
          ...baseProps,
          collapsed: true,
          // 模擬 v-model:collapsed 的父層
          'onUpdate:collapsed': (value: boolean) => wrapper.setProps({ collapsed: value }),
        },
        attachTo: document.body,
        global: { plugins: [pinia] },
      })

      ui.openAiPanel()
      await flushPromises()

      expect(root().classes()).not.toContain('is-collapsed')
      expectVisible('side-ai')
      expectHiddenButMounted('side-tabs-area')
    })

    it('收合狀態下 side-ai 被隱藏（父層尚未展開前）', async () => {
      const { ui } = mountPanel({ collapsed: true })
      ui.openAiPanel()
      await flushPromises()

      expectHiddenButMounted('side-ai')
      expectHiddenButMounted('side-tabs-area')
    })
  })

  describe('手機捲動', () => {
    it('matchMedia("(max-width: 1023px)") 符合時，openAiPanel() 後對根元素呼叫一次 scrollIntoView', async () => {
      mobileMatches = true
      const { ui } = mountPanel()
      expect(scrollIntoView).not.toHaveBeenCalled()

      ui.openAiPanel()
      await flushPromises()

      expect(matchMedia).toHaveBeenCalledWith('(max-width: 1023px)')
      expect(scrollIntoView).toHaveBeenCalledTimes(1)
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' })
      expect(scrollIntoView.mock.contexts[0]).toBe(root().element)
    })

    it('matchMedia 不符合時不呼叫 scrollIntoView', async () => {
      mobileMatches = false
      const { ui } = mountPanel()

      ui.openAiPanel()
      await flushPromises()

      expect(scrollIntoView).not.toHaveBeenCalled()
    })

    it('關閉 AI 面板時不捲動；再開啟時再捲動一次', async () => {
      mobileMatches = true
      const { ui } = mountPanel()
      ui.openAiPanel()
      await flushPromises()
      expect(scrollIntoView).toHaveBeenCalledTimes(1)

      ui.closeAiPanel()
      await flushPromises()
      expect(scrollIntoView).toHaveBeenCalledTimes(1)

      ui.openAiPanel()
      await flushPromises()
      expect(scrollIntoView).toHaveBeenCalledTimes(2)
    })

    it('捲動發生在 nextTick 之後：AI 面板開啟後的畫面已更新', async () => {
      mobileMatches = true
      let visibleWhenScrolled: boolean | undefined
      scrollIntoView.mockImplementation(() => {
        visibleWhenScrolled = wrapper.find(q('side-ai')).isVisible()
      })
      const { ui } = mountPanel()

      ui.openAiPanel()
      await flushPromises()

      expect(scrollIntoView).toHaveBeenCalledTimes(1)
      expect(visibleWhenScrolled).toBe(true)
    })
  })

  describe('手機切換課堂', () => {
    const navigateFromList = async (videoFile: string) => {
      wrapper.findComponent({ name: 'CourseStructure' }).vm.$emit('navigate', videoFile)
      await flushPromises()
    }

    it('窄螢幕：選另一堂課（V1 → V2）時仍 emit navigate，並以 { top: 0, behavior: "smooth" } 捲回頁面頂端一次', async () => {
      mobileMatches = true
      mountPanel({ activeVideoFile: 'V1' })
      await flushPromises()

      await navigateFromList('V2')

      expect(wrapper.emitted('navigate')).toEqual([['V2']])
      expect(scrollTo).toHaveBeenCalledTimes(1)
      expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
    })

    it('桌面：選另一堂課只 emit navigate，不捲動', async () => {
      mobileMatches = false
      mountPanel({ activeVideoFile: 'V1' })
      await flushPromises()

      await navigateFromList('V2')

      expect(wrapper.emitted('navigate')).toEqual([['V2']])
      expect(scrollTo).not.toHaveBeenCalled()
    })

    it('窄螢幕：點目前的課堂（V1）不捲動，但仍 emit navigate', async () => {
      mobileMatches = true
      mountPanel({ activeVideoFile: 'V1' })
      await flushPromises()

      await navigateFromList('V1')

      expect(wrapper.emitted('navigate')).toEqual([['V1']])
      expect(scrollTo).not.toHaveBeenCalled()
    })

    it('窄螢幕：課堂切換後（activeVideoFile 改為 V2）再選 V1 又會捲動；每次切換各捲一次', async () => {
      mobileMatches = true
      mountPanel({ activeVideoFile: 'V1' })
      await flushPromises()

      await navigateFromList('V2')
      await wrapper.setProps({ activeVideoFile: 'V2' })
      await navigateFromList('V2')
      expect(scrollTo).toHaveBeenCalledTimes(1)

      await navigateFromList('V1')
      expect(scrollTo).toHaveBeenCalledTimes(2)
      expect(wrapper.emitted('navigate')).toEqual([['V2'], ['V2'], ['V1']])
    })
  })

  describe('AI 面板引用來源跳轉（play-source）', () => {
    const openAi = async () => {
      const { ui } = mountPanel()
      ui.openAiPanel()
      await flushPromises()
      return wrapper.findComponent({ name: 'AiAssistantPanel' })
    }

    it('videoFiles 為 videos 依序取出的 VideoFile，並跟著 videos 變動', async () => {
      const ai = await openAi()
      expect(ai.props('videoFiles')).toEqual(['V1', 'V2'])

      await wrapper.setProps({ videos: [...videos, { ...videos[1]!, CourID: 3, VideoFile: 'V3' }] })
      expect(ai.props('videoFiles')).toEqual(['V1', 'V2', 'V3'])

      await wrapper.setProps({ videos: [] })
      expect(ai.props('videoFiles')).toEqual([])
    })

    it('AI 面板發出 play-source(V2, 125)：元件以兩個參數原樣轉發', async () => {
      const ai = await openAi()

      ai.vm.$emit('play-source', 'V2', 125)

      expect(wrapper.emitted('play-source')).toEqual([['V2', 125]])
    })

    it('秒數為 0 也原樣轉發（不被當成空值丟掉）', async () => {
      const ai = await openAi()

      ai.vm.$emit('play-source', 'V1', 0)

      expect(wrapper.emitted('play-source')).toEqual([['V1', 0]])
    })

    it('窄螢幕：轉發 play-source 並以 { top: 0, behavior: "smooth" } 捲回頁面頂端一次', async () => {
      mobileMatches = true
      const ai = await openAi()
      scrollTo.mockClear()

      ai.vm.$emit('play-source', 'V2', 125)

      expect(wrapper.emitted('play-source')).toEqual([['V2', 125]])
      expect(scrollTo).toHaveBeenCalledTimes(1)
      expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
    })

    it('桌面：只轉發 play-source，不捲動', async () => {
      mobileMatches = false
      const ai = await openAi()

      ai.vm.$emit('play-source', 'V2', 125)

      expect(wrapper.emitted('play-source')).toEqual([['V2', 125]])
      expect(scrollTo).not.toHaveBeenCalled()
    })
  })
})
