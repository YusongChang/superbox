import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import BaseVideoPlayer from '~/components/player/BaseVideoPlayer.vue'
import { useAuthStore } from '~/stores/auth'

/*
 * 浮水印限於影片實際畫面（object-fit: contain）之內。
 * 作法同 BaseVideoPlayerSubtitlePosition.test.ts：Video.js 以替身取代，播放器根元素的
 * clientWidth／clientHeight 與內含 <video> 的 videoWidth／videoHeight 可控。
 * 另外 getBoundingClientRect 依元素分流：播放器根元素回傳播放器尺寸，浮水印回傳固定的 120×36。
 * 以 Math.random 控制位置、fake timers 推進浮水印的顯示／隱藏時程。
 */
const WM_TEXT = '測試浮水印'
const WM_WIDTH = 120
const WM_HEIGHT = 36

// 可調的浮水印量測值（beforeEach 還原）：尺寸，以及是否讓矩形隨 style.left／top 移動
const wm = { width: WM_WIDTH, height: WM_HEIGHT, positionAware: false, offsetX: 0 }

const h = vi.hoisted(() => {
  const state: {
    fakes: any[]
    height: number
    width: number
    videoWidth: number
    videoHeight: number
    els: HTMLElement[]
    toastAdd: ReturnType<typeof vi.fn>
  } = { fakes: [], height: 0, width: 0, videoWidth: 0, videoHeight: 0, els: [], toastAdd: vi.fn() }

  const createFake = () => {
    const handlers: Record<string, Array<{ fn: (...a: any[]) => void, once: boolean }>> = {}
    const names = (e: string | string[]) => (Array.isArray(e) ? e : [e])

    const rootEl = document.createElement('div')
    rootEl.className = 'video-js'
    Object.defineProperty(rootEl, 'clientHeight', { configurable: true, get: () => state.height })
    Object.defineProperty(rootEl, 'clientWidth', { configurable: true, get: () => state.width })
    const videoEl = document.createElement('video')
    Object.defineProperty(videoEl, 'videoWidth', { configurable: true, get: () => state.videoWidth })
    Object.defineProperty(videoEl, 'videoHeight', { configurable: true, get: () => state.videoHeight })
    rootEl.appendChild(videoEl)
    const controlBarEl = document.createElement('div')
    controlBarEl.className = 'vjs-control-bar'
    rootEl.appendChild(controlBarEl)
    document.body.appendChild(rootEl)
    state.els.push(rootEl)

    const base: any = {
      rootEl,
      el: () => rootEl,
      getChild: vi.fn((name: string) => (name === 'controlBar' ? { el: () => controlBarEl } : null)),
      getDescendant: vi.fn((): any => null),
      currentTime: vi.fn(() => 0),
      paused: vi.fn(() => true),
      duration: vi.fn(() => NaN),
      readyState: vi.fn(() => 4), // 已可播放：浮水印偵測立即啟動
      src: vi.fn(),
      load: vi.fn(),
      play: vi.fn(() => Promise.resolve()),
      pause: vi.fn(),
      error: vi.fn((): any => null),
      dispose: vi.fn(),
      isDisposed: vi.fn(() => false),
      isFullscreen: vi.fn(() => false),
      exitFullscreen: vi.fn(),
      reportUserActivity: vi.fn(),
      addClass: vi.fn(),
      removeClass: vi.fn(),
      tech: vi.fn(() => undefined),
      controlBar: { addChild: vi.fn(() => ({ el: () => document.createElement('div') })) },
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
    if (ready) Promise.resolve().then(ready)
    return fake
  })
}))

vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: vi.fn(), get: vi.fn().mockResolvedValue({ data: '' }) })
}))

