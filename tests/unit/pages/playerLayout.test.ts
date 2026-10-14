import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import CoursePage from '~/pages/courses/[classId]/[id].vue'
import PlayerToolArea from '~/components/player/PlayerToolArea.vue'
import PlayerSidePanel from '~/components/player/PlayerSidePanel.vue'
import { useAuthStore } from '~/stores/auth'
import { useCourseStore } from '~/stores/course'
import { useUiStore } from '~/stores/ui'

// 沿用 courseQualitySwitch.test.ts 的 mock 組合；PlayerToolArea、PlayerSidePanel 是真實元件，
// 這裡驗證的是播放頁與它們之間的接線
const h = vi.hoisted(() => ({
  // 每建立一個 BaseVideoPlayer 替身就記錄一筆（含可觀察的 pause、seek）
  players: [] as Array<{
    uid: number
    getPlaybackState: ReturnType<typeof vi.fn>
    pause: ReturnType<typeof vi.fn>
    seek: ReturnType<typeof vi.fn>
  }>,
}))

vi.mock('~/components/player/BaseVideoPlayer.vue', async () => {
  const { defineComponent, h: vh } = await import('vue')
  return {
    default: defineComponent({
      name: 'BaseVideoPlayer',
      props: {
        src: { type: String, default: '' },
        resumeState: { type: Object, default: null },
        isTheaterMode: { type: Boolean, default: false },
        isFakeFullscreen: { type: Boolean, default: false },
      },
      emits: [
        'quality-change',
        'play-error',
        'loadedmetadata',
        'timeupdate',
        'ended',
        'toggle-theater',
        'toggle-fake-fullscreen',
        'exit-fake-fullscreen',
      ],
      setup(_props, { expose }) {
        const player = {
          uid: h.players.length,
          getPlaybackState: vi.fn(() => null),
          pause: vi.fn(),
          seek: vi.fn(),
        }
        h.players.push(player)
        expose({
          getPlaybackState: player.getPlaybackState,
          pause: player.pause,
          seek: player.seek,
        })
        return () => vh('div', { class: 'player-stub' })
      },
    }),
  }
})

vi.mock('~/components/player/CourseStructure.vue', async () => {
  const { defineComponent, h: vh } = await import('vue')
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
      setup: () => () => vh('div', { class: 'structure-stub' }),
    }),
  }
})

const heavyStub = vi.hoisted(() => async () => {
  const { defineComponent, h: vh } = await import('vue')
  return { default: defineComponent({ name: 'HeavyChildStub', setup: () => () => vh('div') }) }
})
vi.mock('~/components/player/NoteTaker.vue', heavyStub)
vi.mock('~/components/player/QuizPlayer.vue', heavyStub)
vi.mock('~/components/player/SubtitleHelper.vue', heavyStub)
vi.mock('~/components/player/CourseDescription.vue', heavyStub)
vi.mock('~/components/player/CourseOutline.vue', heavyStub)
vi.mock('~/components/player/AiAssistantPanel.vue', heavyStub)

const postMock = vi.hoisted(() => vi.fn())
vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: postMock, get: vi.fn().mockResolvedValue({ data: '' }) }),
}))

const axiosGet = vi.hoisted(() => vi.fn())
vi.mock('axios', () => ({
  default: { get: axiosGet, post: vi.fn(), create: vi.fn() },
  get: axiosGet,
}))

vi.mock('~/composables/useSubtitles', () => ({
  useSubtitles: () => ({
    parsedSubtitles: { value: [] },
    getActiveSubtitleIndex: () => -1,
    getActiveSubtitleText: () => '',
    loadSubtitles: vi.fn(),
  }),
}))

vi.mock('~/composables/useFavoriteCache', () => ({
  useFavoriteCache: () => ({
    isSyncing: { value: false },
    getFavoriteVideoNames: () => [],
    forceRefresh: vi.fn(),
  }),
}))

vi.mock('~/composables/useProgressCache', () => ({
  useProgressCache: () => ({
    progressData: { value: null },
    getVideoProgress: () => null,
    updateVideoProgress: vi.fn(),
    checkAndRefreshCache: vi.fn().mockResolvedValue(undefined),
  }),
}))

vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ add: vi.fn() }) }
})

