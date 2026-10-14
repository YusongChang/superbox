import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import CoursePage from '~/pages/courses/[classId]/[id].vue'
import { useAuthStore } from '~/stores/auth'

// 以 vi.hoisted 建立可被 vi.mock 工廠與測試共用的狀態
const h = vi.hoisted(() => ({
  // 每建立一個 BaseVideoPlayer 替身就記錄一筆
  players: [] as Array<{ uid: number, getPlaybackState: ReturnType<typeof vi.fn> }>,
  // 下一次 getPlaybackState() 的回傳值
  nextState: { time: 0, playing: false } as { time: number, playing: boolean } | null
}))

vi.mock('~/components/player/BaseVideoPlayer.vue', async () => {
  const { defineComponent, h: vh } = await import('vue')
  return {
    default: defineComponent({
      name: 'BaseVideoPlayer',
      props: {
        src: { type: String, default: '' },
        resumeState: { type: Object, default: null }
      },
      emits: ['quality-change', 'play-error', 'loadedmetadata', 'timeupdate', 'ended'],
      setup(_props, { expose }) {
        const getPlaybackState = vi.fn(() => (h.nextState ? { ...h.nextState } : null))
        h.players.push({ uid: h.players.length, getPlaybackState })
        expose({ getPlaybackState, pause: vi.fn(), seek: vi.fn() })
        return () => vh('div', { class: 'player-stub' })
      }
    })
  }
})

vi.mock('~/components/player/CourseStructure.vue', async () => {
  const { defineComponent, h: vh } = await import('vue')
  return {
    default: defineComponent({
      name: 'CourseStructure',
      props: ['videos', 'activeVideoFile', 'classId', 'courseTitle', 'totalDuration', 'globalProgress', 'favoriteIds', 'loading'],
      emits: ['navigate', 'toggle-favorite'],
      setup: () => () => vh('div', { class: 'structure-stub' })
    })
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
  useBackendApi: () => ({ post: postMock, get: vi.fn().mockResolvedValue({ data: '' }) })
}))

const axiosGet = vi.hoisted(() => vi.fn())
vi.mock('axios', () => ({
  default: { get: axiosGet, post: vi.fn(), create: vi.fn() },
  get: axiosGet
}))

vi.mock('~/composables/useSubtitles', () => ({
  useSubtitles: () => ({
    parsedSubtitles: { value: [] },
    getActiveSubtitleIndex: () => -1,
    getActiveSubtitleText: () => '',
    loadSubtitles: vi.fn()
  })
}))

vi.mock('~/composables/useFavoriteCache', () => ({
  useFavoriteCache: () => ({
    isSyncing: { value: false },
    getFavoriteVideoNames: () => [],
    forceRefresh: vi.fn()
  })
}))

vi.mock('~/composables/useProgressCache', () => ({
  useProgressCache: () => ({
    progressData: { value: null },
    getVideoProgress: () => null,
    updateVideoProgress: vi.fn(),
    checkAndRefreshCache: vi.fn().mockResolvedValue(undefined)
  })
}))

vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return { ...actual, useToast: () => ({ add: vi.fn() }) }
})

// 同一堂課兩種畫質；第二堂課供切換課程使用
const PLAY_URLS: Record<string, { play_url: string, play_url_sd: string }> = {
  '/gen/V1': { play_url: '/v1-hd.mp4', play_url_sd: '/v1-sd.mp4' },
  '/gen/V2': { play_url: '/v2-hd.mp4', play_url_sd: '/v2-sd.mp4' }
}