vi.mock('primevue/usetoast', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return { ...actual, useToast: () => ({ add: h.state.toastAdd }) }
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

// 可記錄實例的 ResizeObserver 替身
class FakeResizeObserver {
  static instances: FakeResizeObserver[] = []
  disconnect = vi.fn()
  unobserve = vi.fn()
  constructor(public callback: (entries: any[], observer: any) => void) {
    FakeResizeObserver.instances.push(this)
  }

  observe() {}

  fire(entries: any[] = [{ contentRect: { height: 0 } }]) {
    this.callback(entries, this)
  }
}

const lastFake = () => h.state.fakes[h.state.fakes.length - 1]
const lastObserver = () => FakeResizeObserver.instances[FakeResizeObserver.instances.length - 1]!
const watermarkEl = () =>
  [...document.querySelectorAll<HTMLElement>('[translate="no"]')].find(el => el.textContent?.includes(WM_TEXT)) ?? null
const wmTop = () => watermarkEl()?.style.top
const wmLeft = () => watermarkEl()?.style.left

/** 與契約相同的位置公式：範圍起點 + 範圍大小 × 畫面內百分比 / 100，四捨五入到小數一位，加 % */
const pct = (start: number, size: number, inPicture: number) =>
  `${Math.round((start + (size * inPicture) / 100) * 10) / 10}%`

// updateWatermarkPosition 的隨機整數：Math.floor(random × 78) + 2
const RANDOM_LOW = 0 // → 畫面內 2%
const RANDOM_HIGH = 0.99 // → floor(77.22) + 2 = 79，畫面內 79%
const IN_PICTURE_LOW = 2
const IN_PICTURE_HIGH = 79

describe('BaseVideoPlayer - 浮水印限於影片畫面內', () => {
  let logSpy: ReturnType<typeof vi.spyOn>
  let errorSpy: ReturnType<typeof vi.spyOn>
  let randomSpy: ReturnType<typeof vi.spyOn> | null = null
  let rectSpy: ReturnType<typeof vi.spyOn>
  let wrapper: VueWrapper<any> | null = null
  let expiredSpy: ReturnType<typeof vi.fn>
  const unhandled: unknown[] = []
  const onUnhandled = (reason: unknown) => { unhandled.push(reason) }

  beforeEach(() => {
    setActivePinia(createPinia())
    const auth = useAuthStore()
    auth.token = 'test-token' // 防竄改迴圈只在已登入時運作
    expiredSpy = vi.fn().mockResolvedValue(undefined)
    ;(auth as any).handleTokenExpired = expiredSpy

    h.state.fakes.length = 0
    h.state.toastAdd.mockClear()
    h.state.width = 1308
    h.state.height = 936
    h.state.videoWidth = 1920
    h.state.videoHeight = 1080
    FakeResizeObserver.instances.length = 0
    wm.width = WM_WIDTH
    wm.height = WM_HEIGHT
    wm.positionAware = false
    wm.offsetX = 0
    unhandled.length = 0
    process.on('unhandledRejection', onUnhandled)
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    // 播放器根元素回傳播放器尺寸；浮水印回傳固定尺寸；其餘元素維持零尺寸
    rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const make = (width: number, height: number) =>
        ({ x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: () => ({}) }) as DOMRect
      if (this === lastFake()?.rootEl) return make(h.state.width, h.state.height)
      if (this.getAttribute('translate') === 'no') {
        if (!wm.positionAware) return make(wm.width, wm.height)
        // 位置感知：矩形的左上角依 style.left／top（播放器的百分比）換算，才能重現超出範圍的判定
        const style = (this as HTMLElement).style
        const left = (parseFloat(style.left) / 100) * h.state.width + wm.offsetX
        const top = (parseFloat(style.top) / 100) * h.state.height
        return {
          x: left, y: top, left, top, right: left + wm.width, bottom: top + wm.height,
          width: wm.width, height: wm.height, toJSON: () => ({})
        } as DOMRect
      }
      return make(0, 0)
    })
    vi.useFakeTimers()
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    h.state.els.forEach(el => el.remove())
    h.state.els.length = 0
    document.querySelectorAll('.video-js').forEach(el => el.remove())
    process.off('unhandledRejection', onUnhandled)
    vi.useRealTimers()
    vi.unstubAllGlobals()
    randomSpy?.mockRestore()
    randomSpy = null
    rectSpy.mockRestore()
    logSpy.mockRestore()
    errorSpy.mockRestore()
    expect(unhandled).toEqual([])
  })

  /** 等待 Video.js ready 回呼、nextTick 與重新渲染（不使用依賴計時器的 flushPromises） */
  const flush = async () => {
    for (let i = 0; i < 6; i++) {
      await Promise.resolve()
      await nextTick()
    }
  }

  const setup = async () => {
    wrapper = mount(BaseVideoPlayer, {
      props: {
        src: 'https://example.com/hd.mp4',
        videoCode: 'VID1',
        courseName: '課程',
        courseSeq: 1,
        watermarkText: WM_TEXT
      },
      global: { stubs: { Transition: false } }
    })
    await flush()
    expect(watermarkEl()).not.toBeNull()
    return { wrapper, fake: lastFake() }
  }

  const setRandom = (value: number) => {
    randomSpy?.mockRestore()
    randomSpy = vi.spyOn(Math, 'random').mockReturnValue(value)
  }

  /**
   * 推進時間（每次 1 秒，讓驅動迴圈逐秒執行）直到浮水印隱藏後重新顯示，
   * 此時 showWatermarkPhase 已依 Math.random 換了一次位置。
   * 時程常數以輪詢的方式涵蓋（顯示 3 分鐘 + 隱藏最長 10 分鐘 + 邊界），不寫死實作的時間。
   */
  const advanceToNextPosition = async () => {
    let sawHidden = false
    for (let i = 0; i < 1000; i++) {
      vi.advanceTimersByTime(1000)
      await flush()
      if (!watermarkEl()) sawHidden = true
      else if (sawHidden) return
    }
    throw new Error('浮水印沒有在預期時間內重新顯示')
  }

  /** 沒有觸發 handleTamperingDetected：浮水印還在、沒暫停影片、沒有提示或強制登出 */
  const expectNoTampering = (fake: any) => {
    expect(fake.pause).not.toHaveBeenCalled()
    expect(h.state.toastAdd).not.toHaveBeenCalled()
    expect(expiredSpy).not.toHaveBeenCalled()
    expect(errorSpy).not.toHaveBeenCalled()
  }

  const resizeViaObserver = async (width: number, height: number) => {
    h.state.width = width
    h.state.height = height
    lastObserver().fire()
    await flush()
  }

  describe('換位置後在影片畫面內', () => {
    it('1308×936、1920×1080：top 在 10.7 + 78.6 × randomTop / 100（隨機 0 → 下界）', async () => {
      const { fake } = await setup()
      setRandom(RANDOM_LOW)
      await advanceToNextPosition()
      // randomTop = 2 → 10.7 + 78.6 × 2 / 100 = 12.272 → 12.3；randomLeft = 2 → 2
      expect(wmTop()).toBe('12.3%')
      expect(wmTop()).toBe(pct(10.7, 78.6, IN_PICTURE_LOW))
      expect(wmLeft()).toBe('2%')
      expectNoTampering(fake)
    })

    it('1308×936、1920×1080：隨機 0.99 → 上界', async () => {
      const { fake } = await setup()
      setRandom(RANDOM_HIGH)
      await advanceToNextPosition()
      // randomTop = 79 → 10.7 + 78.6 × 79 / 100 = 72.794 → 72.8；randomLeft = 79
      expect(wmTop()).toBe('72.8%')
      expect(wmTop()).toBe(pct(10.7, 78.6, IN_PICTURE_HIGH))
      expect(wmLeft()).toBe('79%')
      expectNoTampering(fake)
    })

    it('上下界的浮水印矩形都落在影片畫面（top 10.7%–89.3%）之內', async () => {
      await setup()
      // 浮水印高 36px 在 936px 的播放器 = 3.85%
      const pictureTop = 10.7
      const pictureBottom = 10.7 + 78.6
      const wmHeightPct = (WM_HEIGHT / 936) * 100
      for (const value of [RANDOM_LOW, RANDOM_HIGH]) {
        setRandom(value)
        await advanceToNextPosition()
        const top = parseFloat(wmTop()!)
        expect(top).toBeGreaterThanOrEqual(pictureTop)
        expect(top + wmHeightPct).toBeLessThanOrEqual(pictureBottom)
      }
    })

    it('4:3 影片（640×480）：left 從 2.3 起，隨機 0 → 4.2%、隨機 0.99 → 77.7%', async () => {
      h.state.videoWidth = 640
      h.state.videoHeight = 480
      const { fake } = await setup()

      setRandom(RANDOM_LOW)
      await advanceToNextPosition()
      // left = 2.3 + 95.4 × 2 / 100 = 4.208 → 4.2；top 沒有上下黑邊 → randomTop = 2
      expect(wmLeft()).toBe('4.2%')
      expect(wmLeft()).toBe(pct(2.3, 95.4, IN_PICTURE_LOW))
      expect(wmTop()).toBe('2%')

      setRandom(RANDOM_HIGH)
      await advanceToNextPosition()
      // left = 2.3 + 95.4 × 79 / 100 = 77.666 → 77.7；top = 79
      expect(wmLeft()).toBe('77.7%')
      expect(wmLeft()).toBe(pct(2.3, 95.4, IN_PICTURE_HIGH))
      expect(wmTop()).toBe('79%')
      expectNoTampering(fake)
    })

    it('沒有黑邊（1280×720、16:9）：位置與修改前相同，top／left 就是 randomTop／randomLeft', async () => {
      h.state.width = 1280
      h.state.height = 720
      const { fake } = await setup()

      setRandom(RANDOM_LOW)
      await advanceToNextPosition()
      expect(wmTop()).toBe('2%')
      expect(wmLeft()).toBe('2%')

      setRandom(RANDOM_HIGH)
      await advanceToNextPosition()
      expect(wmTop()).toBe('79%')
      expect(wmLeft()).toBe('79%')
      expectNoTampering(fake)
    })

    it('影片原始尺寸尚不可用（0×0）：以 16:9 計算，與 1920×1080 相同', async () => {
      h.state.videoWidth = 0
      h.state.videoHeight = 0
      await setup()
      setRandom(RANDOM_LOW)
      await advanceToNextPosition()
      expect(wmTop()).toBe('12.3%')
    })

    it('載入中繼資料後依新的影片尺寸改變範圍：0×0 → 4:3 後 left 從 2.3 起', async () => {
      h.state.videoWidth = 0
      h.state.videoHeight = 0
      const { fake } = await setup()
      h.state.videoWidth = 640
      h.state.videoHeight = 480
      fake.trigger('loadedmetadata')
      await flush()

      setRandom(RANDOM_LOW)
      await advanceToNextPosition()
      expect(wmLeft()).toBe('4.2%')
      expect(wmTop()).toBe('2%')
    })
  })

  describe('clampWatermarkPosition 的下限', () => {
    it('首次顯示的初始位置（3%）落在上方黑邊時，被夾到畫面上緣 10.7%', async () => {
      const { fake } = await setup()
      expect(wmTop()).toBe('10.7%')
      expect(wmLeft()).toBe('3%') // left 沒有左邊黑邊，不調整
      expectNoTampering(fake)
    })

    it('沒有黑邊（1280×720）：初始位置不調整', async () => {
      h.state.width = 1280
      h.state.height = 720
      await setup()
      expect(wmTop()).toBe('3%')
      expect(wmLeft()).toBe('3%')
    })

    it('左右黑邊較大時（1920×936、4:3）：left 被夾到畫面左緣 17.5%', async () => {
      h.state.width = 1920
      h.state.height = 936
      h.state.videoWidth = 640
      h.state.videoHeight = 480
      await setup()
      // pictureWidth = min(1920, 936 / 0.75 = 1248) = 1248；left = 336 → 336 / 1920 × 100 = 17.5
      expect(wmLeft()).toBe('17.5%')
      expect(wmTop()).toBe('3%')
    })
  })

  describe('播放器尺寸改變（ResizeObserver）', () => {
    it('從 16:9 的 1280×720 改為 1308×936：顯示中的浮水印被夾回新畫面的上緣 10.7%', async () => {
      h.state.width = 1280
      h.state.height = 720
      const { fake } = await setup()
      expect(wmTop()).toBe('3%')

      await resizeViaObserver(1308, 936)
      expect(wmTop()).toBe('10.7%')
      expect(wmLeft()).toBe('3%')
      expectNoTampering(fake)
    })

    it('改為直向 390×844：夾回畫面上緣 37%', async () => {
      const { fake } = await setup()
      await resizeViaObserver(390, 844)
      // top = 312.3 / 844 × 100 = 37
      expect(wmTop()).toBe('37%')
      expectNoTampering(fake)
    })

    it('位置在下方時，改為較小的畫面範圍：夾回畫面下緣扣掉浮水印高度', async () => {
      h.state.width = 1280
      h.state.height = 720
      const { fake } = await setup()
      setRandom(RANDOM_HIGH)
      await advanceToNextPosition()
      expect(wmTop()).toBe('79%')

      await resizeViaObserver(390, 844)
      // 畫面 top 37、height 26（%）；浮水印高 36 / 844 = 4.27%
      // maxTop = 37 + (26 − 4.265…) = 58.73… → 58.7
      expect(wmTop()).toBe('58.7%')
      expectNoTampering(fake)
    })

    it('位置在新上緣之上時被夾回，之後放大不會往回推', async () => {
      const { fake } = await setup()
      setRandom(RANDOM_LOW)
      await advanceToNextPosition()
      const before = { top: wmTop(), left: wmLeft() }

      await resizeViaObserver(754, 624)
      // 754×624：pictureHeight = 424.1…，top = 99.9 → 99.9 / 624 × 100 = 16.0%；原本 12.3% 在上方黑邊 → 夾到新上緣
      expect(wmTop()).toBe('16%')
      expect(wmLeft()).toBe(before.left)

      // 回到原尺寸後位置維持（只夾回，不往回推）
      await resizeViaObserver(1308, 936)
      expect(wmTop()).toBe('16%')
      expectNoTampering(fake)
    })

    it('浮水印隱藏期間尺寸改變不會出錯，下次顯示依新範圍換位置', async () => {
      h.state.width = 1280
      h.state.height = 720
      const { fake } = await setup()

      // 推進到浮水印被隱藏
      for (let i = 0; i < 400 && watermarkEl(); i++) {
        vi.advanceTimersByTime(1000)
        await flush()
      }
      expect(watermarkEl()).toBeNull()

      await resizeViaObserver(1308, 936)
      expect(watermarkEl()).toBeNull()

      setRandom(RANDOM_LOW)
      await advanceToNextPosition()
      expect(wmTop()).toBe('12.3%')
      expectNoTampering(fake)
    })

    it('量到寬或高為 0 時忽略，不改變範圍與位置', async () => {
      const { fake } = await setup()
      expect(wmTop()).toBe('10.7%')
      await resizeViaObserver(0, 936)
      await resizeViaObserver(1308, 0)
      expect(wmTop()).toBe('10.7%')
      expect(watermarkEl()).not.toBeNull()
      expectNoTampering(fake)
    })
  })

  describe('防竄改偵測不因位置變更而誤判', () => {
    it('對照：真的竄改浮水印文字時，這套替身能偵測到（確認 expectNoTampering 不是空轉）', async () => {
      const { fake } = await setup()
      vi.advanceTimersByTime(5000) // 超過顯示後的穩定時間
      await flush()
      watermarkEl()!.textContent = '被改過的文字'
      vi.advanceTimersByTime(3000)
      await flush()
      expect(fake.pause).toHaveBeenCalled()
      expect(h.state.toastAdd).toHaveBeenCalled()
      expect(expiredSpy).toHaveBeenCalled()
    })

    it('跨越數輪顯示週期，每次換位置後都沒有觸發 handleTamperingDetected', async () => {
      const { fake } = await setup()
      for (const value of [RANDOM_LOW, RANDOM_HIGH, 0.5, RANDOM_LOW]) {
        setRandom(value)
        await advanceToNextPosition()
        // 再推進一段時間，讓偵測迴圈在顯示穩定後實際檢查
        vi.advanceTimersByTime(10_000)
        await flush()
        expect(watermarkEl()).not.toBeNull()
        expectNoTampering(fake)
      }
    })

    it('4:3 影片與直向播放器的週期中同樣沒有誤判', async () => {
      h.state.width = 390
      h.state.height = 844
      h.state.videoWidth = 640
      h.state.videoHeight = 480
      const { fake } = await setup()
      for (const value of [RANDOM_LOW, RANDOM_HIGH]) {
        setRandom(value)
        await advanceToNextPosition()
        vi.advanceTimersByTime(10_000)
        await flush()
        expectNoTampering(fake)
      }
    })
  })

  describe('夾回的邊界與偵測（Task 6.8）', () => {
    const SETTLE_MS = 1500 // 夾回後位置 transition 期間；契約值

    /** 推進 1 秒、等待非同步，回傳是否已觸發竄改（以暫停影片判斷） */
    const tickOnce = async (fake: any) => {
      vi.advanceTimersByTime(1000)
      await flush()
      return fake.pause.mock.calls.length > 0
    }

    /** 讓顯示後的穩定時間與起始寬限過去，之後的偵測才會實際執行 */
    const settleDetection = async () => {
      vi.advanceTimersByTime(5000)
      await flush()
    }

    describe('(a) 浮水印比畫面高：不得讓偵測永久停擺（F1）', () => {
      it('高浮水印、播放器尺寸每秒來回改變、浮水印被設為 visibility: hidden：5 個 tick 內觸發竄改', async () => {
        wm.height = 10_000 // 遠高於播放器與畫面
        const { fake } = await setup()
        watermarkEl()!.style.visibility = 'hidden'

        let detected = false
        for (let i = 0; i < 5 && !detected; i++) {
          // 1308×900 的畫面上緣 9.1%、1308×936 為 10.7%，來回使可放範圍每秒改變
          await resizeViaObserver(1308, i % 2 === 0 ? 900 : 936)
          detected = await tickOnce(fake)
        }
        expect(detected).toBe(true)
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('hidden'))
        expect(expiredSpy).toHaveBeenCalled()
      })

      it('高浮水印、尺寸來回改變：位置穩定在 0%（放不進畫面的軸改用整個播放器），不會每秒反覆夾回', async () => {
        wm.height = 10_000
        await setup()
        // 只看位置：高度 10000px 的浮水印本身遠超出播放器，穩定後 out-of-bounds 的判定是正確的，不在此斷言
        for (let i = 0; i < 4; i++) {
          await resizeViaObserver(1308, i % 2 === 0 ? 900 : 936)
          vi.advanceTimersByTime(1000)
          await flush()
          expect(wmTop()).toBe('0%')
        }
      })

      it('高浮水印、尺寸來回改變：文字被改也在 5 個 tick 內偵測到', async () => {
        wm.height = 10_000
        const { fake } = await setup()
        watermarkEl()!.textContent = '被改過的文字'
        let detected = false
        for (let i = 0; i < 5 && !detected; i++) {
          await resizeViaObserver(1308, i % 2 === 0 ? 900 : 936)
          detected = await tickOnce(fake)
        }
        expect(detected).toBe(true)
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('text'))
      })
    })

    describe('(b) 浮水印比畫面寬：left 夾到 0% 而不是畫面左緣（F2）', () => {
      it('播放器 358×201.4、4:3 影片、浮水印寬 430px：left 為 0%，數輪週期都不觸發竄改', async () => {
        h.state.width = 358
        h.state.height = 201.4
        h.state.videoWidth = 640
        h.state.videoHeight = 480
        wm.width = 430
        wm.positionAware = true
        const { fake } = await setup()

        // 畫面左緣約 12.5%、寬 75%：浮水印寬 120% 放不進，left 改用整個播放器 → 0%
        expect(wmLeft()).toBe('0%')
        // 高 36px / 201.4px = 17.9% 放得進畫面（畫面佔滿高度），top 不受影響
        expect(wmTop()).toBe('3%')

        for (const value of [RANDOM_LOW, RANDOM_HIGH, 0.5]) {
          setRandom(value)
          await advanceToNextPosition()
          // 偵測在顯示穩定後實際執行：out-of-bounds（交集比例 358 / 430 = 83%）不得誤判
          vi.advanceTimersByTime(10_000)
          await flush()
          expect(watermarkEl()).not.toBeNull()
          expectNoTampering(fake)
        }
      })

      it('浮水印寬超過整個播放器（1500px = 114.7%）：left 為 0%，高度放得進畫面時 top 仍限於畫面上緣', async () => {
        wm.width = 1500
        const { fake } = await setup() // 1308×936、16:9：畫面上緣 10.7%
        expect(wmLeft()).toBe('0%')
        expect(wmTop()).toBe('10.7%')
        expectNoTampering(fake)
      })
    })

    describe('(c) 依軸判斷：放得進畫面的軸仍以畫面邊緣為下限', () => {
      it('浮水印高度放不進畫面（1000px = 106.8%）但寬度放得進：top 為 0%，left 仍是畫面左緣 17.5%', async () => {
        h.state.width = 1920
        h.state.height = 936
        h.state.videoWidth = 640
        h.state.videoHeight = 480
        wm.height = 1000
        const { fake } = await setup()
        expect(wmTop()).toBe('0%')
        expect(wmLeft()).toBe('17.5%')
        expectNoTampering(fake)
      })

      it('浮水印放得進畫面時：位置在畫面上方黑邊仍被夾到畫面上緣 10.7%', async () => {
        await setup()
        expect(wmTop()).toBe('10.7%')
      })
    })

    describe('(d) 夾回後 1.5 秒內只略過超出範圍的判定', () => {
      /** 讓偵測進入穩定狀態，再以 ResizeObserver 觸發一次夾回（top 3% → 新畫面上緣 37%） */
      const setupAfterClamp = async () => {
        h.state.width = 1280
        h.state.height = 720
        const { fake } = await setup()
        await settleDetection()
        expect(wmTop()).toBe('3%')
        await resizeViaObserver(390, 844) // 夾回，lastClampAt = 現在
        expect(wmTop()).toBe('37%')
        expectNoTampering(fake)
        return fake
      }

      it('夾回後 1 秒（仍在 1.5 秒內）浮水印文字被改：下一個 tick 立即觸發', async () => {
        const fake = await setupAfterClamp()
        watermarkEl()!.textContent = '被改過的文字'
        expect(await tickOnce(fake)).toBe(true) // 只前進 1000ms，小於 SETTLE_MS
        expect(1000).toBeLessThan(SETTLE_MS)
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('text'))
        expect(expiredSpy).toHaveBeenCalled()
      })

      it('夾回後 1 秒浮水印顏色被改成紅色：下一個 tick 立即觸發', async () => {
        const fake = await setupAfterClamp()
        watermarkEl()!.style.color = 'rgb(255, 0, 0)'
        expect(await tickOnce(fake)).toBe(true)
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('color'))
      })

      it('夾回後 1 秒浮水印被隱藏（display: none）：下一個 tick 立即觸發 hidden', async () => {
        const fake = await setupAfterClamp()
        watermarkEl()!.style.display = 'none'
        expect(await tickOnce(fake)).toBe(true)
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('hidden'))
      })

      it('夾回後 1 秒浮水印超出範圍：略過（transition 期間），超過 1.5 秒後的 tick 才判定 out-of-bounds', async () => {
        wm.positionAware = true
        const fake = await setupAfterClamp()
        wm.offsetX = 5000 // 整個移出播放器
        expect(await tickOnce(fake)).toBe(false) // 距夾回 1000ms：略過
        expectNoTampering(fake)
        expect(await tickOnce(fake)).toBe(true) // 距夾回 2000ms：判定
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('out-of-bounds'))
      })
    })

    describe('連續夾回時「超出範圍」最多略過 10 秒（Task 6.9）', () => {
      // 兩種播放器尺寸，浮水印（高 200px）在兩種尺寸下都放得進畫面，但可放範圍的 top 不重疊：
      //   A 390×844（16:9）：畫面 top 37%、高 26%，浮水印 23.7% → top 範圍 [37, 39.3]
      //   B 1308×300：沒有上下黑邊，浮水印 66.7% → top 範圍 [0, 33.3]
      // 每次切換尺寸都必須夾回（A→B 夾到 33.3%，B→A 夾到 37%）
      const SIZE_A = [390, 844] as const
      const SIZE_B = [1308, 300] as const

      const setupAlternating = async () => {
        h.state.width = SIZE_A[0]
        h.state.height = SIZE_A[1]
        wm.height = 200
        wm.positionAware = true
        const { fake } = await setup()
        expect(wmTop()).toBe('37%')
        return fake
      }

      /** 第 i 秒（從 1 起）：奇數秒切到 B、偶數秒切到 A，並確認這一秒確實夾回 */
      const alternateAndTick = async (fake: any, i: number) => {
        const [w, hh] = i % 2 === 1 ? SIZE_B : SIZE_A
        await resizeViaObserver(w, hh)
        expect(wmTop()).toBe(i % 2 === 1 ? '33.3%' : '37%')
        return tickOnce(fake)
      }

      it('每秒夾回的同時浮水印被移出播放器：10 秒前不判定，12 秒內判定 out-of-bounds', async () => {
        const fake = await setupAlternating()
        wm.offsetX = 5000 // 整個移出播放器

        let detectedAt = 0
        for (let i = 1; i <= 12 && !detectedAt; i++) {
          if (await alternateAndTick(fake, i)) detectedAt = i
        }
        expect(detectedAt).toBeGreaterThan(9) // 連續夾回未滿 10 秒：仍略過
        expect(detectedAt).toBeLessThanOrEqual(12)
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('out-of-bounds'))
        expect(expiredSpy).toHaveBeenCalled()
      })

      it('每秒夾回時其他竄改（文字被改）仍在 5 個 tick 內判定', async () => {
        const fake = await setupAlternating()
        const el = watermarkEl()!
        el.textContent = '被改過的文字' // 之後 watermarkEl() 以文字找不到，改用保留的元素確認位置
        let detected = false
        for (let i = 1; i <= 5 && !detected; i++) {
          const [w, hh] = i % 2 === 1 ? SIZE_B : SIZE_A
          await resizeViaObserver(w, hh)
          expect(el.style.top).toBe(i % 2 === 1 ? '33.3%' : '37%')
          detected = await tickOnce(fake)
        }
        expect(detected).toBe(true)
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('text'))
      })

      it('連續夾回 8 秒、停 3 秒、再夾回一次：略過期間重新起算，之後 1.5 秒內仍略過，超過才判定', async () => {
        const fake = await setupAlternating()
        for (let i = 1; i <= 8; i++) {
          expect(await alternateAndTick(fake, i)).toBe(false)
        }
        // 停止夾回 3 秒（尺寸不變、浮水印在範圍內）
        for (let i = 0; i < 3; i++) expect(await tickOnce(fake)).toBe(false)

        wm.offsetX = 5000 // 移出播放器
        await resizeViaObserver(...SIZE_B) // 第 8 秒停在 A，這次切到 B → 夾回
        expect(wmTop()).toBe('33.3%')
        // 距夾回 1 秒：重新起算，仍在略過期間（若沿用 11 秒前的起點，這裡就會判定）
        expect(await tickOnce(fake)).toBe(false)
        expectNoTampering(fake)
        // 距夾回 2 秒：超過 1.5 秒，判定
        expect(await tickOnce(fake)).toBe(true)
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('out-of-bounds'))
      })
    })

    describe('連續夾回進入隱藏階段後（Task 6.9 審查後追加）', () => {
      it('連續夾回中進入隱藏階段，下一輪顯示後單次夾回且浮水印在播放器外：夾回後 1.5 秒內不判定，之後才判定 out-of-bounds', async () => {
        h.state.width = 390
        h.state.height = 844
        wm.height = 200
        wm.positionAware = true
        const { fake } = await setup()

        // 每秒在 A（390×844）與 B（1308×300）間切換，連續夾回直到顯示階段結束（浮水印被移除）
        let sizeIsA = true
        for (let i = 0; i < 400 && watermarkEl(); i++) {
          sizeIsA = !sizeIsA
          await resizeViaObserver(...(sizeIsA ? [390, 844] as const : [1308, 300] as const))
          vi.advanceTimersByTime(1000)
          await flush()
        }
        expect(watermarkEl()).toBeNull() // 已進入隱藏階段，連續夾回超過 10 秒
        expectNoTampering(fake) // 浮水印都在播放器內，連續夾回本身不誤判

        // 隱藏階段不夾回（沒有浮水印），推進到下一輪顯示；起點不應停留在隱藏前
        for (let i = 0; i < 1000 && !watermarkEl(); i++) {
          vi.advanceTimersByTime(1000)
          await flush()
        }
        expect(watermarkEl()).not.toBeNull()

        // 顯示後 1 秒（偵測要到 2 秒後才開始），浮水印移出播放器並切到另一種尺寸，單次夾回
        await tickOnce(fake)
        wm.offsetX = 5000
        sizeIsA = !sizeIsA
        await resizeViaObserver(...(sizeIsA ? [390, 844] as const : [1308, 300] as const))
        const top = parseFloat(wmTop()!)
        if (sizeIsA) expect(top).toBeGreaterThanOrEqual(37)
        else expect(top).toBeLessThanOrEqual(33.3)

        // 偵測開始的第一個 tick 距夾回 1 秒：仍在 1.5 秒內，略過
        expect(await tickOnce(fake)).toBe(false)
        expectNoTampering(fake)
        // 距夾回 2 秒：判定
        expect(await tickOnce(fake)).toBe(true)
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('out-of-bounds'))
      })
    })

    describe('(e) 夾回後 1.5 秒內移除浮水印節點，MutationObserver 仍觸發 missing', () => {
      it('夾回當下立即移除節點：觸發竄改（missing）', async () => {
        h.state.width = 1280
        h.state.height = 720
        const { fake } = await setup()
        await settleDetection()
        await resizeViaObserver(390, 844) // 夾回
        expect(wmTop()).toBe('37%')
        expectNoTampering(fake)

        watermarkEl()!.remove()
        await flush()
        expect(fake.pause).toHaveBeenCalled()
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('missing'))
        expect(expiredSpy).toHaveBeenCalled()
      })

      it('對照：浮水印在隱藏階段由迴圈自行移除，不視為竄改', async () => {
        h.state.width = 1280
        h.state.height = 720
        const { fake } = await setup()
        for (let i = 0; i < 400 && watermarkEl(); i++) {
          vi.advanceTimersByTime(1000)
          await flush()
        }
        expect(watermarkEl()).toBeNull()
        expectNoTampering(fake)
      })
    })
  })
})
