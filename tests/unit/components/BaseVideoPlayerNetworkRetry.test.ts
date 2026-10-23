import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import BaseVideoPlayer from '~/components/player/BaseVideoPlayer.vue'

// 可控的假 Video.js player：on/one/off/trigger 會真的儲存並觸發 handler
const h = vi.hoisted(() => {
  const state: { fakes: any[] } = { fakes: [] }

  const createFake = () => {
    let time = 0
    let paused = true
    const handlers: Record<string, Array<{ fn: (...a: any[]) => void, once: boolean }>> = {}
    const names = (e: string | string[]) => (Array.isArray(e) ? e : [e])

    const base: any = {
      setTime: (t: number) => { time = t },
      setPaused: (p: boolean) => { paused = p },
      currentTime: vi.fn((v?: number) => {
        if (typeof v === 'number') {
          time = v
          return undefined
        }
        return time
      }),
      paused: vi.fn(() => paused),
      duration: vi.fn(() => NaN),
      src: vi.fn(),
      load: vi.fn(),
      play: vi.fn(() => Promise.resolve()),
      pause: vi.fn(),
      error: vi.fn((): any => null),
      dispose: vi.fn(),
      isFullscreen: vi.fn(() => false),
      addClass: vi.fn(),
      removeClass: vi.fn(),
      tech: vi.fn(() => undefined),
      controlBar: {
        addChild: vi.fn(() => ({ el: () => document.createElement('div') }))
      },
      on: vi.fn((e: string | string[], fn: (...a: any[]) => void) => {
        names(e).forEach((n) => { (handlers[n] ||= []).push({ fn, once: false }) })
      }),
      one: vi.fn((e: string | string[], fn: (...a: any[]) => void) => {
        names(e).forEach((n) => { (handlers[n] ||= []).push({ fn, once: true }) })
      }),
      off: vi.fn((e?: string | string[], fn?: (...a: any[]) => void) => {
        if (!e) return
        names(e).forEach((n) => {
          if (!handlers[n]) return
          handlers[n] = fn ? handlers[n].filter(x => x.fn !== fn) : []
        })
      }),
      trigger: (e: string) => {
        const list = [...(handlers[e] || [])]
        handlers[e] = (handlers[e] || []).filter(x => !x.once)
        list.forEach(x => x.fn())
      }
    }
    return base
  }

  return { state, createFake }
})

vi.mock('video.js', () => ({
  default: vi.fn((_el: any, _opts: any, ready?: () => void) => {
    const fake = h.createFake()
    h.state.fakes.push(fake)
    if (ready) ready()
    return fake
  })
}))

vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: vi.fn(), get: vi.fn().mockResolvedValue({ data: '' }) })
}))

vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return { ...actual, useToast: () => ({ add: vi.fn() }) }
})

vi.mock('~/composables/useSubtitles', () => ({
  useSubtitles: () => ({
    parsedSubtitles: { value: [] },
    getActiveSubtitleIndex: () => -1,
    getActiveSubtitleText: () => '',
    loadSubtitles: vi.fn()
  })
}))

vi.mock('~/composables/useCourseCache', () => ({
  useCourseCache: () => ({
    getNames: () => ({ courseName: '課程', lesson: '第1堂', is_expire: 0 }),
    isSyncing: { value: false },
    getSubjectStringsByKeyword: () => []
  })
}))

vi.mock('~/composables/useProgressCache', () => ({
  useProgressCache: () => ({
    getCourseName: () => '課程',
    checkAndRefreshCache: vi.fn()
  })
}))

const HD = 'https://example.com/hd.mp4'
const LESSON2 = 'https://example.com/lesson2.mp4'

const lastFake = () => h.state.fakes[h.state.fakes.length - 1]

