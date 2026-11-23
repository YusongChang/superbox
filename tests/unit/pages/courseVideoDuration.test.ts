import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import CoursePage from '~/pages/courses/[classId]/[id].vue'
import { useAuthStore } from '~/stores/auth'

const h = vi.hoisted(() => ({
  // 影片編碼 → 播放紀錄（供進度快取的替身回傳）
  records: {} as Record<string, { now_length: number, total_length: number }>,
  toastAdd: vi.fn()
}))

vi.mock('~/utils/clearKey', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/utils/clearKey')>()),
  clearKeySupported: () => Promise.resolve(false)
}))

vi.mock('~/utils/hlsEngine', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/utils/hlsEngine')>()),
  hlsEngine: () => null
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
        expose({ getPlaybackState: () => null, pause: vi.fn(), seek: vi.fn(), refreshIfStale: () => false })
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
    getVideoProgress: (_seq: number, name: string) => h.records[name] ?? null,
    updateVideoProgress: vi.fn(),
    checkAndRefreshCache: vi.fn().mockResolvedValue(undefined)
  })
}))

vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return { ...actual, useToast: () => ({ add: h.toastAdd }) }
})

type DurationReply = () => Promise<any>

describe('課程播放頁 - 影片長度（API 為主，播放器為備案，一律以秒存）', () => {
  let spies: Array<ReturnType<typeof vi.spyOn>>
  // 影片長度 API 的回覆；各測試可替換
  let durationReply: DurationReply

  const okReply = (): DurationReply => async () => ({
    data: {
      success: true,
      data: [
        { video_code: 'V1', duration_min: 45.5 },
        { video_code: 'V2', duration_min: 30.25 }
      ]
    }
  })

  beforeEach(() => {
    h.records = {}
    durationReply = okReply()
    spies = [
      vi.spyOn(console, 'error').mockImplementation(() => {}),
      vi.spyOn(console, 'log').mockImplementation(() => {}),
      vi.spyOn(console, 'warn').mockImplementation(() => {})
    ]

    postMock.mockReset()
    postMock.mockImplementation(async (url: string, body: any) => {
      if (url === '/video-list') {
        return {
          data: {
            error_code: 0,
            VideoS: {
              Video: [
                { CourID: 1, CourName: '科目 老師 第1堂', VideoFile: 'V1', VideoLength: 46, VideoPoints: '' },
                { CourID: 2, CourName: '科目 老師 第2堂', VideoFile: 'V2', VideoLength: 30, VideoPoints: '' }
              ]
            }
          }
        }
      }
      if (url === '/vod/gen-link') return { data: { error_code: 0, gen_path: `/gen/${body.file}` } }
      if (url === '/videos/duration/batch') return durationReply()
      return { data: { error_code: 0 } }
    })
    axiosGet.mockReset()
    axiosGet.mockResolvedValue({ data: { error_code: 0, play_url: '/hd.mp4', play_url_sd: '/sd.mp4' } })

    const auth = useAuthStore()
    auth.user = { studentpid: 'S1', name: '測試' } as any
  })

  afterEach(() => spies.forEach(s => s.mockRestore()))

  const mountPage = async () => {
    const wrapper = await mountSuspended(CoursePage, { route: '/courses/100/SUBJ' })
    await flushPromises()
    await flushPromises()
    return wrapper
  }

  const videos = (wrapper: Awaited<ReturnType<typeof mountPage>>) =>
    wrapper.findComponent({ name: 'CourseStructure' }).props('videos') as Array<{ VideoFile: string, durationSec?: number, progress: number, VideoLength: number }>
  const player = (wrapper: Awaited<ReturnType<typeof mountPage>>) => wrapper.findComponent({ name: 'BaseVideoPlayer' })
  const durationCalls = () => postMock.mock.calls.filter(c => c[0] === '/videos/duration/batch')
  const saveCalls = () => postMock.mock.calls.filter(c => c[0] === '/play-record/save')

  it('影片列表載入後背景呼叫影片長度 API，分鐘換成秒，且不覆寫 VideoLength', async () => {
    const wrapper = await mountPage()

    expect(durationCalls().length).toBe(1)
    expect(durationCalls()[0]![1]).toEqual({ video_codes: ['V1', 'V2'] })
    const list = videos(wrapper)
    expect(list.map(v => v.durationSec)).toEqual([2730, 1815])
    expect(list.map(v => v.VideoLength)).toEqual([46, 30])
    wrapper.unmount()
  })

  it('API 回應前長度為 undefined（畫面留空），回應後才補上；不會等 API 才開始播放', async () => {
    let release!: () => void
    durationReply = () => new Promise(resolve => {
      release = () => resolve({ data: { data: [{ video_code: 'V1', duration_min: 10 }] } })
    })
    const wrapper = await mountPage()

    expect(player(wrapper).props('src')).toMatch(/hd\.mp4$/)
    expect(videos(wrapper).map(v => v.durationSec)).toEqual([undefined, undefined])

    release()
    await flushPromises()
    // V2 查無資料（API 沒回）→ 長度未知為 0
    expect(videos(wrapper).map(v => v.durationSec)).toEqual([600, 0])
    wrapper.unmount()
  })

  it('API 失敗：長度先變成未知（0），播放器載入後改用播放器的長度', async () => {
    durationReply = async () => { throw new Error('404') }
    const wrapper = await mountPage()
    expect(videos(wrapper).map(v => v.durationSec)).toEqual([0, 0])

    player(wrapper).vm.$emit('loadedmetadata', 1800.7)
    await flushPromises()
    expect(videos(wrapper).map(v => v.durationSec)).toEqual([1800, 0])
    wrapper.unmount()
  })

  it('API 回應格式不符：視為失敗，改用播放器長度', async () => {
    durationReply = async () => ({ data: { error_code: 0 } })
    const wrapper = await mountPage()
    expect(videos(wrapper).map(v => v.durationSec)).toEqual([0, 0])
    wrapper.unmount()
  })

  it('API 與播放器相差 5 秒以內：維持 API 的長度', async () => {
    const wrapper = await mountPage()
    player(wrapper).vm.$emit('loadedmetadata', 2730 + 5)
    await flushPromises()
    expect(videos(wrapper)[0]!.durationSec).toBe(2730)
    wrapper.unmount()
  })

  it('API 與播放器相差超過 5 秒：改用播放器的長度並記警告', async () => {
    const wrapper = await mountPage()
    player(wrapper).vm.$emit('loadedmetadata', 1800)
    await flushPromises()
    expect(videos(wrapper)[0]!.durationSec).toBe(1800)
    expect(spies[2]!.mock.calls.some((c: unknown[]) => String(c[0]).includes('影片長度不一致'))).toBe(true)
    wrapper.unmount()
  })

  it('API 比播放器晚回應且差距超過 5 秒：仍改用播放器的長度並記警告', async () => {
    let release!: () => void
    durationReply = () => new Promise(resolve => {
      release = () => resolve({ data: { data: [{ video_code: 'V1', duration_min: 45.5 }] } })
    })
    const wrapper = await mountPage()

    player(wrapper).vm.$emit('loadedmetadata', 1800)
    await flushPromises()
    expect(videos(wrapper)[0]!.durationSec).toBe(1800) // API 還沒回來，先用播放器
    expect(spies[2]!.mock.calls.some((c: unknown[]) => String(c[0]).includes('影片長度不一致'))).toBe(false)

    release()
    await flushPromises()
    expect(videos(wrapper)[0]!.durationSec).toBe(1800) // API 2730 秒與播放器差太多，維持播放器
    expect(spies[2]!.mock.calls.some((c: unknown[]) => String(c[0]).includes('影片長度不一致'))).toBe(true)
    wrapper.unmount()
  })

  it('儲存播放紀錄：total_length 用影片長度（秒），不再是分鐘 × 60', async () => {
    const wrapper = await mountPage()
    player(wrapper).vm.$emit('timeupdate', 100)
    player(wrapper).vm.$emit('ended')
    await flushPromises()

    expect(saveCalls().length).toBe(1)
    expect(saveCalls()[0]![1]).toMatchObject({ video_name: 'V1', total_length: 2730, now_length: 100 })
    wrapper.unmount()
  })

  it('儲存播放紀錄：長度未知時 total_length 至少傳 1，now_length 照實際秒數', async () => {
    durationReply = async () => { throw new Error('404') }
    const wrapper = await mountPage()
    player(wrapper).vm.$emit('timeupdate', 100)
    player(wrapper).vm.$emit('ended')
    await flushPromises()

    expect(saveCalls()[0]![1]).toMatchObject({ video_name: 'V1', total_length: 1, now_length: 100 })
    wrapper.unmount()
  })

  it('進度分母：影片長度優先於播放紀錄舊的（分鐘取整過的）total_length', async () => {
    // 實際 125 秒、舊紀錄存成 120 秒；看到第 60 秒
    durationReply = async () => ({ data: { data: [{ video_code: 'V1', duration_min: 2.08 }, { video_code: 'V2', duration_min: 0 }] } })
    h.records = { V1: { now_length: 60, total_length: 120 } }
    const wrapper = await mountPage()

    // 2.08 分鐘 = 125 秒 → 60/125 = 48%（若用舊紀錄 60/120 = 50%）
    expect(videos(wrapper)[0]!.durationSec).toBe(125)
    expect(videos(wrapper)[0]!.progress).toBe(48)
    wrapper.unmount()
  })

  it('進度分母：影片長度未知時才用播放紀錄的 total_length；total_length <= 1 視為未知，進度 0%', async () => {
    durationReply = async () => { throw new Error('404') }
    h.records = {
      V1: { now_length: 60, total_length: 120 },
      V2: { now_length: 500, total_length: 1 }
    }
    const wrapper = await mountPage()

    expect(videos(wrapper)[0]!.progress).toBe(50)
    expect(videos(wrapper)[1]!.progress).toBe(0)
    wrapper.unmount()
  })
})