describe('課程播放頁 - 畫質切換傳遞播放狀態給重建的播放器（真實頁面）', () => {
  let errSpy: ReturnType<typeof vi.spyOn>
  let logSpy: ReturnType<typeof vi.spyOn>
  let warnSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    h.players.length = 0
    h.nextState = { time: 3600, playing: true }
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    postMock.mockReset()
    postMock.mockImplementation(async (url: string, body: any) => {
      if (url === '/video-list') {
        return {
          data: {
            error_code: 0,
            VideoS: {
              Video: [
                { CourID: 1, CourName: '科目 老師 第1堂', VideoFile: 'V1', VideoLength: 60, VideoPoints: '' },
                { CourID: 2, CourName: '科目 老師 第2堂', VideoFile: 'V2', VideoLength: 60, VideoPoints: '' }
              ]
            }
          }
        }
      }
      if (url === '/vod/gen-link') {
        return { data: { error_code: 0, gen_path: `/gen/${body.file}` } }
      }
      return { data: { error_code: 0 } }
    })
    axiosGet.mockReset()
    axiosGet.mockImplementation(async (url: string) => {
      const key = Object.keys(PLAY_URLS).find(k => url.endsWith(k))
      return { data: { error_code: 0, ...PLAY_URLS[key!] } }
    })

    const auth = useAuthStore()
    auth.user = { studentpid: 'S1', name: '測試' } as any
  })

  afterEach(() => {
    errSpy.mockRestore()
    logSpy.mockRestore()
    warnSpy.mockRestore()
  })

  const mountPage = async () => {
    const wrapper = await mountSuspended(CoursePage, { route: '/courses/100/SUBJ' })
    await flushPromises()
    await flushPromises()
    return wrapper
  }

  const player = (wrapper: Awaited<ReturnType<typeof mountPage>>) =>
    wrapper.findComponent({ name: 'BaseVideoPlayer' })

  it('初始載入：播放器以 HD 網址建立且 resumeState 為 null', async () => {
    const wrapper = await mountPage()
    const p = player(wrapper)

    expect(p.exists()).toBe(true)
    expect(h.players.length).toBe(1)
    expect(p.props('src')).toMatch(/\/v1-hd\.mp4$/)
    expect(p.props('resumeState')).toBeNull()
    wrapper.unmount()
  })

  it('quality-change：播放器被重建為新實例，src 為 SD，resumeState 等於舊實例 getPlaybackState() 的回傳', async () => {
    const wrapper = await mountPage()
    const old = h.players[0]!
    h.nextState = { time: 3600, playing: true }

    player(wrapper).vm.$emit('quality-change', 'SD')
    await flushPromises()

    expect(old.getPlaybackState).toHaveBeenCalledTimes(1)
    expect(h.players.length).toBe(2)
    const p = player(wrapper)
    expect(p.props('src')).toMatch(/\/v1-sd\.mp4$/)
    expect(p.props('resumeState')).toEqual({ time: 3600, playing: true })
    wrapper.unmount()
  })

  it('同一畫質重複 quality-change：不重建播放器、不擷取狀態', async () => {
    const wrapper = await mountPage()

    player(wrapper).vm.$emit('quality-change', 'HD')
    await flushPromises()

    expect(h.players.length).toBe(1)
    expect(h.players[0]!.getPlaybackState).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('play-error：自動 fallback 到另一畫質，同樣把舊實例狀態交給新實例', async () => {
    const wrapper = await mountPage()
    h.nextState = { time: 1200, playing: false }

    player(wrapper).vm.$emit('play-error')
    await flushPromises()

    expect(h.players[0]!.getPlaybackState).toHaveBeenCalledTimes(1)
    expect(h.players.length).toBe(2)
    const p = player(wrapper)
    expect(p.props('src')).toMatch(/\/v1-sd\.mp4$/)
    expect(p.props('resumeState')).toEqual({ time: 1200, playing: false })
    wrapper.unmount()
  })

  it('新播放器 emit loadedmetadata 後，resumeState prop 變回 null', async () => {
    const wrapper = await mountPage()
    player(wrapper).vm.$emit('quality-change', 'SD')
    await flushPromises()
    expect(player(wrapper).props('resumeState')).toEqual({ time: 3600, playing: true })

    player(wrapper).vm.$emit('loadedmetadata', 7200)
    await flushPromises()

    expect(player(wrapper).props('resumeState')).toBeNull()
    wrapper.unmount()
  })

  it('切換課程：新建立的播放器 resumeState 為 null（即使先前畫質切換尚未載入完成）', async () => {
    const wrapper = await mountPage()
    // 畫質切換後尚未 loadedmetadata，記錄仍在
    player(wrapper).vm.$emit('quality-change', 'SD')
    await flushPromises()
    expect(player(wrapper).props('resumeState')).toEqual({ time: 3600, playing: true })
    const countBefore = h.players.length

    wrapper.findComponent({ name: 'CourseStructure' }).vm.$emit('navigate', 'V2')
    await flushPromises()
    await flushPromises()

    expect(h.players.length).toBeGreaterThan(countBefore)
    const p = player(wrapper)
    expect(p.props('src')).toMatch(/\/v2-sd\.mp4$/)
    expect(p.props('resumeState')).toBeNull()
    wrapper.unmount()
  })

  // 切換課程時，播放網址請求進行中舊播放器仍存活；此時舊播放器發出的事件所寫入的記錄屬於上一堂課
  describe('切換課程期間（播放網址請求未完成）舊播放器觸發畫質事件', () => {
    // 讓「另一堂課」的播放網址請求停在 pending，由測試自行放行
    const holdNewLessonRequest = (wrapper: Awaited<ReturnType<typeof mountPage>>) => {
      const held = `/gen/${(player(wrapper).props('src') as string).includes('/v1-') ? 'V2' : 'V1'}`
      let release!: () => void
      const gate = new Promise<void>((resolve) => { release = resolve })
      axiosGet.mockImplementation(async (url: string) => {
        const key = Object.keys(PLAY_URLS).find(k => url.endsWith(k))
        if (key === held) await gate
        return { data: { error_code: 0, ...PLAY_URLS[key!] } }
      })
      return release
    }

    // 前面的測試會透過 store 殘留作用中的課與畫質，故依目前播放器實際狀態決定要切去哪一課、切到哪個畫質
    const currentTarget = (wrapper: Awaited<ReturnType<typeof mountPage>>) => {
      const src = player(wrapper).props('src') as string
      return {
        oldLesson: src.includes('/v1-') ? 'v1' : 'v2',
        newFile: src.includes('/v1-') ? 'V2' : 'V1',
        newLesson: src.includes('/v1-') ? 'v2' : 'v1',
        otherQuality: src.includes('-sd.mp4') ? 'HD' : 'SD'
      }
    }

    it('pending 期間 quality-change：舊課的記錄不得帶到新課播放器（resumeState 為 null）', async () => {
      const wrapper = await mountPage()
      const release = holdNewLessonRequest(wrapper)
      try {
        const t = currentTarget(wrapper)
        wrapper.findComponent({ name: 'CourseStructure' }).vm.$emit('navigate', t.newFile)
        await flushPromises()
        // 請求仍 pending：尚未建立新課的播放器
        expect(h.players.length).toBe(1)

        h.nextState = { time: 1234, playing: true }
        player(wrapper).vm.$emit('quality-change', t.otherQuality)
        await flushPromises()
        // 前置條件：舊課的另一畫質播放器已重建並拿到該記錄
        expect(h.players.length).toBe(2)
        expect(player(wrapper).props('src')).toContain(`/${t.oldLesson}-`)
        expect(player(wrapper).props('resumeState')).toEqual({ time: 1234, playing: true })
        const countBefore = h.players.length

        release()
        await flushPromises()
        await flushPromises()

        expect(h.players.length).toBeGreaterThan(countBefore)
        const p = player(wrapper)
        expect(p.props('src')).toContain(`/${t.newLesson}-`)
        expect(p.props('resumeState')).toBeNull()
      } finally {
        release()
        await flushPromises()
        wrapper.unmount()
      }
    })

    it('pending 期間 play-error 自動 fallback：舊課的記錄不得帶到新課播放器（resumeState 為 null）', async () => {
      const wrapper = await mountPage()
      const release = holdNewLessonRequest(wrapper)
      try {
        const t = currentTarget(wrapper)
        wrapper.findComponent({ name: 'CourseStructure' }).vm.$emit('navigate', t.newFile)
        await flushPromises()
        expect(h.players.length).toBe(1)

        h.nextState = { time: 1234, playing: true }
        player(wrapper).vm.$emit('play-error')
        await flushPromises()
        expect(h.players.length).toBe(2)
        expect(player(wrapper).props('src')).toContain(`/${t.oldLesson}-`)
        expect(player(wrapper).props('resumeState')).toEqual({ time: 1234, playing: true })
        const countBefore = h.players.length

        release()
        await flushPromises()
        await flushPromises()

        expect(h.players.length).toBeGreaterThan(countBefore)
        const p = player(wrapper)
        expect(p.props('src')).toContain(`/${t.newLesson}-`)
        expect(p.props('resumeState')).toBeNull()
      } finally {
        release()
        await flushPromises()
        wrapper.unmount()
      }
    })

    it('pending 期間舊播放器 play-error 用掉 fallback 後：新課播放器出錯仍可自動 fallback 到另一畫質', async () => {
      const wrapper = await mountPage()
      const release = holdNewLessonRequest(wrapper)
      try {
        const t = currentTarget(wrapper)
        wrapper.findComponent({ name: 'CourseStructure' }).vm.$emit('navigate', t.newFile)
        await flushPromises()
        expect(h.players.length).toBe(1)

        // 舊播放器在等待期間出錯，用掉唯一一次的自動 fallback
        player(wrapper).vm.$emit('play-error')
        await flushPromises()
        expect(h.players.length).toBe(2)
        expect(player(wrapper).props('src')).toContain(`/${t.oldLesson}-`)

        release()
        await flushPromises()
        await flushPromises()

        // 新課播放器已建立
        const countBeforeError = h.players.length
        expect(countBeforeError).toBeGreaterThan(2)
        const newSrc = player(wrapper).props('src') as string
        expect(newSrc).toContain(`/${t.newLesson}-`)

        // 新課播放器出錯：應以新課的另一畫質重建，而非放棄
        player(wrapper).vm.$emit('play-error')
        await flushPromises()

        expect(h.players.length).toBe(countBeforeError + 1)
        const fallbackSrc = player(wrapper).props('src') as string
        expect(fallbackSrc).toContain(`/${t.newLesson}-`)
        expect(fallbackSrc).not.toBe(newSrc)
      } finally {
        release()
        await flushPromises()
        wrapper.unmount()
      }
    })
  })
})
