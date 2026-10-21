import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import CoursePage from '~/pages/courses/[classId]/[id].vue'
import { useAuthStore } from '~/stores/auth'
import { useCourseStore } from '~/stores/course'

// 所有播放器替身共用同一組 seek / pause，方便跨實例（切換課堂後重建）檢查
const h = vi.hoisted(() => ({
  seek: vi.fn(),
  pause: vi.fn(),
  toastAdd: vi.fn(),
}))

vi.mock('~/components/player/BaseVideoPlayer.vue', async () => {
  const { defineComponent, h: vh } = await import('vue')
  return {
    default: defineComponent({
      name: 'BaseVideoPlayer',
      props: {
        src: { type: String, default: '' },
        resumeState: { type: Object, default: null },
      },
      emits: ['quality-change', 'play-error', 'loadedmetadata', 'timeupdate', 'ended'],
      setup(_props, { expose }) {
        expose({ getPlaybackState: vi.fn(() => null), pause: h.pause, seek: h.seek })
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

// V2 在進度快取中有上次觀看位置 99 秒：引用來源跳轉不得使用它
const LAST_WATCHED = 99
vi.mock('~/composables/useProgressCache', () => ({
  useProgressCache: () => ({
    progressData: { value: null },
    getVideoProgress: (_seq: number, file: string) =>
      file === 'V2' ? { now_length: 99, total_length: 3600 } : null,
    updateVideoProgress: vi.fn(),
    checkAndRefreshCache: vi.fn().mockResolvedValue(undefined),
  }),
}))

vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return { ...actual, useToast: () => ({ add: h.toastAdd }) }
})

const PLAY_URLS: Record<string, { play_url: string, play_url_sd: string }> = {
  '/gen/V1': { play_url: '/v1-hd.mp4', play_url_sd: '/v1-sd.mp4' },
  '/gen/V2': { play_url: '/v2-hd.mp4', play_url_sd: '/v2-sd.mp4' },
}

describe('課程播放頁 - AI 引用來源跳轉 play-source（真實頁面）', () => {
  let errSpy: ReturnType<typeof vi.spyOn>
  let logSpy: ReturnType<typeof vi.spyOn>
  let warnSpy: ReturnType<typeof vi.spyOn>
  // 切換到 V2 時 gen-link 是否以「影片未上架」失敗
  let genLinkV2NotFound: boolean
  // 若設定，V2 的 gen-link 會等到此 promise 完成才回應（模擬切換進行中）
  let genLinkV2Gate: Promise<void> | null

  beforeEach(() => {
    h.seek.mockClear()
    h.pause.mockClear()
    h.toastAdd.mockClear()
    genLinkV2NotFound = false
    genLinkV2Gate = null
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
                { CourID: 2, CourName: '科目 老師 第2堂', VideoFile: 'V2', VideoLength: 60, VideoPoints: '' },
              ],
            },
          },
        }
      }
      if (url === '/vod/gen-link') {
        if (body.file === 'V2' && genLinkV2Gate) await genLinkV2Gate
        if (body.file === 'V2' && genLinkV2NotFound) {
          throw Object.assign(new Error('Not Found'), {
            response: { status: 404, data: { error_code: 5 } },
          })
        }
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
    // store 會跨案例殘留，固定從 V1 開始播
    useCourseStore().setActiveVideoFile('V1')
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
  type Wrapper = Awaited<ReturnType<typeof mountPage>>

  const player = (wrapper: Wrapper) => wrapper.findComponent({ name: 'BaseVideoPlayer' })
  const sidePanel = (wrapper: Wrapper) => wrapper.findComponent({ name: 'PlayerSidePanel' })
  const genLinkCalls = () => postMock.mock.calls.filter(c => c[0] === '/vod/gen-link')

  /** 從側欄面板發出 play-source（等同 AI 面板引用來源後的轉發） */
  const playSource = async (wrapper: Wrapper, file: string, seconds: number) => {
    sidePanel(wrapper).vm.$emit('play-source', file, seconds)
    await flushPromises()
    await flushPromises()
  }

  /** 讓目前的播放器載入完成 metadata（切換課堂後 seek 會等到這時才執行） */
  const loadMetadata = async (wrapper: Wrapper, duration = 3600) => {
    player(wrapper).vm.$emit('loadedmetadata', duration)
    await flushPromises()
    await flushPromises()
  }

  it('前置：初始播放 V1，側欄面板存在，gen-link 只請求過 V1', async () => {
    const wrapper = await mountPage()

    expect(sidePanel(wrapper).props('activeVideoFile')).toBe('V1')
    expect(genLinkCalls().map(c => c[1].file)).toEqual(['V1'])
    wrapper.unmount()
  })

  it('同一堂課：seek 到指定秒數、不暫停、不重新請求播放網址', async () => {
    const wrapper = await mountPage()
    await loadMetadata(wrapper)
    h.seek.mockClear()
    h.pause.mockClear()
    const posts = postMock.mock.calls.length
    const gets = axiosGet.mock.calls.length
    const srcBefore = player(wrapper).props('src')

    await playSource(wrapper, 'V1', 120)

    expect(h.seek).toHaveBeenCalledTimes(1)
    expect(h.seek).toHaveBeenCalledWith(120)
    expect(h.pause).not.toHaveBeenCalled()
    expect(genLinkCalls()).toHaveLength(1)
    expect(postMock.mock.calls.length).toBe(posts)
    expect(axiosGet.mock.calls.length).toBe(gets)
    expect(player(wrapper).props('src')).toBe(srcBefore)
    expect(sidePanel(wrapper).props('activeVideoFile')).toBe('V1')
    wrapper.unmount()
  })

  it('同一堂課、秒數 0：仍 seek(0)，不暫停', async () => {
    const wrapper = await mountPage()
    await loadMetadata(wrapper)
    h.seek.mockClear()

    await playSource(wrapper, 'V1', 0)

    expect(h.seek).toHaveBeenCalledTimes(1)
    expect(h.seek).toHaveBeenCalledWith(0)
    expect(h.pause).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('另一堂課（在影片清單內）：同點選該堂課，重新請求 V2 的播放網址並成為作用中影片', async () => {
    const wrapper = await mountPage()
    await loadMetadata(wrapper)

    await playSource(wrapper, 'V2', 120)

    expect(genLinkCalls().map(c => c[1].file)).toEqual(['V1', 'V2'])
    expect(sidePanel(wrapper).props('activeVideoFile')).toBe('V2')
    expect(player(wrapper).props('src')).toMatch(/\/v2-hd\.mp4$/)
    expect(useCourseStore().activeVideoFile).toBe('V2')
    wrapper.unmount()
  })

  it('另一堂課：新影片 metadata 載入後 seek 到指定秒數，而不是進度快取的上次觀看位置', async () => {
    const wrapper = await mountPage()
    await loadMetadata(wrapper)
    h.seek.mockClear()
    h.pause.mockClear()

    await playSource(wrapper, 'V2', 120)
    // metadata 尚未載入：不可提前 seek
    expect(h.seek).not.toHaveBeenCalledWith(120)

    await loadMetadata(wrapper, 3600)

    expect(h.seek).toHaveBeenCalledWith(120)
    expect(h.seek).not.toHaveBeenCalledWith(LAST_WATCHED)
    expect(h.seek.mock.calls.at(-1)).toEqual([120])
    wrapper.unmount()
  })

  it('另一堂課：指定秒數為 0 時從頭播放，不退回快取位置', async () => {
    const wrapper = await mountPage()
    await loadMetadata(wrapper)
    h.seek.mockClear()

    await playSource(wrapper, 'V2', 0)
    await loadMetadata(wrapper, 3600)

    expect(h.seek).not.toHaveBeenCalledWith(LAST_WATCHED)
    expect(h.seek.mock.calls.at(-1)).toEqual([0])
    wrapper.unmount()
  })

  it('不在影片清單內的 VideoFile：不請求播放網址、不 seek、作用中影片不變', async () => {
    const wrapper = await mountPage()
    await loadMetadata(wrapper)
    h.seek.mockClear()
    const posts = postMock.mock.calls.length
    const gets = axiosGet.mock.calls.length
    const srcBefore = player(wrapper).props('src')

    await playSource(wrapper, 'NOT_EXIST', 60)
    await loadMetadata(wrapper)

    expect(h.seek).not.toHaveBeenCalled()
    expect(h.pause).not.toHaveBeenCalled()
    expect(postMock.mock.calls.length).toBe(posts)
    expect(axiosGet.mock.calls.length).toBe(gets)
    expect(genLinkCalls().map(c => c[1].file)).toEqual(['V1'])
    expect(sidePanel(wrapper).props('activeVideoFile')).toBe('V1')
    expect(player(wrapper).props('src')).toBe(srcBefore)
    wrapper.unmount()
  })

  it('切換失敗（gen-link 影片未上架）：回滾到前一支影片，且不 seek 到指定秒數', async () => {
    const wrapper = await mountPage()
    await loadMetadata(wrapper)
    h.seek.mockClear()
    genLinkV2NotFound = true

    await playSource(wrapper, 'V2', 120)

    expect(genLinkCalls().map(c => c[1].file)).toEqual(['V1', 'V2'])
    expect(sidePanel(wrapper).props('activeVideoFile')).toBe('V1')
    expect(useCourseStore().activeVideoFile).toBe('V1')
    expect(player(wrapper).props('src')).toMatch(/\/v1-hd\.mp4$/)

    // 回滾後舊播放器再載入 metadata，也不應被拉到 120 秒
    await loadMetadata(wrapper)
    expect(h.seek).not.toHaveBeenCalledWith(120)
    wrapper.unmount()
  })

  it('切換課堂進行中：play-source 只提示、不請求、不 seek，切換完成後 seek 到上次觀看位置', async () => {
    const wrapper = await mountPage()
    await loadMetadata(wrapper)
    h.seek.mockClear()
    h.toastAdd.mockClear()

    let release!: () => void
    genLinkV2Gate = new Promise<void>((resolve) => {
      release = resolve
    })

    // 經側欄點擊 V2，gen-link 卡在進行中
    sidePanel(wrapper).vm.$emit('navigate', 'V2')
    await flushPromises()
    expect(genLinkCalls().map(c => c[1].file)).toEqual(['V1', 'V2'])
    const posts = postMock.mock.calls.length
    const gets = axiosGet.mock.calls.length

    await playSource(wrapper, 'V2', 120)
    await playSource(wrapper, 'V1', 30)

    const toast = {
      severity: 'info',
      summary: '提示',
      detail: '課堂切換中，請稍後再試',
      life: 3000,
    }
    expect(h.toastAdd).toHaveBeenCalledTimes(2)
    expect(h.toastAdd).toHaveBeenNthCalledWith(1, toast)
    expect(h.toastAdd).toHaveBeenNthCalledWith(2, toast)
    expect(postMock.mock.calls.length).toBe(posts)
    expect(axiosGet.mock.calls.length).toBe(gets)
    expect(h.seek).not.toHaveBeenCalled()

    release()
    await flushPromises()
    await flushPromises()
    await loadMetadata(wrapper, 3600)

    expect(sidePanel(wrapper).props('activeVideoFile')).toBe('V2')
    expect(genLinkCalls().map(c => c[1].file)).toEqual(['V1', 'V2'])
    expect(h.seek).not.toHaveBeenCalledWith(120)
    expect(h.seek).not.toHaveBeenCalledWith(30)
    expect(h.seek.mock.calls.at(-1)).toEqual([LAST_WATCHED])
    wrapper.unmount()
  })

  it('沒有切換進行中：play-source 不顯示切換提示', async () => {
    const wrapper = await mountPage()
    await loadMetadata(wrapper)

    await playSource(wrapper, 'V1', 120)

    expect(h.toastAdd).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