describe('BaseVideoPlayer - 網路錯誤重連後是否自動播放', () => {
  let logSpy: ReturnType<typeof vi.spyOn>
  let warnSpy: ReturnType<typeof vi.spyOn>
  let errSpy: ReturnType<typeof vi.spyOn>
  let wrapper: ReturnType<typeof mount> | null = null

  beforeEach(() => {
    setActivePinia(createPinia())
    h.state.fakes.length = 0
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.clearAllTimers()
    wrapper?.unmount()
    wrapper = null
    vi.clearAllTimers()
    vi.useRealTimers()
    logSpy.mockRestore()
    warnSpy.mockRestore()
    errSpy.mockRestore()
  })

  const setup = async () => {
    wrapper = mount(BaseVideoPlayer, {
      props: { src: HD, videoCode: 'VID1', courseName: '課程', courseSeq: 1 },
      global: { stubs: { Teleport: true, Transition: false } }
    })
    await flushPromises()
    const fake = lastFake()
    expect(fake).toBeTruthy()
    vi.useFakeTimers()
    fake.error.mockImplementation(() => ({ code: 2 }))
    return { wrapper: wrapper!, fake }
  }

  // 觸發一次 code 2 錯誤並走完退避等待，回傳時重試已重新載入來源
  const errorAndRetry = (fake: any, delayMs: number) => {
    fake.trigger('error')
    vi.advanceTimersByTime(delayMs)
  }

  it('從未播放過的影片（paused、currentTime 0）：重連 canplay 後不呼叫 play()', async () => {
    const { fake } = await setup()
    fake.setPaused(true)
    fake.setTime(0)

    errorAndRetry(fake, 2000)
    expect(fake.src).toHaveBeenCalledTimes(1)
    expect(fake.load).toHaveBeenCalledTimes(1)

    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).not.toHaveBeenCalled()
  })

  it('播放中的影片（paused false、currentTime 120）：重連 canplay 後呼叫 play()', async () => {
    const { fake } = await setup()
    fake.setPaused(false)
    fake.setTime(120)

    errorAndRetry(fake, 2000)
    expect(fake.src).toHaveBeenCalledTimes(1)
    expect(fake.load).toHaveBeenCalledTimes(1)

    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).toHaveBeenCalled()
  })

  it('退避時間未到之前不重載來源，也不呼叫 play()', async () => {
    const { fake } = await setup()
    fake.setPaused(false)
    fake.setTime(120)

    fake.trigger('error')
    vi.advanceTimersByTime(1999)

    expect(fake.src).not.toHaveBeenCalled()
    expect(fake.load).not.toHaveBeenCalled()
    expect(fake.play).not.toHaveBeenCalled()
  })

  it('第一次錯誤時正在播放，重試再次失敗（此時 paused 為 true）：4 秒後 canplay 仍呼叫 play()（以第一次為準）', async () => {
    const { fake } = await setup()
    fake.setPaused(false)
    fake.setTime(120)

    errorAndRetry(fake, 2000)
    expect(fake.load).toHaveBeenCalledTimes(1)

    // 重試失敗：來源重載後處於暫停、時間歸零
    fake.setPaused(true)
    fake.setTime(0)
    errorAndRetry(fake, 4000)
    expect(fake.load).toHaveBeenCalledTimes(2)

    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).toHaveBeenCalled()
  })

  it('第一次錯誤時為暫停，重試再次失敗（此時 paused 為 false）：canplay 仍不呼叫 play()', async () => {
    const { fake } = await setup()
    fake.setPaused(true)
    fake.setTime(0)

    errorAndRetry(fake, 2000)
    fake.setPaused(false)
    fake.setTime(5)
    errorAndRetry(fake, 4000)
    expect(fake.load).toHaveBeenCalledTimes(2)

    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).not.toHaveBeenCalled()
  })

  it('重置：暫停的序列完成後，新序列在播放中發生 → 呼叫 play()', async () => {
    const { fake } = await setup()

    // 序列 A：暫停
    fake.setPaused(true)
    fake.setTime(0)
    errorAndRetry(fake, 2000)
    fake.trigger('canplay')
    await flushPromises()
    expect(fake.play).not.toHaveBeenCalled()

    // 序列 B：播放中（重試計數已在 canplay 歸零，退避重新從 2 秒開始）
    fake.setPaused(false)
    fake.setTime(300)
    errorAndRetry(fake, 2000)
    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).toHaveBeenCalledTimes(1)
  })

  it('重置：播放中的序列完成後，新序列在暫停時發生 → 不呼叫 play()', async () => {
    const { fake } = await setup()

    // 序列 A：播放中
    fake.setPaused(false)
    fake.setTime(300)
    errorAndRetry(fake, 2000)
    fake.trigger('canplay')
    await flushPromises()
    expect(fake.play).toHaveBeenCalledTimes(1)

    // 序列 B：暫停
    fake.setPaused(true)
    fake.setTime(310)
    errorAndRetry(fake, 2000)
    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).toHaveBeenCalledTimes(1)
  })

  it('重置：序列進行中 src prop 改變後，新來源的網路錯誤以新的狀態為準（暫停 → 不 play）', async () => {
    const { wrapper, fake } = await setup()
    fake.setPaused(false)
    fake.setTime(120)

    // 播放中發生錯誤，尚未重試完成
    fake.trigger('error')

    await wrapper.setProps({ src: LESSON2 })
    await flushPromises()
    vi.advanceTimersByTime(10000)
    fake.play.mockClear()

    // 新來源尚未開始播放時發生網路錯誤
    fake.setPaused(true)
    fake.setTime(0)
    fake.trigger('error')
    vi.advanceTimersByTime(10000)
    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).not.toHaveBeenCalled()
  })

  it('使用者已按下播放但尚未載入（paused false、currentTime 0）：重連 canplay 後呼叫 play()', async () => {
    const { fake } = await setup()
    fake.setPaused(false)
    fake.setTime(0)

    errorAndRetry(fake, 2000)
    expect(fake.src).toHaveBeenCalledTimes(1)
    expect(fake.load).toHaveBeenCalledTimes(1)

    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).toHaveBeenCalled()
  })

  it('達最大重試次數：第 6 次錯誤 emit play-error，不再排程重試，且從未呼叫 play()', async () => {
    const { wrapper: mounted, fake } = await setup()
    fake.setPaused(true)
    fake.setTime(0)

    const delays = [2000, 4000, 8000, 16000, 32000]
    delays.forEach((d, i) => {
      errorAndRetry(fake, d)
      expect(fake.load).toHaveBeenCalledTimes(i + 1)
    })
    expect(mounted.emitted('play-error')).toBeFalsy()

    fake.trigger('error')
    expect(mounted.emitted('play-error')).toBeTruthy()
    expect(mounted.emitted('play-error')!.length).toBe(1)

    vi.advanceTimersByTime(64000)

    expect(fake.src).toHaveBeenCalledTimes(5)
    expect(fake.load).toHaveBeenCalledTimes(5)
    expect(fake.play).not.toHaveBeenCalled()
  })

  // 走完 5 次退避重試並觸發第 6 次錯誤；第一次重試重載來源後，將 paused() 設為 true（模擬真實情況）
  const exhaustRetries = (fake: any) => {
    ;[2000, 4000, 8000, 16000, 32000].forEach((d, i) => {
      errorAndRetry(fake, d)
      if (i === 0) fake.setPaused(true)
    })
    fake.trigger('error')
  }

  it('使用者已按下播放但尚未載入，重試用盡：emit play-error，getPlaybackState 為 {0, playing:true}', async () => {
    const { wrapper: mounted, fake } = await setup()
    fake.setPaused(false)
    fake.setTime(0)

    exhaustRetries(fake)

    expect(mounted.emitted('play-error')!.length).toBe(1)
    expect((mounted.vm as any).getPlaybackState()).toEqual({ time: 0, playing: true })
  })

  it('從未開始播放的影片，重試用盡：emit play-error，getPlaybackState 為 {0, playing:false}', async () => {
    const { wrapper: mounted, fake } = await setup()
    fake.setPaused(true)
    fake.setTime(0)

    exhaustRetries(fake)

    expect(mounted.emitted('play-error')!.length).toBe(1)
    expect((mounted.vm as any).getPlaybackState()).toEqual({ time: 0, playing: false })
  })

  it('重置：retry 的 canplay 後，getPlaybackState 回到即時值（不再沿用錯誤當時的 playing）', async () => {
    const { wrapper: mounted, fake } = await setup()
    fake.setPaused(false)
    fake.setTime(120)

    errorAndRetry(fake, 2000)
    // 重載完成：loadedmetadata 消耗待接續記錄，canplay 重置 retryShouldPlay
    fake.trigger('loadedmetadata')
    fake.trigger('canplay')
    await flushPromises()
    fake.setPaused(true)

    expect((mounted.vm as any).getPlaybackState()).toEqual({ time: 120, playing: false })
  })

  it('重置：src 改變後，getPlaybackState 回到即時值', async () => {
    const { wrapper: mounted, fake } = await setup()
    fake.setPaused(false)
    fake.setTime(0)
    fake.trigger('error')

    await mounted.setProps({ src: LESSON2 })
    await flushPromises()
    fake.setPaused(true)
    fake.setTime(0)

    expect((mounted.vm as any).getPlaybackState()).toEqual({ time: 0, playing: false })
  })

  it('重置：元件卸載後不再有重試計時器觸發 src / load', async () => {
    const { wrapper: mounted, fake } = await setup()
    fake.setPaused(false)
    fake.setTime(120)

    fake.trigger('error')
    mounted.unmount()
    wrapper = null
    fake.src.mockClear()
    fake.load.mockClear()
    vi.advanceTimersByTime(60000)

    expect(fake.src).not.toHaveBeenCalled()
    expect(fake.load).not.toHaveBeenCalled()
    expect(fake.play).not.toHaveBeenCalled()
  })
})
