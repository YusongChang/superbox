import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import BaseVideoPlayer from '~/components/player/BaseVideoPlayer.vue'
import {
  ERROR_REFRESH_INTERVAL_MS,
  LINK_CHECK_INTERVAL_MS,
  MAX_IDLE_MS,
  REFRESH_BEFORE_EXPIRY_MS,
} from '~/utils/playLink'
import { rememberKeyToken, resetKeyTokens } from '~/utils/hlsKeyToken'

// 可控的假 Video.js player，照真實行為模擬：換 src 會讓元素回到暫停、速度回到 1 倍，而且不送 pause 事件。
// videoElementPlay 代表真正交給 video 元素的播放；play 是控制列、大播放鈕與快捷鍵呼叫的入口。
const h = vi.hoisted(() => {
  const state: { fakes: any[] } = { fakes: [] }
  const toastAdd = vi.fn()

  const createFake = () => {
    let time = 0
    let paused = true
    let ended = false
    let duration = NaN
    let rate = 1
    let hasSrc = true
    let error: any = null
    const handlers: Record<string, Array<{ fn: (...a: any[]) => void, once: boolean }>> = {}
    // VHS 的事件（例如 retryplaylist）送在 tech 上，不會轉給 player
    const techHandlers: Record<string, Array<() => void>> = {}
    const names = (e: string | string[]) => (Array.isArray(e) ? e : [e])
    const videoElementPlay = vi.fn(() => {
      paused = false
      return Promise.resolve()
    })
    const videoEl = {
      removeAttribute: vi.fn(() => { hasSrc = false }),
      hasAttribute: () => hasSrc,
      // 連結放在 src 屬性上（Chrome 走 MSE 與原生播放器），沒有 <source>
      querySelector: () => null,
      querySelectorAll: () => [],
      load: vi.fn(),
      videoWidth: 0,
      videoHeight: 0,
      clientWidth: 0,
      clientHeight: 0,
    }

    const base: any = {
      videoElementPlay,
      videoEl,
      seeks: [] as number[],
      setTime: (t: number) => { time = t },
      setPaused: (p: boolean) => { paused = p },
      setEnded: (e: boolean) => { ended = e },
      setDuration: (d: number) => { duration = d },
      setError: (code: number) => { error = { code } },
      currentTime: vi.fn((v?: number) => {
        if (typeof v === 'number') {
          base.seeks.push(v)
          time = v
          return undefined
        }
        return time
      }),
      paused: vi.fn(() => paused),
      ended: vi.fn(() => ended),
      duration: vi.fn(() => duration),
      playbackRate: vi.fn((v?: number) => {
        if (typeof v === 'number') rate = v
        return rate
      }),
      src: vi.fn(() => {
        paused = true
        ended = false
        rate = 1
        hasSrc = true
      }),
      load: vi.fn(),
      play: videoElementPlay,
      pause: vi.fn(() => { paused = true }),
      error: vi.fn((v?: any) => {
        if (v !== undefined) error = v
        return error
      }),
      dispose: vi.fn(),
      isFullscreen: vi.fn(() => false),
      hasStarted: vi.fn(),
      hasClass: vi.fn(() => false),
      addClass: vi.fn(),
      removeClass: vi.fn(),
      tech: vi.fn(() => ({
        el: () => videoEl,
        on: (e: string, fn: () => void) => { (techHandlers[e] ||= []).push(fn) },
      })),
      triggerTech: (e: string) => { [...(techHandlers[e] || [])].forEach(fn => fn()) },
      ready: vi.fn((fn: () => void) => fn()),
      controlBar: { addChild: vi.fn(() => ({ el: () => document.createElement('div') })) },
      on: vi.fn((e: string | string[], fn: (...a: any[]) => void) => {
        names(e).forEach((n) => { (handlers[n] ||= []).push({ fn, once: false }) })
      }),
      one: vi.fn((e: string | string[], fn: (...a: any[]) => void) => {
        names(e).forEach((n) => { (handlers[n] ||= []).push({ fn, once: true }) })
      }),
      off: vi.fn(),
      trigger: (e: string) => {
        const list = [...(handlers[e] || [])]
        handlers[e] = (handlers[e] || []).filter(x => !x.once)
        list.forEach(x => x.fn())
      },
    }
    return base
  }

  return { state, createFake, toastAdd }
})

vi.mock('video.js', () => ({
  default: vi.fn((_el: any, _opts: any, ready?: () => void) => {
    const fake = h.createFake()
    h.state.fakes.push(fake)
    if (ready) ready()
    return fake
  }),
}))

vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: vi.fn(), get: vi.fn().mockResolvedValue({ data: '' }) }),
}))

vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return { ...actual, useToast: () => ({ add: h.toastAdd }) }
})

vi.mock('~/composables/useSubtitles', () => ({
  useSubtitles: () => ({
    parsedSubtitles: { value: [] },
    getActiveSubtitleIndex: () => -1,
    getActiveSubtitleText: () => '',
    loadSubtitles: vi.fn(),
  }),
}))

vi.mock('~/composables/useCourseCache', () => ({
  useCourseCache: () => ({
    getNames: () => ({ courseName: '課程', lesson: '第1堂', is_expire: 0 }),
    isSyncing: { value: false },
    getSubjectStringsByKeyword: () => [],
  }),
}))

