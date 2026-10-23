import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h as vh, ref, nextTick } from 'vue'
import BaseVideoPlayer from '~/components/player/BaseVideoPlayer.vue'

// 可控的假 Video.js player：on/one/off/trigger 會真的儲存並觸發 handler
// 每次呼叫 videojs(...) 都建立全新的假 player（頁面以 :key 重建元件的模式）
const h = vi.hoisted(() => {
  const state: { fakes: any[] } = { fakes: [] }

  const createFake = () => {
    let time = 0
    let paused = true
    let duration = NaN
    const handlers: Record<string, Array<{ fn: (...a: any[]) => void, once: boolean }>> = {}
    const names = (e: string | string[]) => (Array.isArray(e) ? e : [e])

    const base: any = {
      setCalls: [] as number[],
      setTime: (t: number) => { time = t },
      setPaused: (p: boolean) => { paused = p },
      setDuration: (d: number) => { duration = d },
      currentTime: vi.fn((v?: number) => {
        if (typeof v === 'number') {
          base.setCalls.push(v)
          time = v
          return undefined
        }
        return time
      }),
      paused: vi.fn(() => paused),
      duration: vi.fn(() => duration),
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

type Resume = { time: number, playing: boolean } | null

const HD = 'https://example.com/hd.mp4'
const SD = 'https://example.com/sd.mp4'
const LESSON2 = 'https://example.com/lesson2.mp4'

const lastFake = () => h.state.fakes[h.state.fakes.length - 1]

describe('BaseVideoPlayer - 畫質切換保留播放位置（resumeState）', () => {
  const unhandled: unknown[] = []
  const onUnhandled = (reason: unknown) => { unhandled.push(reason) }
  let logSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    setActivePinia(createPinia())
    h.state.fakes.length = 0
    unhandled.length = 0
    process.on('unhandledRejection', onUnhandled)
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    process.off('unhandledRejection', onUnhandled)
    logSpy.mockRestore()
    vi.useRealTimers()
  })

  const globalOpts = { stubs: { Teleport: true, Transition: false } }

  // 使用者按下播放 / 暫停，以及擬真的 Chromium code 2 錯誤順序：
  // error 觸發時 paused() 已為 true，約 1 ms 後才有 'pause' 事件
  const userPlay = (f: any) => {
    f.setPaused(false)
    f.trigger('play')
  }
  const userPause = (f: any) => {
    f.setPaused(true)
    f.trigger('pause')
  }
  const realisticError = (f: any) => {
    f.setPaused(true)
    f.trigger('error')
    f.trigger('pause')
  }

  const setup = async (resumeState?: Resume, src = HD, extraProps: Record<string, any> = {}) => {
    const props: Record<string, any> = { src, videoCode: 'VID1', courseName: '課程', courseSeq: 1, ...extraProps }
    if (resumeState !== undefined) props.resumeState = resumeState
    const wrapper = mount(BaseVideoPlayer, { props, global: globalOpts })
    await flushPromises()
    const fake = lastFake()
    expect(fake).toBeTruthy()
    return { wrapper, fake, vm: wrapper.vm as any }
  }

  describe('Part 1 - 單一元件實例', () => {
    it('有 resumeState {3600, playing:true}：loadedmetadata 後 seek 到 3600 並呼叫 play()', async () => {
      const { fake } = await setup({ time: 3600, playing: true })
      fake.setDuration(7200)
      fake.trigger('loadedmetadata')

      expect(fake.currentTime).toHaveBeenCalledWith(3600)
      expect(fake.play).toHaveBeenCalledTimes(1)
    })

    it('有 resumeState {3600, playing:false}：seek 到 3600 但不呼叫 play()', async () => {
      const { fake } = await setup({ time: 3600, playing: false })
      fake.setDuration(7200)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls).toEqual([3600])
      expect(fake.play).not.toHaveBeenCalled()
    })

    it('沒有 resumeState：loadedmetadata 不 seek 也不 play', async () => {
      const { fake } = await setup()
      fake.setDuration(7200)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls).toEqual([])
      expect(fake.play).not.toHaveBeenCalled()
    })

    it('resumeState 為 null：不 seek 也不 play', async () => {
      const { fake } = await setup(null)
      fake.setDuration(7200)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls).toEqual([])
      expect(fake.play).not.toHaveBeenCalled()
    })

    it('resumeState.time 為 0 且 playing:true：不 seek，但呼叫 play()', async () => {
      const { fake } = await setup({ time: 0, playing: true })
      fake.setDuration(7200)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls).toEqual([])
      expect(fake.play).toHaveBeenCalledTimes(1)
    })

    it('resumeState.time 為 0 且 playing:false：不 seek 也不 play', async () => {
      const { fake } = await setup({ time: 0, playing: false })
      fake.setDuration(7200)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls).toEqual([])
      expect(fake.play).not.toHaveBeenCalled()
    })

    it('resumeState.time 為負數且 playing:true：視為無效，不 seek 也不 play', async () => {
      const { fake } = await setup({ time: -5, playing: true })
      fake.setDuration(7200)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls).toEqual([])
      expect(fake.play).not.toHaveBeenCalled()
    })

    it('resumeState 的 time 為負數（playing:false）或 NaN（playing:true）：視為無效，不 seek 也不 play', async () => {
      const neg = await setup({ time: -5, playing: false })
      neg.fake.setDuration(7200)
      neg.fake.trigger('loadedmetadata')
      expect(neg.fake.setCalls).toEqual([])
      expect(neg.fake.play).not.toHaveBeenCalled()

      const nan = await setup({ time: NaN, playing: true })
      nan.fake.setDuration(7200)
      nan.fake.trigger('loadedmetadata')
      expect(nan.fake.setCalls).toEqual([])
      expect(nan.fake.play).not.toHaveBeenCalled()
    })

    it('新來源較短（duration 3000）：seek 位置不超過 3000 且大於 0', async () => {
      const { fake } = await setup({ time: 3600, playing: false })
      fake.setDuration(3000)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls.length).toBe(1)
      expect(fake.setCalls[0]).toBeLessThanOrEqual(3000)
      expect(fake.setCalls[0]).toBeGreaterThan(0)
    })

    it('duration 為 NaN 時不夾限，直接 seek 到 3600', async () => {
      const { fake } = await setup({ time: 3600, playing: false })
      fake.setDuration(NaN)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls).toEqual([3600])
    })

    it('duration 為 Infinity 時不夾限，直接 seek 到 3600', async () => {
      const { fake } = await setup({ time: 3600, playing: false })
      fake.setDuration(Infinity)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls).toEqual([3600])
    })

    it('記錄位置已在結尾（time 7200.2、duration 7200）：仍 seek 到不超過 7200 的位置，但不呼叫 play()（避免從 0:00 重播）', async () => {
      const { fake } = await setup({ time: 7200.2, playing: true })
      fake.setDuration(7200)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls.length).toBe(1)
      expect(fake.setCalls[0]).toBeLessThanOrEqual(7200)
      expect(fake.setCalls[0]).toBeGreaterThan(0)
      expect(fake.play).not.toHaveBeenCalled()
    })

    it('新來源較短導致夾限到結尾（time 3600、duration 3000、playing:true）：seek 但不呼叫 play()', async () => {
      const { fake } = await setup({ time: 3600, playing: true })
      fake.setDuration(3000)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls.length).toBe(1)
      expect(fake.setCalls[0]).toBeLessThanOrEqual(3000)
      expect(fake.play).not.toHaveBeenCalled()
    })

    it('未到結尾（time 3600、duration 7200、playing:true）：仍呼叫 play()（既有第一個測試亦涵蓋，此處明確作為不過度攔截的守門）', async () => {
      const { fake } = await setup({ time: 3600, playing: true })
      fake.setDuration(7200)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls).toEqual([3600])
      expect(fake.play).toHaveBeenCalledTimes(1)
    })

    it('duration 為 NaN 且 playing:true：視為未知長度，仍 seek 並呼叫 play()', async () => {
      const { fake } = await setup({ time: 3600, playing: true })
      fake.setDuration(NaN)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls).toEqual([3600])
      expect(fake.play).toHaveBeenCalledTimes(1)
    })

    it('一次性：第二次 loadedmetadata 不會再次 seek 或 play', async () => {
      const { fake } = await setup({ time: 3600, playing: true })
      fake.setDuration(7200)
      fake.trigger('loadedmetadata')
      expect(fake.setCalls).toEqual([3600])
      expect(fake.play).toHaveBeenCalledTimes(1)

      fake.setTime(10)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls).toEqual([3600])
      expect(fake.play).toHaveBeenCalledTimes(1)
    })

    it('順序：父層收到 loadedmetadata emit 時，seek 已經被要求', async () => {
      const seenAtEmit: number[][] = []
      let fakeRef: any = null
      const wrapper = mount(BaseVideoPlayer, {
        props: {
          src: HD,
          videoCode: 'VID1',
          courseName: '課程',
          courseSeq: 1,
          resumeState: { time: 3600, playing: true },
          onLoadedmetadata: () => { seenAtEmit.push([...fakeRef.setCalls]) }
        } as any,
        global: globalOpts
      })
      await flushPromises()
      fakeRef = lastFake()
      fakeRef.setDuration(7200)
      fakeRef.trigger('loadedmetadata')

      expect(seenAtEmit).toEqual([[3600]])
      expect(wrapper.emitted('loadedmetadata')).toBeTruthy()
    })

    it('每次 loadedmetadata 都 emit（包含沒有 resumeState 時）', async () => {
      const { wrapper, fake } = await setup()
      fake.setDuration(7200)
      fake.trigger('loadedmetadata')
      fake.trigger('loadedmetadata')

      expect(wrapper.emitted('loadedmetadata')!.length).toBe(2)
    })

    it('play() 被拒絕（瀏覽器擋自動播放）時不產生 unhandled rejection', async () => {
      const { fake } = await setup({ time: 3600, playing: true })
      fake.setDuration(7200)
      fake.play.mockImplementation(() => Promise.reject(new Error('NotAllowedError')))
      fake.trigger('loadedmetadata')
      await flushPromises()
      await new Promise(resolve => setTimeout(resolve, 10))

      expect(fake.play).toHaveBeenCalled()
      expect(unhandled).toEqual([])
    })

    it('掛載後才變更 resumeState prop 不影響之後的 loadedmetadata', async () => {
      const { wrapper, fake } = await setup(null)
      await wrapper.setProps({ resumeState: { time: 3600, playing: true } })
      await flushPromises()
      fake.setDuration(7200)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls).toEqual([])
      expect(fake.play).not.toHaveBeenCalled()
    })

    it('掛載時的 resumeState 之後被改成別的值，仍套用掛載當下的值', async () => {
      const { wrapper, fake } = await setup({ time: 3600, playing: false })
      await wrapper.setProps({ resumeState: { time: 100, playing: true } })
      await flushPromises()
      fake.setDuration(7200)
      fake.trigger('loadedmetadata')

      expect(fake.setCalls).toEqual([3600])
      expect(fake.play).not.toHaveBeenCalled()
    })

    describe('getPlaybackState()', () => {
      it('記錄套用後回傳即時值：播放中', async () => {
        const { fake, vm } = await setup({ time: 3600, playing: true })
        fake.setDuration(7200)
        fake.trigger('loadedmetadata')
        fake.setTime(3700)
        fake.setPaused(false)

        expect(vm.getPlaybackState()).toEqual({ time: 3700, playing: true })
      })

      it('記錄套用後回傳即時值：暫停', async () => {
        const { fake, vm } = await setup({ time: 3600, playing: true })
        fake.setDuration(7200)
        fake.trigger('loadedmetadata')
        fake.setTime(3700)
        fake.setPaused(true)

        expect(vm.getPlaybackState()).toEqual({ time: 3700, playing: false })
      })

      it('沒有記錄時回傳即時值', async () => {
        const { fake, vm } = await setup()
        fake.setTime(42)
        fake.setPaused(false)

        expect(vm.getPlaybackState()).toEqual({ time: 42, playing: true })
      })

      it('loadedmetadata 之前回傳掛載時的記錄（而非即時的 0 / paused）', async () => {
        const { fake, vm } = await setup({ time: 3600, playing: true })
        fake.setTime(0)
        fake.setPaused(true)

        expect(vm.getPlaybackState()).toEqual({ time: 3600, playing: true })
      })

      it('回傳的是副本：修改回傳物件不影響下一次結果與實際還原', async () => {
        const { fake, vm } = await setup({ time: 3600, playing: true })
        const first = vm.getPlaybackState()
        first.time = 1
        first.playing = false

        expect(vm.getPlaybackState()).toEqual({ time: 3600, playing: true })

        fake.setDuration(7200)
        fake.trigger('loadedmetadata')
        expect(fake.setCalls).toEqual([3600])
        expect(fake.play).toHaveBeenCalledTimes(1)
      })
    })

    it('網路錯誤（code 2）重試重載來源後，getPlaybackState 仍回傳錯誤前的位置與播放狀態', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const { wrapper, fake, vm } = await setup()
        vi.useFakeTimers()
        fake.setTime(3600)
        userPlay(fake)
        fake.error.mockImplementation(() => ({ code: 2 }))
        // 擬真 Chromium 順序：error 時 paused 已為 true，之後才有 pause 事件
        realisticError(fake)

        // 模擬重試重載來源：目前時間歸零且處於暫停
        fake.setTime(0)
        fake.setPaused(true)

        expect(vm.getPlaybackState()).toEqual({ time: 3600, playing: true })

        // 不留下待處理的計時器
        vi.clearAllTimers()
        wrapper.unmount()
      } finally {
        vi.clearAllTimers()
        vi.useRealTimers()
        warnSpy.mockRestore()
        errSpy.mockRestore()
      }
    })

    it('src prop 在同一實例變更：呼叫 player.src / load，且不 seek 也不 play', async () => {
      const { wrapper, fake } = await setup()
      fake.setTime(3600)
      fake.setPaused(false)
      fake.setDuration(7200)
      fake.src.mockClear()
      fake.load.mockClear()

      await wrapper.setProps({ src: LESSON2 })
      await flushPromises()
      fake.trigger('loadedmetadata')

      expect(fake.src).toHaveBeenCalledWith({ src: LESSON2, type: 'video/mp4' })
      expect(fake.load).toHaveBeenCalledTimes(1)
      expect(fake.setCalls).toEqual([])
      expect(fake.play).not.toHaveBeenCalled()
    })
  })

  describe('Part 2 - 頁面的重建模式（:key = url）', () => {
    // 與頁面相同：<BaseVideoPlayer :key="url" ref="p" :src="url" :resume-state="resume" @loadedmetadata="resume = null" />
    const mountHost = async () => {
      const url = ref(HD)
      const resume = ref<Resume>(null)
      const playerRef = ref<any>(null)
      const Host = defineComponent({
        setup() {
          return () => vh(BaseVideoPlayer as any, {
            key: url.value,
            ref: playerRef,
            src: url.value,
            videoCode: 'VID1',
            courseName: '課程',
            courseSeq: 1,
            resumeState: resume.value,
            onLoadedmetadata: () => { resume.value = null }
          })
        }
      })
      const wrapper = mount(Host, { global: globalOpts })
      await flushPromises()
      // 如同 handleQualityChange：先擷取狀態，再改網址
      const switchQuality = async (next: string) => {
        resume.value = playerRef.value.getPlaybackState()
        url.value = next
        await nextTick()
        await flushPromises()
      }
      // 如同 handleVideoSwitch：不擷取狀態，只改網址
      const switchLesson = async (next: string) => {
        url.value = next
        await nextTick()
        await flushPromises()
      }
      return { wrapper, url, resume, switchQuality, switchLesson }
    }

    // 擬真的重試序列：error（paused 已 true）→ pause 事件 → 退避；重載來源後 paused 靜默為 true
    const errorAndRetry = (f: any, delayMs: number) => {
      realisticError(f)
      vi.advanceTimersByTime(delayMs)
      f.setPaused(true)
    }
    const exhaustRetries = (f: any) => {
      ;[2000, 4000, 8000, 16000, 32000].forEach(d => errorAndRetry(f, d))
      realisticError(f)
    }

    it('HD 播放中於 3600 切換：建立第二個 player，其 loadedmetadata 後 seek 3600 並 play', async () => {
      const { switchQuality } = await mountHost()
      expect(h.state.fakes.length).toBe(1)
      const hd = h.state.fakes[0]
      hd.setTime(3600)
      hd.setPaused(false)

      await switchQuality(SD)

      expect(h.state.fakes.length).toBe(2)
      const sd = h.state.fakes[1]
      expect(sd).not.toBe(hd)
      sd.setDuration(7200)
      sd.trigger('loadedmetadata')

      expect(sd.setCalls).toEqual([3600])
      expect(sd.play).toHaveBeenCalledTimes(1)
    })

    it('HD 按下播放但尚未載入（paused false、time 0）切換：新 player 不 seek，但 loadedmetadata 後 play', async () => {
      const { switchQuality } = await mountHost()
      const hd = h.state.fakes[0]
      hd.setTime(0)
      hd.setPaused(false)

      await switchQuality(SD)
      expect(h.state.fakes.length).toBe(2)
      const sd = h.state.fakes[1]
      sd.setDuration(7200)
      sd.trigger('loadedmetadata')

      expect(sd.setCalls).toEqual([])
      expect(sd.play).toHaveBeenCalledTimes(1)
    })

    it('重試用盡後的後備狀態 {0, playing:true} 作為 resumeState 傳給新 player：loadedmetadata 後 play', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const { switchQuality, resume } = await mountHost()
        const hd = h.state.fakes[0]
        hd.setTime(0)
        userPlay(hd) // 按下播放，但尚未載入任何內容
        vi.useFakeTimers()
        hd.error.mockImplementation(() => ({ code: 2 }))

        exhaustRetries(hd)
        vi.useRealTimers()

        await switchQuality(SD)
        expect(resume.value).toEqual({ time: 0, playing: true })
        expect(h.state.fakes.length).toBe(2)
        const sd = h.state.fakes[1]
        sd.setDuration(7200)
        sd.trigger('loadedmetadata')

        expect(sd.setCalls).toEqual([])
        expect(sd.play).toHaveBeenCalledTimes(1)
      } finally {
        vi.clearAllTimers()
        vi.useRealTimers()
        warnSpy.mockRestore()
        errSpy.mockRestore()
      }
    })

    it('使用者在轉圈期間暫停後重試用盡：getPlaybackState().playing 為 false，新 player seek 但不 play', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const { switchQuality, resume } = await mountHost()
        const hd = h.state.fakes[0]
        hd.setTime(120)
        userPlay(hd)
        vi.useFakeTimers()
        hd.error.mockImplementation(() => ({ code: 2 }))

        // 第一次錯誤與重試之後，使用者在轉圈期間先播放再暫停，其後重試仍全部失敗
        errorAndRetry(hd, 2000)
        userPlay(hd)
        userPause(hd)
        ;[4000, 8000, 16000, 32000].forEach(d => errorAndRetry(hd, d))
        realisticError(hd)
        vi.useRealTimers()

        await switchQuality(SD)
        expect(resume.value).toEqual({ time: 120, playing: false })
        const sd = h.state.fakes[1]
        sd.setDuration(7200)
        sd.trigger('loadedmetadata')

        expect(sd.setCalls).toEqual([120])
        expect(sd.play).not.toHaveBeenCalled()
      } finally {
        vi.clearAllTimers()
        vi.useRealTimers()
        warnSpy.mockRestore()
        errSpy.mockRestore()
      }
    })

    it('從未播放的 HD 重試用盡後切換：resume 為 {0, playing:false}，新 player 不 play', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const { switchQuality, resume } = await mountHost()
        const hd = h.state.fakes[0]
        hd.setTime(0)
        vi.useFakeTimers()
        hd.error.mockImplementation(() => ({ code: 2 }))

        exhaustRetries(hd)
        vi.useRealTimers()

        await switchQuality(SD)
        expect(resume.value).toEqual({ time: 0, playing: false })
        const sd = h.state.fakes[1]
        sd.setDuration(7200)
        sd.trigger('loadedmetadata')

        expect(sd.setCalls).toEqual([])
        expect(sd.play).not.toHaveBeenCalled()
      } finally {
        vi.clearAllTimers()
        vi.useRealTimers()
        warnSpy.mockRestore()
        errSpy.mockRestore()
      }
    })

    it('繼承的意圖：以 {3600, playing:true} 建立的新 player 在 loadedmetadata 前發生網路錯誤，重試後 canplay 仍 play', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const { switchQuality } = await mountHost()
        const hd = h.state.fakes[0]
        hd.setTime(3600)
        userPlay(hd)
        await switchQuality(SD)
        const sd = h.state.fakes[1]
        // 新 player 沒有收到任何 play 事件，也尚未 loadedmetadata
        sd.setTime(0)
        vi.useFakeTimers()
        sd.error.mockImplementation(() => ({ code: 2 }))

        errorAndRetry(sd, 2000)
        sd.trigger('canplay')
        vi.useRealTimers()
        await flushPromises()

        expect(sd.play).toHaveBeenCalled()
      } finally {
        vi.clearAllTimers()
        vi.useRealTimers()
        warnSpy.mockRestore()
        errSpy.mockRestore()
      }
    })

    it('來回切換 HD→SD→HD：各自還原當時位置（3600 與 3700）', async () => {
      const { switchQuality } = await mountHost()
      const hd = h.state.fakes[0]
      hd.setTime(3600)
      hd.setPaused(false)

      await switchQuality(SD)
      const sd = h.state.fakes[1]
      sd.setDuration(7200)
      sd.trigger('loadedmetadata')
      expect(sd.setCalls).toEqual([3600])

      sd.setTime(3700)
      sd.setPaused(false)
      await switchQuality(HD)

      expect(h.state.fakes.length).toBe(3)
      const hd2 = h.state.fakes[2]
      hd2.setDuration(7200)
      hd2.trigger('loadedmetadata')

      expect(hd2.setCalls).toEqual([3700])
      expect(hd2.play).toHaveBeenCalledTimes(1)
    })

    it('暫停於 3600 切換：新 player seek 3600 但不 play', async () => {
      const { switchQuality } = await mountHost()
      const hd = h.state.fakes[0]
      hd.setTime(3600)
      hd.setPaused(true)

      await switchQuality(SD)
      const sd = h.state.fakes[1]
      sd.setDuration(7200)
      sd.trigger('loadedmetadata')

      expect(sd.setCalls).toEqual([3600])
      expect(sd.play).not.toHaveBeenCalled()
    })

    it('metadata 載入前連續切換兩次：第三個 player 仍 seek 到 3600（待處理記錄被帶到下一個）', async () => {
      const { switchQuality } = await mountHost()
      const hd = h.state.fakes[0]
      hd.setTime(3600)
      hd.setPaused(false)

      await switchQuality(SD)
      expect(h.state.fakes.length).toBe(2)
      // 第二個 player 尚未 loadedmetadata，即時時間為 0 且暫停
      const sd = h.state.fakes[1]
      sd.setTime(0)
      sd.setPaused(true)

      await switchQuality(HD)
      expect(h.state.fakes.length).toBe(3)
      const hd2 = h.state.fakes[2]
      hd2.setDuration(7200)
      hd2.trigger('loadedmetadata')

      expect(hd2.setCalls).toEqual([3600])
      expect(hd2.play).toHaveBeenCalledTimes(1)
    })

    it('切換課程（resume 維持 null）：新 player 不 seek 也不 play', async () => {
      const { switchLesson, resume } = await mountHost()
      const hd = h.state.fakes[0]
      hd.setTime(3600)
      hd.setPaused(false)

      await switchLesson(LESSON2)
      expect(resume.value).toBeNull()
      expect(h.state.fakes.length).toBe(2)
      const next = h.state.fakes[1]
      next.setDuration(7200)
      next.trigger('loadedmetadata')

      expect(next.setCalls).toEqual([])
      expect(next.play).not.toHaveBeenCalled()
    })

    it('過期記錄保護：畫質切換完成（host 清除 resume）後再切課程，新 player 不 seek', async () => {
      const { switchQuality, switchLesson, resume } = await mountHost()
      const hd = h.state.fakes[0]
      hd.setTime(3600)
      hd.setPaused(false)

      await switchQuality(SD)
      const sd = h.state.fakes[1]
      sd.setDuration(7200)
      sd.trigger('loadedmetadata')
      expect(resume.value).toBeNull()

      await switchLesson(LESSON2)
      expect(h.state.fakes.length).toBe(3)
      const next = h.state.fakes[2]
      next.setDuration(7200)
      next.trigger('loadedmetadata')

      expect(next.setCalls).toEqual([])
      expect(next.play).not.toHaveBeenCalled()
    })
  })
})
