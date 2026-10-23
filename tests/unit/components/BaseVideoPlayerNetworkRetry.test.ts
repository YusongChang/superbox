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

  const setup = async (resumeState?: { time: number, playing: boolean }) => {
    wrapper = mount(BaseVideoPlayer, {
      props: {
        src: HD,
        videoCode: 'VID1',
        courseName: '課程',
        courseSeq: 1,
        ...(resumeState ? { resumeState } : {})
      },
      global: { stubs: { Teleport: true, Transition: false } }
    })
    await flushPromises()
    const fake = lastFake()
    expect(fake).toBeTruthy()
    vi.useFakeTimers()
    fake.error.mockImplementation(() => ({ code: 2 }))
    return { wrapper: wrapper!, fake }
  }

  // 使用者按下播放：瀏覽器會先讓 paused 變 false，再觸發 'play' 事件
  const userPlay = (fake: any) => {
    fake.setPaused(false)
    fake.trigger('play')
  }

  // 使用者按下暫停：paused 變 true 並觸發 'pause' 事件
  const userPause = (fake: any) => {
    fake.setPaused(true)
    fake.trigger('pause')
  }

  // 真實 Chromium 的 MediaError code 2 順序：error 觸發時 paused() 已為 true，
  // 約 1 ms 之後瀏覽器才觸發 'pause' 事件
  const realisticError = (fake: any) => {
    fake.setPaused(true)
    fake.trigger('error')
    fake.trigger('pause')
  }

  // 觸發一次擬真的 code 2 錯誤並走完退避等待，回傳時重試已重新載入來源
  // （元件自己的 error(null) / src() / load() 不會觸發 play / pause 事件，paused 靜默變 true）
  const errorAndRetry = (fake: any, delayMs: number) => {
    realisticError(fake)
    vi.advanceTimersByTime(delayMs)
    fake.setPaused(true)
  }

  const DELAYS = [2000, 4000, 8000, 16000, 32000]

  // 走完 5 次退避重試並觸發第 6 次（放棄）錯誤，每次錯誤都是擬真順序
  const exhaustRetries = (fake: any) => {
    DELAYS.forEach((d) => { errorAndRetry(fake, d) })
    realisticError(fake)
  }

  const getState = (w: any) => w.vm.getPlaybackState()

  it('回歸（Chromium）：播放中發生擬真 code 2 錯誤（paused 先變 true、error、再 pause 事件）→ 重連 canplay 後呼叫 play()', async () => {
    const { wrapper: mounted, fake } = await setup()
    userPlay(fake)
    fake.setTime(120)

    realisticError(fake)
    // 重試期間回傳使用者意圖，而不是已被瀏覽器改成 true 的 paused()
    expect(getState(mounted)).toEqual({ time: 120, playing: true })

    vi.advanceTimersByTime(2000)
    expect(fake.src).toHaveBeenCalledTimes(1)
    expect(fake.load).toHaveBeenCalledTimes(1)

    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).toHaveBeenCalledTimes(1)
  })

  it('從未播放過的影片（沒有任何 play 事件）：擬真錯誤後重連 canplay，不呼叫 play()', async () => {
    const { fake } = await setup()
    fake.setTime(0)

    errorAndRetry(fake, 2000)
    expect(fake.src).toHaveBeenCalledTimes(1)
    expect(fake.load).toHaveBeenCalledTimes(1)

    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).not.toHaveBeenCalled()
  })

  it('退避時間未到之前不重載來源，也不呼叫 play()', async () => {
    const { fake } = await setup()
    userPlay(fake)
    fake.setTime(120)

    realisticError(fake)
    vi.advanceTimersByTime(1999)

    expect(fake.src).not.toHaveBeenCalled()
    expect(fake.load).not.toHaveBeenCalled()
    expect(fake.play).not.toHaveBeenCalled()
  })

  it('第一次錯誤時正在播放，重試再次失敗（paused 已靜默變 true、時間歸零）：4 秒後 canplay 仍呼叫 play()', async () => {
    const { fake } = await setup()
    userPlay(fake)
    fake.setTime(120)

    errorAndRetry(fake, 2000)
    expect(fake.load).toHaveBeenCalledTimes(1)

    fake.setTime(0)
    errorAndRetry(fake, 4000)
    expect(fake.load).toHaveBeenCalledTimes(2)

    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).toHaveBeenCalled()
  })

  it('從未播放過，重試再次失敗：兩次擬真錯誤後 canplay 仍不呼叫 play()', async () => {
    const { fake } = await setup()
    fake.setTime(0)

    errorAndRetry(fake, 2000)
    errorAndRetry(fake, 4000)
    expect(fake.load).toHaveBeenCalledTimes(2)

    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).not.toHaveBeenCalled()
  })

  it('使用者在轉圈期間暫停：播放中 → 擬真錯誤（pause 被抑制）→ 使用者先播放再暫停 → canplay 不呼叫 play()，getPlaybackState().playing 為 false', async () => {
    const { wrapper: mounted, fake } = await setup()
    userPlay(fake)
    fake.setTime(120)

    realisticError(fake)
    // 錯誤引起的 pause 事件被抑制，意圖仍為播放
    expect(getState(mounted).playing).toBe(true)

    // 使用者的第一個動作是播放（解除抑制），接著暫停
    userPlay(fake)
    userPause(fake)
    expect(getState(mounted).playing).toBe(false)

    vi.advanceTimersByTime(2000)
    fake.setPaused(true)
    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).not.toHaveBeenCalled()
  })

  it('使用者在轉圈期間播放：從未播放 → 擬真錯誤 → 退避期間觸發 play 事件 → canplay 呼叫 play()', async () => {
    const { wrapper: mounted, fake } = await setup()
    fake.setTime(0)

    realisticError(fake)
    expect(getState(mounted).playing).toBe(false)

    userPlay(fake)
    expect(getState(mounted).playing).toBe(true)

    vi.advanceTimersByTime(2000)
    fake.setPaused(true)
    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).toHaveBeenCalledTimes(1)
  })

  it('錯誤之前使用者已暫停：播放 → pause 事件 → 擬真錯誤 → canplay 不呼叫 play()', async () => {
    const { fake } = await setup()
    userPlay(fake)
    fake.setTime(120)
    userPause(fake)

    errorAndRetry(fake, 2000)
    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).not.toHaveBeenCalled()
  })

  it('只有 paused() 變 false 而沒有 play 事件，不算使用者想播放', async () => {
    const { fake } = await setup()
    fake.setPaused(false)
    fake.setTime(120)

    errorAndRetry(fake, 2000)
    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).not.toHaveBeenCalled()
  })

  it('重試期間 loadedmetadata：使用者想播放 → seek 並呼叫 play()', async () => {
    const { fake } = await setup()
    userPlay(fake)
    fake.setTime(120)

    errorAndRetry(fake, 2000)
    fake.setTime(0)
    fake.trigger('loadedmetadata')

    expect(fake.currentTime).toHaveBeenCalledWith(120)
    expect(fake.play).toHaveBeenCalled()
  })

  it('重試期間 loadedmetadata：使用者已暫停 → seek 但不呼叫 play()', async () => {
    const { fake } = await setup()
    userPlay(fake)
    fake.setTime(120)
    userPause(fake)

    errorAndRetry(fake, 2000)
    fake.setTime(0)
    fake.trigger('loadedmetadata')

    expect(fake.currentTime).toHaveBeenCalledWith(120)
    expect(fake.play).not.toHaveBeenCalled()
    fake.trigger('canplay')
    await flushPromises()
    expect(fake.play).not.toHaveBeenCalled()
  })

  it('重置：未播放的序列完成後，新序列在使用者播放中發生 → 呼叫 play()', async () => {
    const { fake } = await setup()

    // 序列 A：從未播放
    fake.setTime(0)
    errorAndRetry(fake, 2000)
    fake.trigger('canplay')
    await flushPromises()
    expect(fake.play).not.toHaveBeenCalled()

    // 序列 B：使用者按下播放後發生錯誤（重試計數已在 canplay 歸零，退避重新從 2 秒開始）
    userPlay(fake)
    fake.setTime(300)
    errorAndRetry(fake, 2000)
    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).toHaveBeenCalledTimes(1)
  })

  it('重置：播放中的序列完成後，使用者暫停，新序列 → 不再呼叫 play()', async () => {
    const { fake } = await setup()
    // 真實的 play() 會觸發 play 事件
    fake.play.mockImplementation(() => {
      fake.setPaused(false)
      fake.trigger('play')
      return Promise.resolve()
    })

    // 序列 A：播放中
    userPlay(fake)
    fake.setTime(300)
    errorAndRetry(fake, 2000)
    fake.trigger('canplay')
    await flushPromises()
    expect(fake.play).toHaveBeenCalledTimes(1)

    // 序列 B：使用者暫停後發生錯誤
    userPause(fake)
    fake.setTime(310)
    errorAndRetry(fake, 2000)
    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).toHaveBeenCalledTimes(1)
  })

  it('重置：序列進行中 src prop 改變後，新來源的網路錯誤以新的狀態為準（未播放 → 不 play）', async () => {
    const { wrapper: mounted, fake } = await setup()
    userPlay(fake)
    fake.setTime(120)

    // 播放中發生錯誤，尚未重試完成
    realisticError(fake)

    await mounted.setProps({ src: LESSON2 })
    await flushPromises()
    vi.advanceTimersByTime(10000)
    fake.play.mockClear()

    // 新來源尚未開始播放時發生網路錯誤（src 變更後 userWantsPlay 已重置為 false）
    fake.setPaused(true)
    fake.setTime(0)
    realisticError(fake)
    vi.advanceTimersByTime(10000)
    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).not.toHaveBeenCalled()
  })

  it('使用者已按下播放但尚未載入（play 事件、currentTime 0）：擬真錯誤後 canplay 呼叫 play()', async () => {
    const { fake } = await setup()
    userPlay(fake)
    fake.setTime(0)

    errorAndRetry(fake, 2000)
    expect(fake.src).toHaveBeenCalledTimes(1)
    expect(fake.load).toHaveBeenCalledTimes(1)

    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).toHaveBeenCalled()
  })

  it('繼承的意圖：以 {3600, playing:true} 建立的 player 在 loadedmetadata 前就發生網路錯誤 → 重試後 canplay 仍呼叫 play()', async () => {
    const { wrapper: mounted, fake } = await setup({ time: 3600, playing: true })
    // 此實例從未觸發 play 事件
    fake.setTime(0)

    realisticError(fake)
    expect(getState(mounted)).toEqual({ time: 3600, playing: true })

    vi.advanceTimersByTime(2000)
    fake.setPaused(true)
    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).toHaveBeenCalled()
  })

  it('繼承的意圖：{3600, playing:true} 的 player 重試後 loadedmetadata → seek 3600 並 play', async () => {
    const { fake } = await setup({ time: 3600, playing: true })
    fake.setTime(0)

    errorAndRetry(fake, 2000)
    fake.trigger('loadedmetadata')

    expect(fake.currentTime).toHaveBeenCalledWith(3600)
    expect(fake.play).toHaveBeenCalled()
  })

  it('繼承的意圖不會憑空產生：{3600, playing:false} 的 player 錯誤重試後 canplay 不 play', async () => {
    const { fake } = await setup({ time: 3600, playing: false })
    fake.setTime(0)

    errorAndRetry(fake, 2000)
    fake.trigger('canplay')
    await flushPromises()

    expect(fake.play).not.toHaveBeenCalled()
  })

  it('達最大重試次數：第 6 次錯誤 emit play-error，不再排程重試，且從未呼叫 play()', async () => {
    const { wrapper: mounted, fake } = await setup()
    fake.setTime(0)

    DELAYS.forEach((d, i) => {
      errorAndRetry(fake, d)
      expect(fake.load).toHaveBeenCalledTimes(i + 1)
    })
    expect(mounted.emitted('play-error')).toBeFalsy()

    realisticError(fake)
    expect(mounted.emitted('play-error')).toBeTruthy()
    expect(mounted.emitted('play-error')!.length).toBe(1)

    vi.advanceTimersByTime(64000)

    expect(fake.src).toHaveBeenCalledTimes(5)
    expect(fake.load).toHaveBeenCalledTimes(5)
    expect(fake.play).not.toHaveBeenCalled()
  })

  it('使用者已按下播放但尚未載入，重試用盡：emit play-error，getPlaybackState 為 {0, playing:true}', async () => {
    const { wrapper: mounted, fake } = await setup()
    userPlay(fake)
    fake.setTime(0)

    exhaustRetries(fake)

    expect(mounted.emitted('play-error')!.length).toBe(1)
    expect(getState(mounted)).toEqual({ time: 0, playing: true })
  })

  it('從未開始播放的影片，重試用盡：emit play-error，getPlaybackState 為 {0, playing:false}', async () => {
    const { wrapper: mounted, fake } = await setup()
    fake.setTime(0)

    exhaustRetries(fake)

    expect(mounted.emitted('play-error')!.length).toBe(1)
    expect(getState(mounted)).toEqual({ time: 0, playing: false })
  })

  it('使用者在轉圈期間暫停後重試用盡：getPlaybackState().playing 為 false', async () => {
    const { wrapper: mounted, fake } = await setup()
    userPlay(fake)
    fake.setTime(120)

    errorAndRetry(fake, 2000)
    userPlay(fake)
    userPause(fake)
    DELAYS.slice(1).forEach((d) => { errorAndRetry(fake, d) })
    realisticError(fake)

    expect(mounted.emitted('play-error')!.length).toBe(1)
    expect(getState(mounted)).toEqual({ time: 120, playing: false })
  })

  it('重置：retry 的 canplay 後，getPlaybackState 回到即時值（不再沿用錯誤當時的意圖）', async () => {
    const { wrapper: mounted, fake } = await setup()
    userPlay(fake)
    fake.setTime(120)

    errorAndRetry(fake, 2000)
    // 重載完成：loadedmetadata 消耗待接續記錄，canplay 結束重試序列
    fake.trigger('loadedmetadata')
    fake.trigger('canplay')
    await flushPromises()
    fake.setPaused(true)

    expect(getState(mounted)).toEqual({ time: 120, playing: false })
  })

  it('重置：src 改變後，getPlaybackState 回到即時值', async () => {
    const { wrapper: mounted, fake } = await setup()
    userPlay(fake)
    fake.setTime(0)
    realisticError(fake)

    await mounted.setProps({ src: LESSON2 })
    await flushPromises()
    fake.setPaused(true)
    fake.setTime(0)

    expect(getState(mounted)).toEqual({ time: 0, playing: false })
  })

  it('重置：元件卸載後不再有重試計時器觸發 src / load', async () => {
    const { wrapper: mounted, fake } = await setup()
    userPlay(fake)
    fake.setTime(120)

    realisticError(fake)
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