vi.mock('~/composables/useProgressCache', () => ({
  useProgressCache: () => ({ getCourseName: () => '課程', checkAndRefreshCache: vi.fn() }),
}))

const START = Date.UTC(2026, 10, 1, 12, 0, 0)
const SIX_HOURS = 6 * 60 * 60 * 1000
const OLD_URL = 'https://example.com/check.php?unique_id=old&exp=1'
const NEW_URL = 'https://example.com/check.php?unique_id=new&exp=2'
const EXPIRES_AT = START + SIX_HOURS
const REFRESH_AT = EXPIRES_AT - REFRESH_BEFORE_EXPIRY_MS

const setClock = (ms: number) => vi.setSystemTime(ms)
// 讓定時檢查在指定時間跑一次；不觸發任何媒體事件，等同播放器卡住或暫停時
const checkAt = async (ms: number) => {
  setClock(ms - LINK_CHECK_INTERVAL_MS)
  vi.advanceTimersByTime(LINK_CHECK_INTERVAL_MS)
  await flushPromises()
}

describe('BaseVideoPlayer - 連結到期前換新', () => {
  const mounted: Array<ReturnType<typeof mount>> = []
  let logSpy: ReturnType<typeof vi.spyOn>
  let errSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    setActivePinia(createPinia())
    h.state.fakes.length = 0
    h.toastAdd.mockClear()
    resetKeyTokens()
    // 只假造時鐘與定時檢查；flushPromises 仍需要真的 setTimeout
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    setClock(START)
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    mounted.splice(0).forEach(w => w.unmount())
    logSpy.mockRestore()
    errSpy.mockRestore()
    vi.useRealTimers()
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
  })

  // 與頁面相同：refreshLink 取得新連結後，同一個播放器實例收到新的 src 與到期時間
  const setup = async (refresh?: () => Promise<void>) => {
    const refreshLink = vi.fn(refresh ?? (async () => {
      await wrapper.setProps({ src: NEW_URL, linkExpiresAt: Date.now() + SIX_HOURS })
    }))
    const wrapper = mount(BaseVideoPlayer, {
      props: {
        src: OLD_URL,
        videoCode: 'VID1',
        courseName: '課程',
        courseSeq: 1,
        linkExpiresAt: EXPIRES_AT,
        refreshLink,
      } as any,
      global: { stubs: { Teleport: true, Transition: false } },
    })
    mounted.push(wrapper)
    await flushPromises()
    const fake = h.state.fakes[h.state.fakes.length - 1]
    fake.setDuration(7200)
    fake.trigger('loadedmetadata')
    fake.src.mockClear()
    fake.load.mockClear()
    return { wrapper, fake, refreshLink }
  }

  const failing = () => Promise.reject(new Error('down'))

  const startPlaying = (fake: any, time = 3600) => {
    fake.setTime(time)
    fake.setPaused(false)
    fake.trigger('play')
    fake.trigger('playing')
  }

  const pauseAt = (fake: any, time = 3600) => {
    fake.setTime(time)
    fake.setPaused(true)
    fake.trigger('pause')
  }

  describe('播放中', () => {
    it('離到期還久：不重取', async () => {
      const { fake, refreshLink } = await setup()
      startPlaying(fake)

      await checkAt(REFRESH_AT - 1)

      expect(refreshLink).not.toHaveBeenCalled()
    })

    it('進入換新期：不需要任何媒體事件（卡住緩衝時也一樣），在同一個播放器換上新連結並接續', async () => {
      const { fake, refreshLink } = await setup()
      startPlaying(fake)
      fake.trigger('waiting')
      fake.videoElementPlay.mockClear()

      await checkAt(REFRESH_AT)

      expect(refreshLink).toHaveBeenCalledTimes(1)
      expect(h.state.fakes.length).toBe(1)
      expect(fake.src).toHaveBeenCalledWith({ src: NEW_URL, type: 'video/mp4' })

      fake.seeks.length = 0
      fake.trigger('loadedmetadata')
      expect(fake.seeks).toEqual([3600])
      expect(fake.videoElementPlay).toHaveBeenCalledTimes(1)
    })

    it('換連結時不呼叫 load()：src 要 1 毫秒後才生效，load() 會先用舊連結重新載入', async () => {
      const { fake } = await setup()
      startPlaying(fake)

      await checkAt(REFRESH_AT)

      expect(fake.src).toHaveBeenCalled()
      expect(fake.load).not.toHaveBeenCalled()
    })

    it('換連結後維持學員選的播放速度', async () => {
      const { wrapper, fake } = await setup()
      startPlaying(fake)
      ;(wrapper.vm as any).selectPlaybackRate(0.75)

      await checkAt(REFRESH_AT)
      expect(fake.playbackRate()).toBe(1)

      fake.trigger('loadedmetadata')
      expect(fake.playbackRate()).toBe(0.75)
    })

    it('第一條新連結載入失敗、換第二條才成功：仍維持學員選的播放速度', async () => {
      let n = 0
      const { wrapper, fake } = await setup(async () => {
        n++
        await wrapper.setProps({ src: `${NEW_URL}&n=${n}`, linkExpiresAt: Date.now() + SIX_HOURS })
      })
      startPlaying(fake)
      ;(wrapper.vm as any).selectPlaybackRate(0.75)

      await checkAt(REFRESH_AT)
      fake.setError(4)
      fake.trigger('error')
      await flushPromises()
      expect(fake.src).toHaveBeenCalledTimes(2)

      fake.trigger('loadedmetadata')
      expect(fake.playbackRate()).toBe(0.75)
    })

    it('重取進行中：定時檢查不會再發請求', async () => {
      let release!: () => void
      const gate = new Promise<void>((resolve) => { release = resolve })
      const { fake, refreshLink } = await setup(() => gate)
      startPlaying(fake)

      await checkAt(REFRESH_AT)
      await checkAt(REFRESH_AT + LINK_CHECK_INTERVAL_MS)
      expect(refreshLink).toHaveBeenCalledTimes(1)

      release()
      await flushPromises()
    })

    it('換上新連結後：不再重取', async () => {
      const { fake, refreshLink } = await setup()
      startPlaying(fake)

      await checkAt(REFRESH_AT)
      fake.trigger('loadedmetadata')
      await checkAt(REFRESH_AT + LINK_CHECK_INTERVAL_MS)

      expect(refreshLink).toHaveBeenCalledTimes(1)
    })

    it('連結還能用時重取失敗：繼續播放不打擾學員，下次定時檢查再試', async () => {
      const { fake, refreshLink } = await setup(failing)
      startPlaying(fake)

      await checkAt(REFRESH_AT)
      expect(fake.pause).not.toHaveBeenCalled()
      expect(h.toastAdd).not.toHaveBeenCalled()

      await checkAt(REFRESH_AT + LINK_CHECK_INTERVAL_MS)
      expect(refreshLink).toHaveBeenCalledTimes(2)
    })

    it('到期了還是取不到新連結：暫停、拿掉過期連結並提示學員', async () => {
      const { fake } = await setup(failing)
      startPlaying(fake)

      await checkAt(EXPIRES_AT)
      fake.trigger('pause')

      expect(fake.pause).toHaveBeenCalled()
      expect(fake.videoEl.removeAttribute).toHaveBeenCalledWith('src')
      expect(fake.videoEl.load).toHaveBeenCalled()
      expect(h.toastAdd).toHaveBeenCalledTimes(1)
    })

    it('到期停下來時：等暫停完成才拿掉連結，否則 load() 會丟棄 pause 事件，學員看不到播放鈕', async () => {
      const { fake } = await setup(failing)
      startPlaying(fake)

      await checkAt(EXPIRES_AT)
      expect(fake.pause).toHaveBeenCalled()
      expect(fake.videoEl.load).not.toHaveBeenCalled()

      fake.trigger('pause')
      expect(fake.videoEl.load).toHaveBeenCalledTimes(1)
      expect(fake.hasStarted).toHaveBeenCalledWith(false)
    })

    it('拿掉過期連結後再按播放：取得新連結並回到原本的進度', async () => {
      let healthy = false
      const { wrapper, fake, refreshLink } = await setup(async () => {
        if (!healthy) throw new Error('down')
        await wrapper.setProps({ src: NEW_URL, linkExpiresAt: Date.now() + SIX_HOURS })
      })
      startPlaying(fake, 3600)

      await checkAt(EXPIRES_AT)
      fake.trigger('pause')
      fake.setTime(0)

      healthy = true
      fake.videoElementPlay.mockClear()
      fake.play()
      await flushPromises()
      expect(refreshLink).toHaveBeenCalledTimes(2)

      fake.seeks.length = 0
      fake.trigger('loadedmetadata')
      expect(fake.seeks).toEqual([3600])
      expect(fake.videoElementPlay).toHaveBeenCalledTimes(1)
    })

    it('拿掉連結後元素時間歸零：回報給頁面的仍是原本進度，離開頁面才存得到', async () => {
      const { wrapper, fake } = await setup()
      pauseAt(fake, 3600)

      await checkAt(EXPIRES_AT)
      fake.setTime(0)
      fake.trigger('timeupdate')

      expect(wrapper.emitted('timeupdate')?.at(-1)).toEqual([3600])
    })

    it('換連結後：進度接續完成就回報真實時間', async () => {
      const { wrapper, fake } = await setup()
      startPlaying(fake, 3600)

      await checkAt(REFRESH_AT)
      fake.trigger('loadedmetadata')
      fake.setTime(3601)
      fake.trigger('timeupdate')

      expect(wrapper.emitted('timeupdate')?.at(-1)).toEqual([3601])
    })

    it('換連結後 play() 被瀏覽器擋下：按鈕顯示暫停狀態，閒置時間也開始計算', async () => {
      const { fake, refreshLink } = await setup()
      startPlaying(fake)

      // 控制列的播放鈕只聽播放器的 pause 事件，只改播放器的 class 不會換圖示
      const controlBarButton = vi.fn()
      fake.on('pause', controlBarButton)
      await checkAt(REFRESH_AT)
      expect(controlBarButton).toHaveBeenCalled()
      expect(fake.removeClass).toHaveBeenCalledWith('vjs-playing')
      expect(fake.addClass).toHaveBeenCalledWith('vjs-paused')

      fake.videoElementPlay.mockImplementationOnce(() => Promise.reject(new Error('NotAllowedError')))
      fake.trigger('loadedmetadata')
      await flushPromises()
      expect(refreshLink).toHaveBeenCalledTimes(1)

      // 元素其實停著，但沒有 pause 事件；閒置太久後按播放仍要先重取
      setClock(REFRESH_AT + MAX_IDLE_MS)
      fake.play()
      await flushPromises()
      expect(refreshLink).toHaveBeenCalledTimes(2)
    })
  })

  describe('按播放', () => {
    it('連結還新：直接播放，不重取', async () => {
      const { fake, refreshLink } = await setup()
      pauseAt(fake)

      setClock(START + MAX_IDLE_MS - 1)
      fake.videoElementPlay.mockClear()
      fake.play()
      await flushPromises()

      expect(refreshLink).not.toHaveBeenCalled()
      expect(fake.videoElementPlay).toHaveBeenCalledTimes(1)
    })

    it('暫停太久（連結未到期）：先重取，新連結載入後才播放', async () => {
      const { fake, refreshLink } = await setup()
      pauseAt(fake)

      setClock(START + MAX_IDLE_MS)
      fake.videoElementPlay.mockClear()
      fake.play()
      await flushPromises()

      expect(refreshLink).toHaveBeenCalledTimes(1)
      expect(fake.src).toHaveBeenCalledWith({ src: NEW_URL, type: 'video/mp4' })
      expect(fake.videoElementPlay).not.toHaveBeenCalled()

      fake.seeks.length = 0
      fake.trigger('loadedmetadata')
      expect(fake.seeks).toEqual([3600])
      expect(fake.videoElementPlay).toHaveBeenCalledTimes(1)
    })

    it('暫停到連結過期：先重取，不把過期連結交給 video 元素', async () => {
      const { fake, refreshLink } = await setup()
      pauseAt(fake)

      setClock(EXPIRES_AT + 3 * SIX_HOURS)
      fake.videoElementPlay.mockClear()
      fake.play()

      expect(fake.videoElementPlay).not.toHaveBeenCalled()
      await flushPromises()
      expect(refreshLink).toHaveBeenCalledTimes(1)
    })

    it('頁面開著從沒播放、閒置太久：第一次按播放也先重取', async () => {
      const { fake, refreshLink } = await setup()

      setClock(START + MAX_IDLE_MS)
      fake.videoElementPlay.mockClear()
      fake.play()
      await flushPromises()

      expect(refreshLink).toHaveBeenCalledTimes(1)
      expect(fake.videoElementPlay).not.toHaveBeenCalled()
    })

    it('影片播完閒置太久再按播放：換連結後從頭播', async () => {
      const { fake } = await setup()
      pauseAt(fake, 7200)
      fake.setEnded(true)

      setClock(START + MAX_IDLE_MS)
      fake.videoElementPlay.mockClear()
      fake.play()
      await flushPromises()

      // 新載入的影片本來就在 0 秒，不需要 seek；只要不是跳回片尾就是從頭播
      fake.seeks.length = 0
      fake.trigger('loadedmetadata')
      expect(fake.seeks).toEqual([])
      expect(fake.videoElementPlay).toHaveBeenCalledTimes(1)
    })

    it('影片播完後連結到期：按一次播放就從頭播', async () => {
      const { fake } = await setup()
      pauseAt(fake, 7200)
      fake.setEnded(true)

      await checkAt(EXPIRES_AT)
      expect(fake.videoEl.removeAttribute).toHaveBeenCalledWith('src')
      fake.setEnded(false)
      fake.setTime(0)

      fake.videoElementPlay.mockClear()
      fake.play()
      await flushPromises()
      fake.seeks.length = 0
      fake.trigger('loadedmetadata')

      expect(fake.seeks).toEqual([])
      expect(fake.videoElementPlay).toHaveBeenCalledTimes(1)
    })

    it('連結拿掉後跳到筆記的時間：按播放時接續跳到的位置', async () => {
      const { wrapper, fake } = await setup()
      pauseAt(fake, 3600)

      await checkAt(EXPIRES_AT)
      ;(wrapper.vm as any).seek(1234)

      fake.play()
      await flushPromises()
      fake.seeks.length = 0
      fake.trigger('loadedmetadata')

      expect(fake.seeks).toEqual([1234])
    })

    it('按下播放、取連結途中跳到筆記（要求暫停）：換好連結後不自動播放', async () => {
      let release!: () => void
      const gate = new Promise<void>((resolve) => { release = resolve })
      const { wrapper, fake } = await setup(async () => {
        await gate
        await wrapper.setProps({ src: NEW_URL, linkExpiresAt: Date.now() + SIX_HOURS })
      })
      pauseAt(fake)

      setClock(START + MAX_IDLE_MS)
      fake.videoElementPlay.mockClear()
      fake.play()
      await flushPromises()
      ;(wrapper.vm as any).pause()
      release()
      await flushPromises()
      fake.trigger('loadedmetadata')

      expect(fake.videoElementPlay).not.toHaveBeenCalled()
    })

    it('重取失敗：維持暫停並提示，再按一次會重試', async () => {
      const { fake, refreshLink } = await setup(failing)
      pauseAt(fake)

      setClock(START + MAX_IDLE_MS)
      fake.videoElementPlay.mockClear()
      fake.play()
      await flushPromises()

      expect(fake.videoElementPlay).not.toHaveBeenCalled()
      expect(h.toastAdd).toHaveBeenCalledTimes(1)

      fake.play()
      await flushPromises()
      expect(refreshLink).toHaveBeenCalledTimes(2)
    })

    it('取連結期間顯示讀取圖示，取完就收起來，不會因為媒體沒載入而卡住', async () => {
      const { fake } = await setup()
      pauseAt(fake)

      setClock(START + MAX_IDLE_MS)
      fake.play()
      expect(fake.addClass).toHaveBeenCalledWith('vjs-waiting')

      await flushPromises()
      expect(fake.removeClass).toHaveBeenCalledWith('vjs-waiting')
    })

    it('已暫停、連結也過期時取不到新連結：直接拿掉連結', async () => {
      const { fake } = await setup(failing)
      pauseAt(fake)

      setClock(EXPIRES_AT)
      fake.play()
      await flushPromises()

      expect(fake.videoEl.removeAttribute).toHaveBeenCalledWith('src')
      expect(h.toastAdd).toHaveBeenCalledTimes(1)
    })

    it('不經過 Video.js 的播放（耳機、鎖定畫面）：暫停、重取，再接續播放', async () => {
      const { fake, refreshLink } = await setup()
      pauseAt(fake)

      setClock(EXPIRES_AT)
      fake.videoElementPlay.mockClear()
      fake.setPaused(false)
      fake.trigger('play')
      await flushPromises()

      expect(fake.pause).toHaveBeenCalled()
      expect(refreshLink).toHaveBeenCalledTimes(1)

      fake.trigger('loadedmetadata')
      expect(fake.videoElementPlay).toHaveBeenCalledTimes(1)
    })
  })

  describe('暫停中', () => {
    it('定時檢查：連結沒過期就不動它（閒置太久要等學員回來才換，頁面開著不會一直取連結）', async () => {
      const { fake, refreshLink } = await setup()
      pauseAt(fake)

      await checkAt(EXPIRES_AT - 1)

      expect(refreshLink).not.toHaveBeenCalled()
      expect(fake.videoEl.removeAttribute).not.toHaveBeenCalled()
    })

    it('定時檢查：暫停跨過到期就拿掉連結，不取新連結也不打擾學員', async () => {
      const { fake, refreshLink } = await setup()
      pauseAt(fake)

      await checkAt(EXPIRES_AT)
      await checkAt(EXPIRES_AT + LINK_CHECK_INTERVAL_MS)

      expect(fake.videoEl.removeAttribute).toHaveBeenCalledTimes(1)
      expect(refreshLink).not.toHaveBeenCalled()
      expect(h.toastAdd).not.toHaveBeenCalled()
    })

    it('Safari 走 MSE：連結在 <source> 裡、沒有 src 屬性，暫停跨過到期一樣拿掉連結並通知頁面', async () => {
      const { wrapper, fake } = await setup()
      // VHS 在 Safari 走 MSE 時不設 src，改加 blob 與清單網址兩個 <source>
      const video = document.createElement('video')
      for (const url of ['blob:https://example.com/old', 'https://example.com/_hls/old/hd/a.mp4/index.m3u8']) {
        const source = document.createElement('source')
        source.setAttribute('src', url)
        video.append(source)
      }
      const resets = vi.spyOn(video, 'load')
      fake.tech.mockReturnValue({ el: () => video })
      pauseAt(fake)

      await checkAt(EXPIRES_AT)
      await checkAt(EXPIRES_AT + LINK_CHECK_INTERVAL_MS)

      expect({
        linkRemoved: wrapper.emitted('link-removed')?.length ?? 0,
        sources: video.querySelectorAll('source').length,
        src: video.getAttribute('src'),
        resets: resets.mock.calls.length,
      }).toEqual({ linkRemoved: 1, sources: 0, src: null, resets: 1 })
    })

    it('拖動進度條時連結已過舊：先換連結並留在拖動的位置，維持暫停', async () => {
      const { fake, refreshLink } = await setup()
      pauseAt(fake)

      setClock(START + MAX_IDLE_MS)
      fake.videoElementPlay.mockClear()
      fake.setTime(5000)
      fake.trigger('seeking')
      await flushPromises()
      expect(refreshLink).toHaveBeenCalledTimes(1)

      fake.seeks.length = 0
      fake.trigger('loadedmetadata')
      expect(fake.seeks).toEqual([5000])
      expect(fake.videoElementPlay).not.toHaveBeenCalled()
    })

    it('回到分頁時連結已過舊：先換好，之後按播放不用再等', async () => {
      const { fake, refreshLink } = await setup()
      pauseAt(fake)

      setClock(START + MAX_IDLE_MS)
      document.dispatchEvent(new Event('visibilitychange'))
      await flushPromises()
      expect(refreshLink).toHaveBeenCalledTimes(1)

      fake.trigger('loadedmetadata')
      fake.videoElementPlay.mockClear()
      fake.play()
      await flushPromises()
      expect(refreshLink).toHaveBeenCalledTimes(1)
      expect(fake.videoElementPlay).toHaveBeenCalledTimes(1)
    })

    it('已經播放過的影片換好連結後：畫面維持原樣，不回到尚未開始的畫面', async () => {
      const { fake } = await setup()
      fake.hasClass.mockImplementation((name: string) => name === 'vjs-has-started')
      pauseAt(fake)

      setClock(START + MAX_IDLE_MS)
      document.dispatchEvent(new Event('visibilitychange'))
      await flushPromises()
      fake.trigger('loadedmetadata')

      expect(fake.hasStarted).toHaveBeenCalledWith(true)
    })

    it('播放中換連結、新連結還在載入：大播放鈕不會蓋在畫面上', async () => {
      const { fake } = await setup()
      fake.hasClass.mockImplementation((name: string) => name === 'vjs-has-started')
      startPlaying(fake)

      await checkAt(REFRESH_AT)
      fake.hasStarted.mockClear()
      fake.trigger('loadstart')

      expect(fake.hasStarted).toHaveBeenCalledWith(true)
    })

    it('從沒播放過的影片換好連結後：維持尚未開始的畫面', async () => {
      const { fake } = await setup()

      setClock(START + MAX_IDLE_MS)
      document.dispatchEvent(new Event('visibilitychange'))
      await flushPromises()
      fake.trigger('loadedmetadata')

      expect(fake.hasStarted).not.toHaveBeenCalledWith(true)
    })

    it('分頁切到背景時不重取', async () => {
      const { fake, refreshLink } = await setup()
      pauseAt(fake)

      setClock(START + MAX_IDLE_MS)
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
      document.dispatchEvent(new Event('visibilitychange'))
      await flushPromises()

      expect(refreshLink).not.toHaveBeenCalled()
    })

    it('refreshIfStale：連結過舊時開始換新並回傳 true，還新時回傳 false', async () => {
      const { wrapper, fake, refreshLink } = await setup()
      pauseAt(fake)

      expect((wrapper.vm as any).refreshIfStale()).toBe(false)
      expect(refreshLink).not.toHaveBeenCalled()

      setClock(START + MAX_IDLE_MS)
      expect((wrapper.vm as any).refreshIfStale()).toBe(true)
      await flushPromises()
      expect(refreshLink).toHaveBeenCalledTimes(1)
    })
  })

  describe('播放器出錯', () => {
    // 真實瀏覽器在錯誤當下 paused() 已是 true，之後還會補送 pause 事件
    const failWhilePlaying = (fake: any, code: number) => {
      fake.setPaused(true)
      fake.setError(code)
      fake.trigger('error')
      fake.trigger('pause')
    }

    it.each([[2], [4]])('播放中出錯（code %i）：換好連結後繼續播放', async (code) => {
      const { fake } = await setup()
      startPlaying(fake, 3600)

      failWhilePlaying(fake, code)
      await flushPromises()
      fake.videoElementPlay.mockClear()
      fake.seeks.length = 0
      fake.trigger('loadedmetadata')

      expect(fake.seeks).toEqual([3600])
      expect(fake.videoElementPlay).toHaveBeenCalledTimes(1)
    })

    it('學員原本就暫停時出錯：換好連結後維持暫停', async () => {
      const { fake } = await setup()
      pauseAt(fake, 3600)

      fake.setError(4)
      fake.trigger('error')
      await flushPromises()
      fake.videoElementPlay.mockClear()
      fake.trigger('loadedmetadata')

      expect(fake.videoElementPlay).not.toHaveBeenCalled()
    })

    it('換連結後新連結也出錯：再換一次，仍接著播放', async () => {
      let n = 0
      const { wrapper, fake } = await setup(async () => {
        n++
        await wrapper.setProps({ src: `${NEW_URL}&n=${n}`, linkExpiresAt: Date.now() + SIX_HOURS })
      })
      startPlaying(fake, 3600)

      await checkAt(REFRESH_AT)
      failWhilePlaying(fake, 2)
      await flushPromises()
      expect(n).toBe(2)

      fake.videoElementPlay.mockClear()
      fake.trigger('loadedmetadata')

      expect(fake.videoElementPlay).toHaveBeenCalledTimes(1)
    })

    it('換連結後新連結碰到網路重試：重試成功仍接著播放', async () => {
      let n = 0
      const { wrapper, fake } = await setup(async () => {
        n++
        if (n > 1) throw new Error('down')
        await wrapper.setProps({ src: NEW_URL, linkExpiresAt: Date.now() + SIX_HOURS })
      })
      startPlaying(fake, 3600)

      await checkAt(REFRESH_AT)
      failWhilePlaying(fake, 2)
      await flushPromises()
      expect((wrapper.vm as any).getPlaybackState()).toEqual({ time: 3600, playing: true })
    })

    it('出錯且取不到新連結、改切換畫質：新播放器拿到的狀態是原本在播放', async () => {
      const { wrapper, fake } = await setup(failing)
      startPlaying(fake, 120)

      failWhilePlaying(fake, 4)
      await flushPromises()

      expect(wrapper.emitted('play-error')).toHaveLength(1)
      expect((wrapper.vm as any).getPlaybackState()).toEqual({ time: 120, playing: true })
    })

    it('取連結途中要求暫停（跳到筆記）：換好連結後不自動播放', async () => {
      let release!: () => void
      const gate = new Promise<void>((resolve) => { release = resolve })
      const { wrapper, fake } = await setup(async () => {
        await gate
        await wrapper.setProps({ src: NEW_URL, linkExpiresAt: Date.now() + SIX_HOURS })
      })
      startPlaying(fake, 3600)

      failWhilePlaying(fake, 4)
      await flushPromises()
      ;(wrapper.vm as any).pause()
      release()
      await flushPromises()
      fake.videoElementPlay.mockClear()
      fake.trigger('loadedmetadata')

      expect(fake.videoElementPlay).not.toHaveBeenCalled()
    })

    it('連結已過舊：重取連結，不切換畫質', async () => {
      const { wrapper, fake, refreshLink } = await setup()
      startPlaying(fake)

      setClock(EXPIRES_AT)
      fake.setError(4)
      fake.trigger('error')
      await flushPromises()

      expect(refreshLink).toHaveBeenCalledTimes(1)
      expect(wrapper.emitted('play-error')).toBeFalsy()
    })

    it('連結看起來還新（session 可能已被清掉）：也先換一次連結', async () => {
      const { wrapper, fake, refreshLink } = await setup()
      startPlaying(fake)

      fake.setError(4)
      fake.trigger('error')
      await flushPromises()

      expect(refreshLink).toHaveBeenCalledTimes(1)
      expect(wrapper.emitted('play-error')).toBeFalsy()
    })

    it('換了連結還是出錯：通知頁面切換畫質，不再一直換連結', async () => {
      const { wrapper, fake, refreshLink } = await setup()
      startPlaying(fake)

      fake.setError(4)
      fake.trigger('error')
      await flushPromises()
      fake.setError(4)
      fake.trigger('error')
      await flushPromises()

      expect(refreshLink).toHaveBeenCalledTimes(1)
      expect(wrapper.emitted('play-error')).toHaveLength(1)
    })

    it('換了連結、播放一下又在同一處出錯：不再換連結，改切換畫質', async () => {
      const { wrapper, fake, refreshLink } = await setup()
      startPlaying(fake)

      for (let i = 0; i < 3; i++) {
        fake.setError(4)
        fake.trigger('error')
        await flushPromises()
        fake.trigger('playing')
      }

      expect(refreshLink).toHaveBeenCalledTimes(1)
      expect(wrapper.emitted('play-error')).toHaveLength(2)
    })

    it('隔了一段時間才又出錯（session 又被清掉）：可以再換一次', async () => {
      const { fake, refreshLink } = await setup()
      startPlaying(fake)

      fake.setError(4)
      fake.trigger('error')
      await flushPromises()

      setClock(START + ERROR_REFRESH_INTERVAL_MS)
      fake.setError(4)
      fake.trigger('error')
      await flushPromises()

      expect(refreshLink).toHaveBeenCalledTimes(2)
    })

    it('換到的連結與原本相同（同一秒內產生）：src 沒變不會重新載入，回到原本的處理，通知頁面切換畫質', async () => {
      const { wrapper, fake, refreshLink } = await setup(async () => {
        await wrapper.setProps({ linkExpiresAt: Date.now() + SIX_HOURS })
      })
      startPlaying(fake)

      fake.setError(4)
      fake.trigger('error')
      await flushPromises()

      expect(refreshLink).toHaveBeenCalledTimes(1)
      expect(wrapper.emitted('play-error') ?? []).toHaveLength(1)
    })

    it('重取失敗、連結未到期：回到原本的處理，通知頁面切換畫質', async () => {
      const { wrapper, fake } = await setup(failing)
      startPlaying(fake)

      fake.setError(4)
      fake.trigger('error')
      await flushPromises()

      expect(wrapper.emitted('play-error')).toHaveLength(1)
      expect(h.toastAdd).not.toHaveBeenCalled()
    })

    it('前一次重取失敗後連結才到期，再出錯：再試一次，還是失敗就拿掉連結，不切換畫質', async () => {
      const { wrapper, fake, refreshLink } = await setup(failing)
      startPlaying(fake)

      setClock(EXPIRES_AT - 60 * 1000)
      fake.setError(2)
      fake.trigger('error')
      await flushPromises()
      expect(refreshLink).toHaveBeenCalledTimes(1)

      setClock(EXPIRES_AT)
      fake.setError(4)
      fake.trigger('error')
      await flushPromises()

      expect(refreshLink).toHaveBeenCalledTimes(2)
      fake.trigger('pause')
      expect(fake.videoEl.removeAttribute).toHaveBeenCalledWith('src')
      expect(wrapper.emitted('play-error')).toBeFalsy()
    })

    it('網路重試輪到時連結已到期：不重新載入舊連結，先取新連結', async () => {
      const { fake, refreshLink } = await setup(failing)
      startPlaying(fake)

      fake.setError(2)
      fake.trigger('error')
      await flushPromises()
      fake.src.mockClear()
      fake.load.mockClear()

      setClock(EXPIRES_AT)
      await new Promise(resolve => setTimeout(resolve, 2100))
      await flushPromises()

      expect(fake.src).not.toHaveBeenCalled()
      expect(fake.load).not.toHaveBeenCalled()
      expect(refreshLink).toHaveBeenCalledTimes(2)
      fake.trigger('pause')
      expect(fake.videoEl.removeAttribute).toHaveBeenCalledWith('src')
    })

    it('拿掉連結時通知頁面，頁面才能收起蓋住播放鈕的遮罩', async () => {
      const { wrapper, fake } = await setup()
      pauseAt(fake)

      await checkAt(EXPIRES_AT)
      await checkAt(EXPIRES_AT + LINK_CHECK_INTERVAL_MS)

      expect(wrapper.emitted('link-removed')).toHaveLength(1)
    })

    it('重取失敗、連結已到期：清掉出錯畫面才看得到播放鈕，並拿掉連結', async () => {
      const { wrapper, fake } = await setup(failing)
      startPlaying(fake)

      setClock(EXPIRES_AT)
      fake.setError(2)
      fake.setPaused(true)
      fake.trigger('error')
      await flushPromises()

      expect(fake.error()).toBeNull()
      expect(fake.videoEl.removeAttribute).toHaveBeenCalledWith('src')
      expect(h.toastAdd).toHaveBeenCalledTimes(1)
      expect(wrapper.emitted('play-error')).toBeFalsy()
    })
  })

  // 只有一條播放清單時，VHS 載入失敗不會送 error，只會每隔幾秒重試同一條清單（retryplaylist）。
  // 金鑰的一次性 token 用過就失效：第一段還沒載完就被打斷（例如剛開始就拖進度），重試時帶的是用過的 token，一直被拒。
  describe('VHS 重試播放清單', () => {
    const KEY_URL = 'https://example.com/backend/_hls/1/sh/uid/sig/hd/a.mp4/encryption.key'
    // VHS 的 onResponse 先收到金鑰的 403，接著重試清單
    const keyRejectedThenRetry = async (fake: { triggerTech: (e: string) => void }) => {
      rememberKeyToken({ uri: KEY_URL }, null, { url: KEY_URL, statusCode: 403 })
      fake.triggerTech('retryplaylist')
      await flushPromises()
    }

    it('金鑰被拒：換新連結重新取清單，並接續原本的進度', async () => {
      const { fake, refreshLink } = await setup()
      startPlaying(fake)
      fake.videoElementPlay.mockClear()

      await keyRejectedThenRetry(fake)

      expect(refreshLink).toHaveBeenCalledTimes(1)
      expect(fake.src).toHaveBeenCalledWith({ src: NEW_URL, type: 'video/mp4' })

      fake.seeks.length = 0
      fake.trigger('loadedmetadata')
      expect(fake.seeks).toEqual([3600])
      expect(fake.videoElementPlay).toHaveBeenCalledTimes(1)
    })

    it('金鑰沒被拒（切片暫時失敗，例如 5xx、429）：不換連結，交給 VHS 自己重試', async () => {
      const { fake, refreshLink } = await setup()
      startPlaying(fake)

      fake.triggerTech('retryplaylist')
      await flushPromises()

      expect(refreshLink).not.toHaveBeenCalled()
      expect(fake.src).not.toHaveBeenCalled()
    })

    it('換了連結還是一直被拒（不是 token 的問題）：換 3 次後通知頁面切換畫質一次，不再換', async () => {
      const { wrapper, fake, refreshLink } = await setup()
      startPlaying(fake)

      for (let i = 0; i < 6; i++) await keyRejectedThenRetry(fake)

      expect(refreshLink).toHaveBeenCalledTimes(3)
      expect(wrapper.emitted('play-error') ?? []).toHaveLength(1)
    })

    it('取新連結還沒回來時，舊清單又被拒幾次：不算次數，也不再發請求', async () => {
      let release!: () => void
      const gate = new Promise<void>((resolve) => { release = resolve })
      const { wrapper, fake, refreshLink } = await setup(async () => {
        await gate
        await wrapper.setProps({ src: NEW_URL, linkExpiresAt: Date.now() + SIX_HOURS })
      })
      startPlaying(fake)

      for (let i = 0; i < 5; i++) await keyRejectedThenRetry(fake)
      release()
      await flushPromises()

      expect(refreshLink).toHaveBeenCalledTimes(1)
      expect(wrapper.emitted('play-error')).toBeFalsy()
    })

    it('換好的連結載入成功後又被拒（學員又在第一段沒載完時拖進度）：可以再換', async () => {
      const { wrapper, fake, refreshLink } = await setup()
      startPlaying(fake)

      for (let i = 0; i < 3; i++) await keyRejectedThenRetry(fake)
      fake.trigger('loadedmetadata')
      await keyRejectedThenRetry(fake)

      expect(refreshLink).toHaveBeenCalledTimes(4)
      expect(wrapper.emitted('play-error')).toBeFalsy()
    })
  })

  it('重取途中離開頁面：之後結果回來不會出錯', async () => {
    let fail!: (e: Error) => void
    const gate = new Promise<void>((_, reject) => { fail = reject })
    const { wrapper, fake } = await setup(() => gate)
    startPlaying(fake)

    await checkAt(EXPIRES_AT)
    wrapper.unmount()
    mounted.length = 0
    fake.pause.mockClear()

    fail(new Error('down'))
    await flushPromises()

    expect(fake.pause).not.toHaveBeenCalled()
    expect(h.toastAdd).not.toHaveBeenCalled()
  })

  it('離開頁面後定時檢查停止', async () => {
    const { wrapper, fake, refreshLink } = await setup()
    startPlaying(fake)
    wrapper.unmount()
    mounted.length = 0

    await checkAt(EXPIRES_AT)

    expect(refreshLink).not.toHaveBeenCalled()
  })

  it('src 在沒有重取時變更（換課）：不接續舊進度', async () => {
    const { wrapper, fake } = await setup()
    startPlaying(fake)
    fake.videoElementPlay.mockClear()
    fake.seeks.length = 0

    await wrapper.setProps({ src: NEW_URL })
    await flushPromises()
    fake.trigger('loadedmetadata')

    expect(fake.seeks).toEqual([])
    expect(fake.videoElementPlay).not.toHaveBeenCalled()
  })
})
