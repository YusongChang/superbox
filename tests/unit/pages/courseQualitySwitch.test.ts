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
  nextState: { time: 0, playing: false } as { time: number, playing: boolean } | null,
  toastAdd: vi.fn(),
  // 下一次 refreshIfStale() 的回傳值：播放器認為連結是否已過舊
  linkStale: false,
  // 瀏覽器是否支援 ClearKey（決定播放網址的請求要不要 DASH）
  clearKeySupported: false,
  // 瀏覽器播 HLS 用哪一種播放器（播放網址的請求帶 hls=）
  hlsEngine: null as 'mse' | 'native' | null
}))

vi.mock('~/utils/clearKey', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/utils/clearKey')>()),
  clearKeySupported: () => Promise.resolve(h.clearKeySupported)
}))

vi.mock('~/utils/hlsEngine', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/utils/hlsEngine')>()),
  hlsEngine: () => h.hlsEngine
}))

vi.mock('~/components/player/BaseVideoPlayer.vue', async () => {
  const { defineComponent, h: vh } = await import('vue')
  return {
    default: defineComponent({
      name: 'BaseVideoPlayer',
      props: {
        src: { type: String, default: '' },
        resumeState: { type: Object, default: null },
        linkExpiresAt: { type: Number, default: null },
        refreshLink: { type: Function, default: null }
      },
      emits: ['quality-change', 'play-error', 'loadedmetadata', 'timeupdate', 'ended'],
      setup(_props, { expose }) {
        const getPlaybackState = vi.fn(() => (h.nextState ? { ...h.nextState } : null))
        h.players.push({ uid: h.players.length, getPlaybackState })
        expose({ getPlaybackState, pause: vi.fn(), seek: vi.fn(), refreshIfStale: () => h.linkStale })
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
vi.mock('~/components/player/AiAssistantModal.vue', heavyStub)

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
  return { ...actual, useToast: () => ({ add: h.toastAdd }) }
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

  describe('DASH 要瀏覽器支援 ClearKey 才要（播放網址的請求帶 dash=1）', () => {
    const playUrlRequests = () => axiosGet.mock.calls.map(c => String(c[0]))

    beforeEach(() => {
      axiosGet.mockImplementation(async (url: string) => {
        const key = Object.keys(PLAY_URLS).find(k => url.split('?')[0]!.endsWith(k))
        return { data: { error_code: 0, ...PLAY_URLS[key!] } }
      })
    })

    afterEach(() => {
      h.clearKeySupported = false
      h.hlsEngine = null
    })

    it('瀏覽器支援 ClearKey：請求帶 dash=1，播放器照樣拿到連結', async () => {
      h.clearKeySupported = true
      const wrapper = await mountPage()
      expect(playUrlRequests()[0]).toMatch(/\/gen\/V1\?dash=1$/)
      expect(player(wrapper).props('src')).toMatch(/\/v1-hd\.mp4$/)
      wrapper.unmount()
    })

    it('瀏覽器不支援 ClearKey：請求不帶 dash', async () => {
      const wrapper = await mountPage()
      expect(playUrlRequests()[0]).toMatch(/\/gen\/V1$/)
      wrapper.unmount()
    })

    it('走 MSE 的瀏覽器：請求帶 hls=mse，和 dash=1 一起', async () => {
      h.clearKeySupported = true
      h.hlsEngine = 'mse'
      const wrapper = await mountPage()
      expect(playUrlRequests()[0]).toMatch(/\/gen\/V1\?dash=1&hls=mse$/)
      wrapper.unmount()
    })

    it('用原生播放器的瀏覽器：請求帶 hls=native', async () => {
      h.hlsEngine = 'native'
      const wrapper = await mountPage()
      expect(playUrlRequests()[0]).toMatch(/\/gen\/V1\?hls=native$/)
      wrapper.unmount()
    })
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

  describe('連結換新', () => {
    const SIX_HOURS_SECONDS = 6 * 60 * 60
    let genCount = 0
    let held: Promise<void> | null = null

    // 每次取連結都發新的 unique_id；伺服器時鐘比裝置快 1 小時，驗證到期時間以伺服器為準
    const serverNow = () => Date.now() + 60 * 60 * 1000

    beforeEach(() => {
      genCount = 0
      held = null
      h.linkStale = false
      h.toastAdd.mockClear()
      axiosGet.mockImplementation(async (url: string) => {
        const file = url.endsWith('/gen/V2') ? 'V2' : 'V1'
        const n = ++genCount
        const exp = Math.floor(serverNow() / 1000) + SIX_HOURS_SECONDS
        const headers = { date: new Date(serverNow()).toUTCString() }
        if (held) await held
        const query = `lesson=${file}&unique_id=u${n}&exp=${exp}`
        return {
          headers,
          data: {
            error_code: 0,
            play_url: `/backend/check.php?${query}`,
            play_url_sd: `/backend/check.php?${query}&sd=1`
          }
        }
      })
    })

    const genLinkCalls = () => postMock.mock.calls.filter(c => c[0] === '/vod/gen-link').length
    const refresh = (wrapper: Awaited<ReturnType<typeof mountPage>>) =>
      (player(wrapper).props('refreshLink') as () => Promise<void>)()

    it('初次載入：把換算成裝置時間的到期時間交給播放器', async () => {
      const wrapper = await mountPage()
      const expected = Date.now() + SIX_HOURS_SECONDS * 1000

      expect(Math.abs((player(wrapper).props('linkExpiresAt') as number) - expected)).toBeLessThan(5000)
      wrapper.unmount()
    })

    it('換連結：重新取連結，同一個播放器收到新網址與新到期時間，不重建', async () => {
      const wrapper = await mountPage()
      const countBefore = h.players.length
      const oldSrc = player(wrapper).props('src') as string
      const gensBefore = genLinkCalls()

      await refresh(wrapper)
      await flushPromises()

      expect(genLinkCalls()).toBe(gensBefore + 1)
      expect(h.players.length).toBe(countBefore)
      const p = player(wrapper)
      expect(p.props('src')).not.toBe(oldSrc)
      expect(p.props('src')).toContain(`unique_id=u${genCount}`)
      expect(p.props('linkExpiresAt')).toBeGreaterThan(Date.now())
      wrapper.unmount()
    })

    it('換連結：維持目前的畫質', async () => {
      const wrapper = await mountPage()
      const wasSd = (player(wrapper).props('src') as string).includes('sd=1')

      await refresh(wrapper)
      await flushPromises()

      expect((player(wrapper).props('src') as string).includes('sd=1')).toBe(wasSd)
      wrapper.unmount()
    })

    it('換連結後：換畫質用的也是新連結', async () => {
      const wrapper = await mountPage()
      const wasSd = (player(wrapper).props('src') as string).includes('sd=1')

      await refresh(wrapper)
      await flushPromises()
      player(wrapper).vm.$emit('quality-change', wasSd ? 'HD' : 'SD')
      await flushPromises()

      expect(player(wrapper).props('src')).toContain(`unique_id=u${genCount}`)
      wrapper.unmount()
    })

    it('換連結不重置自動切換畫質的次數：出錯會先換連結，重置的話壞掉的影片會無限重試', async () => {
      const wrapper = await mountPage()
      player(wrapper).vm.$emit('play-error')
      await flushPromises()

      await refresh(wrapper)
      await flushPromises()
      const countBefore = h.players.length
      player(wrapper).vm.$emit('play-error')
      await flushPromises()

      expect(h.players.length).toBe(countBefore)
      wrapper.unmount()
    })

    it('自動切換畫質後播放器拿掉過期連結：收起切換中遮罩，學員才點得到播放鈕', async () => {
      const wrapper = await mountPage()
      player(wrapper).vm.$emit('play-error')
      await flushPromises()
      expect(wrapper.find('.quality-switching-overlay').exists()).toBe(true)

      player(wrapper).vm.$emit('link-removed')
      await flushPromises()

      expect(wrapper.find('.quality-switching-overlay').exists()).toBe(false)
      wrapper.unmount()
    })

    it('換連結後：播放器拿到新連結的到期時間，否則會一直覺得連結快到期而不斷重取', async () => {
      const wrapper = await mountPage()
      const before = player(wrapper).props('linkExpiresAt') as number
      const oneHourLater = Date.now() + 60 * 60 * 1000
      const clock = vi.spyOn(Date, 'now').mockReturnValue(oneHourLater)

      await refresh(wrapper)
      await flushPromises()
      clock.mockRestore()

      expect(player(wrapper).props('linkExpiresAt')).toBeGreaterThanOrEqual(before + 60 * 60 * 1000)
      wrapper.unmount()
    })

    it('一開始就取不到連結，播放器沒有影片：不送空檔名的請求，回報失敗', async () => {
      const original = postMock.getMockImplementation()!
      postMock.mockImplementation(async (url: string, body: any) => {
        if (url === '/vod/gen-link') {
          throw Object.assign(new Error('server error'), { response: { status: 500 } })
        }
        return original(url, body)
      })
      const wrapper = await mountPage()
      postMock.mockClear()

      await expect(refresh(wrapper)).rejects.toThrow()

      expect(postMock.mock.calls.filter(([url]: any[]) => url === '/vod/gen-link')).toEqual([])
      wrapper.unmount()
    })

    it('連結已過舊時換畫質：不用舊連結重建播放器，換新時一併套用新畫質', async () => {
      const wrapper = await mountPage()
      const src = player(wrapper).props('src') as string
      const wasSd = src.includes('sd=1')
      const countBefore = h.players.length
      h.linkStale = true

      player(wrapper).vm.$emit('quality-change', wasSd ? 'HD' : 'SD')
      await flushPromises()
      expect(h.players.length).toBe(countBefore)
      expect(player(wrapper).props('src')).toBe(src)

      await refresh(wrapper)
      await flushPromises()

      expect(h.players.length).toBe(countBefore)
      const newSrc = player(wrapper).props('src') as string
      expect(newSrc).toContain(`unique_id=u${genCount}`)
      expect(newSrc.includes('sd=1')).toBe(!wasSd)
      wrapper.unmount()
    })

    it('取連結途中切到另一畫質又切回來：播放器已重建過，丟棄回來的連結', async () => {
      const wrapper = await mountPage()
      const wasSd = (player(wrapper).props('src') as string).includes('sd=1')
      let release!: () => void
      held = new Promise<void>((resolve) => { release = resolve })

      const refreshing = refresh(wrapper)
      await flushPromises()

      player(wrapper).vm.$emit('quality-change', wasSd ? 'HD' : 'SD')
      await flushPromises()
      player(wrapper).vm.$emit('quality-change', wasSd ? 'SD' : 'HD')
      await flushPromises()
      const rebuiltSrc = player(wrapper).props('src') as string

      release()
      await refreshing
      await flushPromises()

      expect(player(wrapper).props('src')).toBe(rebuiltSrc)
      wrapper.unmount()
    })

    it('換課失敗後換連結：取的仍是播放器正在播的那堂課', async () => {
      const wrapper = await mountPage()
      const src = player(wrapper).props('src') as string
      const shownFile = src.includes('lesson=V1') ? 'V1' : 'V2'
      const otherFile = shownFile === 'V1' ? 'V2' : 'V1'
      const original = postMock.getMockImplementation()!
      postMock.mockImplementation(async (url: string, body: any) => {
        if (url === '/vod/gen-link' && body.file === otherFile) {
          throw Object.assign(new Error('server error'), { response: { status: 500 } })
        }
        return original(url, body)
      })

      wrapper.findComponent({ name: 'CourseStructure' }).vm.$emit('navigate', otherFile)
      await flushPromises()
      await flushPromises()
      expect(player(wrapper).props('src')).toBe(src)

      await refresh(wrapper)
      await flushPromises()

      const newSrc = player(wrapper).props('src') as string
      expect(newSrc).not.toBe(src)
      expect(newSrc).toContain(`lesson=${shownFile}`)
      wrapper.unmount()
    })

    it('正在換課：不替舊播放器取連結', async () => {
      const wrapper = await mountPage()
      const src = player(wrapper).props('src') as string
      const newFile = src.includes('lesson=V1') ? 'V2' : 'V1'
      let release!: () => void
      held = new Promise<void>((resolve) => { release = resolve })

      wrapper.findComponent({ name: 'CourseStructure' }).vm.$emit('navigate', newFile)
      await flushPromises()
      const gensBefore = genLinkCalls()

      await refresh(wrapper)
      await flushPromises()

      expect(genLinkCalls()).toBe(gensBefore)
      expect(player(wrapper).props('src')).toBe(src)

      release()
      await flushPromises()
      await flushPromises()
      wrapper.unmount()
    })

    it('取連結途中換了課：丟棄回來的舊課連結', async () => {
      const wrapper = await mountPage()
      const src = player(wrapper).props('src') as string
      const oldFile = src.includes('lesson=V1') ? 'V1' : 'V2'
      const newFile = oldFile === 'V1' ? 'V2' : 'V1'
      let release!: () => void
      held = new Promise<void>((resolve) => { release = resolve })

      const refreshing = refresh(wrapper)
      await flushPromises()
      held = null

      wrapper.findComponent({ name: 'CourseStructure' }).vm.$emit('navigate', newFile)
      await flushPromises()
      await flushPromises()
      const newSrc = player(wrapper).props('src') as string
      expect(newSrc).toContain(`lesson=${newFile}`)

      release()
      await refreshing
      await flushPromises()

      expect(player(wrapper).props('src')).toBe(newSrc)
      wrapper.unmount()
    })

    it('取連結途中換了畫質：丟棄回來的連結，新播放器不被換掉網址', async () => {
      const wrapper = await mountPage()
      const wasSd = (player(wrapper).props('src') as string).includes('sd=1')
      let release!: () => void
      held = new Promise<void>((resolve) => { release = resolve })

      const refreshing = refresh(wrapper)
      await flushPromises()

      player(wrapper).vm.$emit('quality-change', wasSd ? 'HD' : 'SD')
      await flushPromises()
      const rebuiltSrc = player(wrapper).props('src') as string

      release()
      await refreshing
      await flushPromises()

      expect(player(wrapper).props('src')).toBe(rebuiltSrc)
      wrapper.unmount()
    })

    it('取連結失敗：把錯誤交給播放器，不顯示未上架提示、不動目前的網址', async () => {
      const wrapper = await mountPage()
      const src = player(wrapper).props('src') as string
      h.toastAdd.mockClear()
      axiosGet.mockImplementation(async () => {
        throw Object.assign(new Error('not found'), { response: { status: 404, data: { error_code: 5 } } })
      })

      await expect(refresh(wrapper)).rejects.toThrow()
      await flushPromises()

      expect(h.toastAdd).not.toHaveBeenCalled()
      expect(player(wrapper).props('src')).toBe(src)
      wrapper.unmount()
    })

    it('gen-link 回 404：把錯誤交給播放器，不顯示未上架提示', async () => {
      const wrapper = await mountPage()
      h.toastAdd.mockClear()
      const original = postMock.getMockImplementation()!
      postMock.mockImplementation(async (url: string, body: any) => {
        if (url === '/vod/gen-link') {
          throw Object.assign(new Error('not found'), { response: { status: 404, data: { error_code: 5 } } })
        }
        return original(url, body)
      })

      await expect(refresh(wrapper)).rejects.toThrow()
      await flushPromises()

      expect(h.toastAdd).not.toHaveBeenCalled()
      wrapper.unmount()
    })
  })

  // ERP 沒有這個科目的影片時，video-list 回 error_code 3。後端原本用 502 回，之後改成 200，前端兩種都要認得。
  describe('影片列表 error_code 3：尚未開課', () => {
    const answerVideoList = (reply: () => Promise<unknown>) => {
      const original = postMock.getMockImplementation()!
      postMock.mockImplementation(async (url: string, body: any) => (url === '/video-list' ? reply() : original(url, body)))
    }
    const httpError = (status: number, data: object) =>
      Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data } })
    const shownError = (wrapper: Awaited<ReturnType<typeof mountPage>>) => wrapper.find('.error-state').text()
    const genLinkCalls = () => postMock.mock.calls.filter(([url]: any[]) => url === '/vod/gen-link').length

    it('後端回 200、error_code 3：顯示「尚未開課」，不取播放連結', async () => {
      answerVideoList(async () => ({ data: { error_code: 3, message: 'ERP 未回傳 VideoS' } }))
      const wrapper = await mountPage()

      expect(shownError(wrapper)).toContain('尚未開課')
      expect(genLinkCalls()).toBe(0)
      wrapper.unmount()
    })

    it('舊後端回 502、error_code 3：同樣顯示「尚未開課」', async () => {
      answerVideoList(async () => { throw httpError(502, { error_code: 3, message: 'ERP 未回傳 VideoS' }) })
      const wrapper = await mountPage()

      expect(shownError(wrapper)).toContain('尚未開課')
      expect(genLinkCalls()).toBe(0)
      wrapper.unmount()
    })

    it('ERP 真的失敗（502、error_code 1）：顯示「無法載入影片列表」', async () => {
      answerVideoList(async () => { throw httpError(502, { error_code: 1, message: 'ERP 連線失敗' }) })
      const wrapper = await mountPage()

      expect(shownError(wrapper)).toContain('無法載入影片列表')
      wrapper.unmount()
    })
  })
})