// mountSuspended 的 route 選項不會讓元件內的 useRoute() 取得動態參數（params 為空），
// 所以只替換 useRoute（不替換 useRouter），固定提供班級與科目，才能驗證接線傳下去的值
mockNuxtImport('useRoute', async () => {
  const { reactive } = await import('vue')
  const state = reactive({
    path: '/courses/100/SUBJ',
    fullPath: '/courses/100/SUBJ',
    name: 'courses-classId-id',
    params: { classId: '100', id: 'SUBJ' },
    query: {},
    hash: '',
  })
  return () => state
})

// 兩堂課；第二堂供切換課堂使用
const PLAY_URLS: Record<string, { play_url: string; play_url_sd: string }> = {
  '/gen/V1': { play_url: '/v1-hd.mp4', play_url_sd: '/v1-sd.mp4' },
  '/gen/V2': { play_url: '/v2-hd.mp4', play_url_sd: '/v2-sd.mp4' },
}

const q = (id: string) => `[data-testid="${id}"]`

/** 可由測試放行的 Promise：用來讓某個請求停住 */
const deferred = <T = unknown>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('課程播放頁 - 與工具區、右側面板的接線（真實頁面）', () => {
  let current: VueWrapper | undefined
  const theater = () => useState<boolean>('theater-mode', () => false)

  beforeEach(() => {
    h.players.length = 0
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    postMock.mockReset()
    postMock.mockImplementation(async (url: string, body: { file?: string }) => {
      if (url === '/video-list') {
        return {
          data: {
            error_code: 0,
            VideoS: {
              Video: [
                { CourID: 1, CourName: '科目 老師 第1堂', VideoFile: 'V1', VideoLength: 60, VideoPoints: '' },
                { CourID: 2, CourName: '科目 老師 第2堂', VideoFile: 'V2', VideoLength: 60, VideoPoints: '' },
              ],
            },
          },
        }
      }
      if (url === '/vod/gen-link') {
        return { data: { error_code: 0, gen_path: `/gen/${body.file}` } }
      }
      return { data: { error_code: 0 } }
    })
    axiosGet.mockReset()
    axiosGet.mockImplementation(async (url: string) => {
      const key = Object.keys(PLAY_URLS).find((k) => url.endsWith(k))
      return { data: { error_code: 0, ...PLAY_URLS[key!] } }
    })

    const auth = useAuthStore()
    auth.user = { studentpid: 'S1', name: '測試' } as never
    // Nuxt 的 pinia 與 useState 在整個檔案中共用，每個案例都先還原
    useCourseStore().setActiveVideoFile('V1')
    useUiStore().closeAiPanel()
    theater().value = false
  })

  afterEach(() => {
    current?.unmount()
    current = undefined
    document.body.innerHTML = ''
    useUiStore().closeAiPanel()
    theater().value = false
    vi.restoreAllMocks()
  })

  const mountPage = async () => {
    // 掛到 document.body：沒有掛上文件時 happy-dom 不會套用 v-show 的 display: none，isVisible() 會誤判
    const wrapper = await mountSuspended(CoursePage, {
      route: '/courses/100/SUBJ',
      attachTo: document.body,
    })
    current = wrapper
    await flushPromises()
    await flushPromises()
    return wrapper
  }

  const toolArea = (w: VueWrapper) => w.findComponent(PlayerToolArea)
  const sidePanel = (w: VueWrapper) => w.findComponent(PlayerSidePanel)
  const player = (w: VueWrapper) => w.findComponent({ name: 'BaseVideoPlayer' })
  const lastPlayer = () => h.players[h.players.length - 1]!

  /** 暫停某一堂課的播放網址請求，回傳放行函式 */
  const holdLesson = (file: 'V1' | 'V2') => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    axiosGet.mockImplementation(async (url: string) => {
      const key = Object.keys(PLAY_URLS).find((k) => url.endsWith(k))
      if (key === `/gen/${file}`) await gate
      return { data: { error_code: 0, ...PLAY_URLS[key!] } }
    })
    return release
  }

  describe('結構', () => {
    it('有 player-tool-area 與 player-side-panel；沒有 .now-playing-bar、.ai-ask-banner、.content-tabs、.sidebar', async () => {
      const w = await mountPage()

      expect(w.find(q('player-tool-area')).exists()).toBe(true)
      expect(w.find(q('player-side-panel')).exists()).toBe(true)
      expect(toolArea(w).exists()).toBe(true)
      expect(sidePanel(w).exists()).toBe(true)
      expect(w.find('.now-playing-bar').exists()).toBe(false)
      expect(w.find('.ai-ask-banner').exists()).toBe(false)
      expect(w.find('.content-tabs').exists()).toBe(false)
      expect(w.find('.sidebar').exists()).toBe(false)
    })

    it('影片區 .video-player-wrapper 以插槽傳入 PlayerToolArea 的 .tool-stage，播放器在其中，右側面板內沒有影片', async () => {
      const w = await mountPage()

      expect(w.find('.player-tool-area .tool-stage .video-player-wrapper').exists()).toBe(true)
      expect(w.find('.video-player-wrapper .player-stub').exists()).toBe(true)
      expect(w.findAll('.video-player-wrapper')).toHaveLength(1)
      expect(w.find(q('player-side-panel')).find('.video-player-wrapper').exists()).toBe(false)
      expect(w.find(q('tool-panel')).find('.video-player-wrapper').exists()).toBe(false)
    })

    it('課堂分頁的 CourseStructure 在右側面板內，頁面上只有這一份（沒有行動版 Drawer 的第二份）', async () => {
      const w = await mountPage()

      expect(w.findAllComponents({ name: 'CourseStructure' })).toHaveLength(1)
      expect(w.find(q('player-side-panel')).find('.structure-stub').exists()).toBe(true)
    })
  })

  describe('傳給新元件的屬性', () => {
    it('PlayerToolArea 收到 videoName、subjectString、courseSeq、courName、currentTime，hideTools 預設為假', async () => {
      const w = await mountPage()
      const area = toolArea(w)

      expect(area.props('videoName')).toBe('V1')
      expect(area.props('subjectString')).toBe('SUBJ')
      expect(area.props('courseSeq')).toBe('100')
      expect(area.props('courName')).toBe('科目 老師 第1堂')
      expect(area.props('currentTime')).toBe(0)
      expect(area.props('hideTools')).toBe(false)
    })

    it('PlayerSidePanel 收到課堂清單、目前課堂、班級、科目標題、總時數、進度、收藏、時間與收合狀態', async () => {
      const w = await mountPage()
      const panel = sidePanel(w)

      expect(panel.props('videos')).toHaveLength(2)
      expect((panel.props('videos') as Array<{ VideoFile: string }>).map((v) => v.VideoFile)).toEqual([
        'V1',
        'V2',
      ])
      expect(panel.props('activeVideoFile')).toBe('V1')
      expect(panel.props('classId')).toBe('100')
      expect(panel.props('courseSeq')).toBe('100')
      expect(panel.props('courseTitle')).toBe('科目 老師')
      expect(panel.props('subjectName')).toBe('科目 老師')
      expect(panel.props('totalDuration')).toBe('2小時0分')
      expect(panel.props('globalProgress')).toBe(0)
      expect(panel.props('favoriteIds')).toEqual([])
      expect(panel.props('favoriteLoading')).toBe(false)
      expect(panel.props('currentTime')).toBe(0)
      expect(panel.props('collapsed')).toBe(false)
      expect(panel.props('locked')).toBe(false)
    })

    it('播放器 timeupdate 後，播放秒數同時傳給 PlayerToolArea 與 PlayerSidePanel', async () => {
      const w = await mountPage()

      player(w).vm.$emit('timeupdate', 12)
      await flushPromises()

      expect(toolArea(w).props('currentTime')).toBe(12)
      expect(sidePanel(w).props('currentTime')).toBe(12)
    })
  })

  describe('劇院模式', () => {
    it("useState('theater-mode') 為真：PlayerToolArea 收到 hideTools 為真，player-side-panel 不可見", async () => {
      const w = await mountPage()
      expect(w.find(q('player-side-panel')).isVisible()).toBe(true)

      theater().value = true
      await flushPromises()

      expect(toolArea(w).props('hideTools')).toBe(true)
      expect(w.find(q('player-side-panel')).exists()).toBe(true)
      expect(w.find(q('player-side-panel')).isVisible()).toBe(false)
      expect(player(w).props('isTheaterMode')).toBe(true)
      expect(w.find(q('tool-buttons')).exists()).toBe(false)
    })

    it('劇院模式結束後，hideTools 回到假，右側面板與工具按鈕回來', async () => {
      const w = await mountPage()
      theater().value = true
      await flushPromises()

      theater().value = false
      await flushPromises()

      expect(toolArea(w).props('hideTools')).toBe(false)
      expect(w.find(q('player-side-panel')).isVisible()).toBe(true)
      expect(w.find(q('tool-buttons')).exists()).toBe(true)
    })

    it('播放器發出 toggle-theater：進入劇院模式（共用 theater-mode 狀態），再發一次離開', async () => {
      const w = await mountPage()

      player(w).vm.$emit('toggle-theater')
      await flushPromises()
      expect(theater().value).toBe(true)
      expect(toolArea(w).props('hideTools')).toBe(true)

      player(w).vm.$emit('toggle-theater')
      await flushPromises()
      expect(theater().value).toBe(false)
      expect(toolArea(w).props('hideTools')).toBe(false)
    })

    it('劇院模式為真時 uiStore.openAiPanel()：theater-mode 變為假，右側面板回來並顯示 AI 面板', async () => {
      const w = await mountPage()
      const ui = useUiStore()
      theater().value = true
      await flushPromises()
      expect(w.find(q('player-side-panel')).isVisible()).toBe(false)

      ui.openAiPanel()
      await flushPromises()

      expect(theater().value).toBe(false)
      expect(toolArea(w).props('hideTools')).toBe(false)
      expect(w.find(q('player-side-panel')).isVisible()).toBe(true)
      expect(w.find(q('side-ai')).exists()).toBe(true)
      expect(w.find(q('side-ai')).isVisible()).toBe(true)
      expect(ui.isAiPanelOpen).toBe(true)
    })

    it('非劇院模式開啟 AI 面板：theater-mode 維持假', async () => {
      const w = await mountPage()
      const ui = useUiStore()

      ui.openAiPanel()
      await flushPromises()

      expect(theater().value).toBe(false)
      expect(w.find(q('side-ai')).isVisible()).toBe(true)
    })

    it('AI 面板已經開著時，使用者再進入劇院模式：維持劇院模式，不會被強制離開，AI 面板收起', async () => {
      const w = await mountPage()
      const ui = useUiStore()
      ui.openAiPanel()
      await flushPromises()

      theater().value = true
      await flushPromises()

      expect(theater().value).toBe(true)
      expect(ui.isAiPanelOpen).toBe(false)
      expect(toolArea(w).props('hideTools')).toBe(true)
      expect(w.find(q('player-side-panel')).isVisible()).toBe(false)
    })

    it('AI 面板關著時進入劇院模式：isAiPanelOpen 維持假（收起面板不會把它打開）', async () => {
      await mountPage()
      const ui = useUiStore()
      expect(ui.isAiPanelOpen).toBe(false)

      theater().value = true
      await flushPromises()

      expect(theater().value).toBe(true)
      expect(ui.isAiPanelOpen).toBe(false)
    })

    it('AI 面板開著時進入劇院模式後，再按一次頂部列的 AI助教：離開劇院模式並顯示 AI 面板', async () => {
      const w = await mountPage()
      const ui = useUiStore()
      ui.openAiPanel()
      await flushPromises()
      theater().value = true
      await flushPromises()
      // 進入劇院模式時 AI 面板已被收起，所以下一次 toggleAiPanel() 是「關→開」
      expect(ui.isAiPanelOpen).toBe(false)
      expect(theater().value).toBe(true)

      ui.toggleAiPanel()
      await flushPromises()

      expect(ui.isAiPanelOpen).toBe(true)
      expect(theater().value).toBe(false)
      expect(w.find(q('player-side-panel')).isVisible()).toBe(true)
      expect(w.find(q('side-ai')).exists()).toBe(true)
      expect(w.find(q('side-ai')).isVisible()).toBe(true)
    })
  })

  describe('模擬全螢幕', () => {
    it('播放器發出 toggle-fake-fullscreen：hideTools 為真，再發一次回到假', async () => {
      const w = await mountPage()
      expect(toolArea(w).props('hideTools')).toBe(false)

      player(w).vm.$emit('toggle-fake-fullscreen')
      await flushPromises()
      expect(toolArea(w).props('hideTools')).toBe(true)
      expect(player(w).props('isFakeFullscreen')).toBe(true)
      expect(w.find('.fake-fullscreen-mode').exists()).toBe(true)

      player(w).vm.$emit('toggle-fake-fullscreen')
      await flushPromises()
      expect(toolArea(w).props('hideTools')).toBe(false)
      expect(player(w).props('isFakeFullscreen')).toBe(false)
      expect(w.find('.fake-fullscreen-mode').exists()).toBe(false)
    })

    it('播放器發出 exit-fake-fullscreen：hideTools 回到假', async () => {
      const w = await mountPage()
      player(w).vm.$emit('toggle-fake-fullscreen')
      await flushPromises()
      expect(toolArea(w).props('hideTools')).toBe(true)

      player(w).vm.$emit('exit-fake-fullscreen')
      await flushPromises()

      expect(toolArea(w).props('hideTools')).toBe(false)
    })

    it('模擬全螢幕只影響 hideTools，不會把 theater-mode 改成真', async () => {
      const w = await mountPage()

      player(w).vm.$emit('toggle-fake-fullscreen')
      await flushPromises()

      expect(theater().value).toBe(false)
      expect(w.find(q('player-side-panel')).exists()).toBe(true)
    })

    it('開著電子筆記進入模擬全螢幕：按鈕與面板隱藏；離開後回到原本開啟的電子筆記', async () => {
      const w = await mountPage()
      await w.find(q('tool-btn-notes')).trigger('click')
      expect(w.find(q('tool-panel')).isVisible()).toBe(true)

      player(w).vm.$emit('toggle-fake-fullscreen')
      await flushPromises()
      expect(w.find(q('tool-buttons')).exists()).toBe(false)
      expect(w.find(q('tool-panel')).isVisible()).toBe(false)

      player(w).vm.$emit('toggle-fake-fullscreen')
      await flushPromises()
      expect(w.find(q('tool-buttons')).exists()).toBe(true)
      expect(w.find(q('tool-panel')).isVisible()).toBe(true)
      expect(w.find(q('tool-panel-title')).text()).toBe('電子筆記')
      expect(w.find(q('tool-btn-notes')).attributes('aria-pressed')).toBe('true')
    })
  })

  // [id].vue 的 16:9 規則的選擇器開頭是
  // .player-page:not(.fake-fullscreen-mode) > .player-page .video-player-wrapper，依賴兩個結構：
  // 模擬全螢幕的類別只在外層 .player-page，內層 .player-page 是外層的直接子元素
  describe('外層與內層 .player-page 的結構（16:9 規則的選擇器依賴它）', () => {
    const RULE_ANCHOR =
      '.player-page:not(.fake-fullscreen-mode) > .player-page .video-player-wrapper'

    /** 頁面上恰有兩層 .player-page：依文件順序，第一個是外層（頁面根元素），第二個是內層 */
    const pageLayers = () => {
      const layers = Array.from(document.querySelectorAll<HTMLElement>('.player-page'))
      expect(layers).toHaveLength(2)
      return { outer: layers[0]!, inner: layers[1]! }
    }

    it('非模擬全螢幕：外層沒有 fake-fullscreen-mode，內層是它的直接子元素並包住影片區，選擇器對影片區成立', async () => {
      await mountPage()

      const { outer, inner } = pageLayers()
      expect(outer.classList.contains('fake-fullscreen-mode')).toBe(false)
      expect(inner.classList.contains('fake-fullscreen-mode')).toBe(false)
      expect(inner.parentElement).toBe(outer)
      const videoWrapper = inner.querySelector('.video-player-wrapper')
      expect(videoWrapper).not.toBeNull()
      expect(document.querySelector(RULE_ANCHOR)).toBe(videoWrapper)
    })

    it('模擬全螢幕：fake-fullscreen-mode 在外層、不在內層，內層仍是外層的直接子元素，選擇器對影片區不成立；離開後恢復', async () => {
      const w = await mountPage()

      player(w).vm.$emit('toggle-fake-fullscreen')
      await flushPromises()

      const { outer, inner } = pageLayers()
      expect(outer.classList.contains('fake-fullscreen-mode')).toBe(true)
      expect(inner.classList.contains('fake-fullscreen-mode')).toBe(false)
      expect(inner.parentElement).toBe(outer)
      const videoWrapper = inner.querySelector('.video-player-wrapper')
      expect(videoWrapper).not.toBeNull()
      expect(document.querySelector(RULE_ANCHOR)).toBeNull()

      player(w).vm.$emit('toggle-fake-fullscreen')
      await flushPromises()

      expect(pageLayers().outer.classList.contains('fake-fullscreen-mode')).toBe(false)
      expect(document.querySelector(RULE_ANCHOR)).toBe(videoWrapper)
    })
  })

  describe('切換課堂與鎖定', () => {
    it('PlayerSidePanel 的 locked 等於切換課堂中或影片載入中：平時為假，切換課堂期間為真，完成後為假', async () => {
      const w = await mountPage()
      expect(sidePanel(w).props('locked')).toBe(false)
      expect(w.find(q('side-content-lessons')).classes()).not.toContain('is-locked')

      const release = holdLesson('V2')
      try {
        w.findComponent({ name: 'CourseStructure' }).vm.$emit('navigate', 'V2')
        await flushPromises()

        expect(sidePanel(w).props('locked')).toBe(true)
        expect(w.find(q('side-content-lessons')).classes()).toContain('is-locked')
      } finally {
        release()
      }
      await flushPromises()
      await flushPromises()

      expect(sidePanel(w).props('locked')).toBe(false)
      expect(w.find(q('side-content-lessons')).classes()).not.toContain('is-locked')
    })

    it('切換課堂時儲存播放進度還沒完成：locked 為真、side-content-lessons 有 is-locked，此時 /vod/gen-link 尚未送出；儲存與切換完成後 locked 為假', async () => {
      const w = await mountPage()
      // savePlayRecord 在播放秒數為 0 時會直接略過，要先有播放秒數才會送出 /play-record/save
      player(w).vm.$emit('timeupdate', 30)
      await flushPromises()

      const save = deferred<unknown>()
      const respond = postMock.getMockImplementation()!
      postMock.mockImplementation((url: string, body: { file?: string }) =>
        url === '/play-record/save' ? save.promise : respond(url, body),
      )
      const saveCalls = () => postMock.mock.calls.filter(([url]) => url === '/play-record/save')
      const genLinkCalls = () => postMock.mock.calls.filter(([url]) => url === '/vod/gen-link')
      // 初次載入 V1 時已經送出過一次 /vod/gen-link
      const genLinkBefore = genLinkCalls().length
      expect(sidePanel(w).props('locked')).toBe(false)

      try {
        w.findComponent({ name: 'CourseStructure' }).vm.$emit('navigate', 'V2')
        await flushPromises()

        // 儲存請求已送出、停在那裡；這段期間 videoLoading 還是假，清單必須靠「切換課堂中」鎖住
        expect(saveCalls()).toHaveLength(1)
        expect(genLinkCalls()).toHaveLength(genLinkBefore)
        expect(sidePanel(w).props('activeVideoFile')).toBe('V1')
        expect(sidePanel(w).props('locked')).toBe(true)
        expect(w.find(q('side-content-lessons')).classes()).toContain('is-locked')
      } finally {
        save.resolve({ data: { error_code: 0 } })
      }
      await flushPromises()
      await flushPromises()

      expect(genLinkCalls()).toHaveLength(genLinkBefore + 1)
      expect(genLinkCalls().at(-1)![1]).toMatchObject({ file: 'V2' })
      expect(sidePanel(w).props('activeVideoFile')).toBe('V2')
      expect(sidePanel(w).props('locked')).toBe(false)
      expect(w.find(q('side-content-lessons')).classes()).not.toContain('is-locked')
    })

    it('CourseStructure 發出 navigate：切換課堂，兩個新元件都收到新的 activeVideoFile', async () => {
      const w = await mountPage()

      w.findComponent({ name: 'CourseStructure' }).vm.$emit('navigate', 'V2')
      await flushPromises()
      await flushPromises()

      expect(sidePanel(w).props('activeVideoFile')).toBe('V2')
      expect(toolArea(w).props('videoName')).toBe('V2')
      expect(toolArea(w).props('courName')).toBe('科目 老師 第2堂')
      expect(player(w).props('src')).toMatch(/\/v2-hd\.mp4$/)
    })

    it('切換課堂時，已開啟的工具面板維持開啟', async () => {
      const w = await mountPage()
      await w.find(q('tool-btn-quiz')).trigger('click')
      expect(w.find(q('tool-panel')).isVisible()).toBe(true)

      w.findComponent({ name: 'CourseStructure' }).vm.$emit('navigate', 'V2')
      await flushPromises()
      await flushPromises()

      expect(w.find(q('tool-panel')).isVisible()).toBe(true)
      expect(w.find(q('tool-panel-title')).text()).toBe('隨堂測驗')
    })
  })

  describe('事件轉交', () => {
    it('PlayerToolArea 發出 jump(42)：播放器暫停並跳到 42 秒，播放秒數更新', async () => {
      const w = await mountPage()
      const active = lastPlayer()

      toolArea(w).vm.$emit('jump', 42)
      await flushPromises()

      expect(active.pause).toHaveBeenCalledTimes(1)
      expect(active.seek).toHaveBeenCalledTimes(1)
      expect(active.seek).toHaveBeenCalledWith(42)
      expect(toolArea(w).props('currentTime')).toBe(42)
      expect(sidePanel(w).props('currentTime')).toBe(42)
    })

    it('PlayerSidePanel 發出 jump(7)：同樣由播放器跳到 7 秒', async () => {
      const w = await mountPage()
      const active = lastPlayer()

      sidePanel(w).vm.$emit('jump', 7)
      await flushPromises()

      expect(active.seek).toHaveBeenCalledTimes(1)
      expect(active.seek).toHaveBeenCalledWith(7)
      expect(toolArea(w).props('currentTime')).toBe(7)
    })

    it('PlayerSidePanel 發出 toggle-favorite：收藏清單即時更新並呼叫收藏 API', async () => {
      const w = await mountPage()
      expect(sidePanel(w).props('favoriteIds')).toEqual([])

      sidePanel(w).vm.$emit('toggle-favorite', 'V2')
      await flushPromises()

      expect(postMock).toHaveBeenCalledWith('/favorite-list/save', {
        subject_string: 'SUBJ',
        course_seq: 100,
        video_name: 'V2',
      })
      expect(sidePanel(w).props('favoriteIds')).toEqual(['V2'])
      expect(sidePanel(w).props('favoriteLoading')).toBe(false)
    })
  })

  describe('右側面板收合', () => {
    it('點 side-panel-toggle 後 player-side-panel 有 is-collapsed；再點一次恢復', async () => {
      const w = await mountPage()
      expect(w.find(q('player-side-panel')).classes()).not.toContain('is-collapsed')
      expect(w.find('.player-layout').classes()).not.toContain('side-collapsed')

      await w.find(q('side-panel-toggle')).trigger('click')
      expect(w.find(q('player-side-panel')).classes()).toContain('is-collapsed')
      expect(sidePanel(w).props('collapsed')).toBe(true)
      expect(w.find('.player-layout').classes()).toContain('side-collapsed')

      await w.find(q('side-panel-toggle')).trigger('click')
      expect(w.find(q('player-side-panel')).classes()).not.toContain('is-collapsed')
      expect(w.find('.player-layout').classes()).not.toContain('side-collapsed')
    })

    it('收合狀態下開啟 AI 面板：右側面板自動展開並顯示 AI 面板', async () => {
      const w = await mountPage()
      const ui = useUiStore()
      await w.find(q('side-panel-toggle')).trigger('click')
      expect(w.find(q('player-side-panel')).classes()).toContain('is-collapsed')

      ui.openAiPanel()
      await flushPromises()

      expect(w.find(q('player-side-panel')).classes()).not.toContain('is-collapsed')
      expect(w.find(q('side-ai')).isVisible()).toBe(true)
    })
  })

  describe('AI 面板的生命週期', () => {
    it('頁面卸載後 uiStore.isAiPanelOpen 為假', async () => {
      const w = await mountPage()
      const ui = useUiStore()
      ui.openAiPanel()
      await flushPromises()
      expect(ui.isAiPanelOpen).toBe(true)

      w.unmount()
      current = undefined

      expect(ui.isAiPanelOpen).toBe(false)
    })

    it('AI 面板本來就是關閉的頁面卸載後仍為假', async () => {
      const w = await mountPage()
      const ui = useUiStore()
      expect(ui.isAiPanelOpen).toBe(false)

      w.unmount()
      current = undefined

      expect(ui.isAiPanelOpen).toBe(false)
    })
  })
})
