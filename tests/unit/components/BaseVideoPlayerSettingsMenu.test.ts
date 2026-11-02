import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import BaseVideoPlayer from '~/components/player/BaseVideoPlayer.vue'

/*
 * 設定選單的高度上限：小螢幕上選單比影片高，標題列不能跑出畫面上方。
 * 契約（只列這支測試用到的部分）：
 * - 開啟時，行內 max-height = floor(.video-js 的 getBoundingClientRect().bottom − 選單的 CSS bottom − 8)，
 *   不小於 80px；算不出有限數值時不設行內 max-height（不限制）。
 * - 開著時，window 的 scroll、resize 與 .video-js 的 ResizeObserver 回呼都會重新計算。
 * - 關閉與卸載時，加入的 scroll、resize 監聽以同一個函式移除，ResizeObserver 會 disconnect。
 * - 開啟後 await nextTick 期間若已關閉或已卸載，就不加入任何監聽。
 * - 樣式：容器 display: flex + flex-direction: column，.settings-menu 在內部捲動，
 *   ≤640px 的 .settings-menu-container 不再設定 max-height。
 *
 * 元件測試（happy-dom）不會載入 SFC 的樣式，所以選單的 CSS bottom 讀到空字串（offset 為 0）；
 * 需要非零的 offset 時，只對選單元素 stub getComputedStyle。樣式的部分改為靜態檢查原始碼。
 * 預期的 px 值都是照公式手算的數字，不匯入 ~/utils/settingsMenu。
 */

// 可控的假 Video.js player：on/one/off/trigger 會真的儲存並觸發 handler，
// el() 回傳掛在 document.body 的真實 DOM（class=video-js，供 Teleport 使用），
// 其 getBoundingClientRect().bottom 由 state.bottom 控制
const h = vi.hoisted(() => {
  const state: { fakes: any[], els: HTMLElement[], bottom: number } = { fakes: [], els: [], bottom: 0 }

  const createFake = () => {
    const handlers: Record<string, Array<{ fn: (...a: any[]) => void, once: boolean }>> = {}
    const names = (e: string | string[]) => (Array.isArray(e) ? e : [e])

    const rootEl = document.createElement('div')
    rootEl.className = 'video-js'
    rootEl.getBoundingClientRect = vi.fn(() => ({
      x: 0,
      y: state.bottom - 200,
      width: 390,
      height: 200,
      top: state.bottom - 200,
      left: 0,
      right: 390,
      bottom: state.bottom,
      toJSON: () => ({})
    }) as DOMRect)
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
      playbackRate: vi.fn(),
      src: vi.fn(),
      load: vi.fn(),
      play: vi.fn(() => Promise.resolve()),
      pause: vi.fn(),
      error: vi.fn((): any => null),
      dispose: vi.fn(),
      isDisposed: vi.fn(() => false),
      isFullscreen: vi.fn(() => false),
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
    // 於 player 指派完成後才呼叫 ready（與真實 Video.js 相同，ready 為非同步）
    if (ready) Promise.resolve().then(ready)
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

// 可記錄實例的 ResizeObserver 替身
class FakeResizeObserver {
  static instances: FakeResizeObserver[] = []
  observed: Element[] = []
  disconnect = vi.fn()
  unobserve = vi.fn()
  constructor(public callback: (entries: any[], observer: any) => void) {
    FakeResizeObserver.instances.push(this)
  }

  observe(el: Element) {
    this.observed.push(el)
  }

  fire(entries: any[] = [{ contentRect: { height: 0 } }]) {
    this.callback(entries, this)
  }
}

// 在 stub 之前取得原本的 getComputedStyle，stub 時其餘元素都交給它
const realGetComputedStyle = window.getComputedStyle.bind(window)

/** 只讓選單元素讀到指定的 CSS bottom，其餘屬性與其餘元素維持原樣 */
const stubMenuCssBottom = (bottom: string) => {
  vi.stubGlobal('getComputedStyle', (el: Element, pseudo?: string | null) => {
    const style = realGetComputedStyle(el, pseudo)
    if (!(el as HTMLElement).classList?.contains('settings-menu-container')) return style
    return new Proxy(style, {
      get(target, prop) {
        if (prop === 'bottom') return bottom
        if (prop === 'getPropertyValue') {
          return (name: string) => (name === 'bottom' ? bottom : target.getPropertyValue(name))
        }
        const value = Reflect.get(target, prop, target)
        return typeof value === 'function' ? value.bind(target) : value
      }
    })
  })
}

interface ListenerEvent {
  kind: 'add' | 'remove'
  type: string
  fn: unknown
  options: unknown
  /** 與 DOM 配對加入與移除的條件之一；passive 不影響配對 */
  capture: boolean
  /** 所有 spy 共用的呼叫順序，用來還原加入與移除的先後 */
  order: number
}

const captureOf = (options: unknown) =>
  options === true
  || (typeof options === 'object' && options !== null && (options as { capture?: boolean }).capture === true)

const lastFake = () => h.state.fakes[h.state.fakes.length - 1]
const settingsButton = () => document.querySelector<HTMLElement>('.vjs-settings-button')
const menuContainer = () => document.querySelector<HTMLElement>('.settings-menu-container')
const maxHeight = () => menuContainer()?.style.maxHeight

describe('BaseVideoPlayer - 設定選單的高度上限', () => {
  let wrapper: VueWrapper<any> | null = null
  let addSpy: MockInstance | null = null
  let removeSpy: MockInstance | null = null
  const unhandled: unknown[] = []
  const onUnhandled = (reason: unknown) => { unhandled.push(reason) }

  beforeEach(() => {
    setActivePinia(createPinia())
    h.state.fakes.length = 0
    h.state.bottom = 300
    FakeResizeObserver.instances.length = 0
    unhandled.length = 0
    process.on('unhandledRejection', onUnhandled)
    // 掛載前安裝：元件在開啟選單時才建立自己的觀察者
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    addSpy?.mockRestore()
    removeSpy?.mockRestore()
    addSpy = null
    removeSpy = null
    h.state.els.forEach((el) => {
      delete (el as any).getBoundingClientRect
      el.remove()
    })
    h.state.els.length = 0
    document.querySelectorAll('.video-js').forEach(el => el.remove())
    process.off('unhandledRejection', onUnhandled)
    // 還原 ResizeObserver 與 getComputedStyle 的 stub
    vi.unstubAllGlobals()
    expect(unhandled).toEqual([])
  })

  const setup = async () => {
    wrapper = mount(BaseVideoPlayer, {
      props: { src: 'https://example.com/hd.mp4', videoCode: 'VID1', courseName: '課程', courseSeq: 1 }
    })
    // 等 ready 回呼讓 isPlayerReady 變成 true，Teleport 才會渲染，設定按鈕也才會加入控制列
    await flushPromises()
    expect(settingsButton(), '設定按鈕應已加入控制列').not.toBeNull()
    return { wrapper: wrapper!, fake: lastFake() }
  }

  const toggleSettings = async () => {
    settingsButton()!.click()
    await flushPromises()
  }

  const openSettings = async () => {
    await toggleSettings()
    expect(menuContainer(), '設定選單應已開啟').not.toBeNull()
  }

  const clickItem = async (text: string) => {
    const item = Array.from(document.querySelectorAll<HTMLElement>('.settings-item'))
      .find(el => el.textContent?.includes(text))
    expect(item, `找不到選單項目：${text}`).toBeTruthy()
    item!.click()
    await flushPromises()
  }

  // 以事件（而不是掛載後的狀態）記錄 window 的監聽；掛載時元件自己加的 resize 監聽不在記錄內
  const watchWindowListeners = () => {
    addSpy = vi.spyOn(window, 'addEventListener')
    removeSpy = vi.spyOn(window, 'removeEventListener')
  }

  const windowEvents = (type: string): ListenerEvent[] => {
    const toEvents = (spy: MockInstance | null, kind: ListenerEvent['kind']): ListenerEvent[] =>
      (spy?.mock.calls ?? []).map((call, i) => ({
        kind,
        type: call[0] as string,
        fn: call[1],
        options: call[2],
        capture: captureOf(call[2]),
        order: spy!.mock.invocationCallOrder[i]!
      }))
    return [...toEvents(addSpy, 'add'), ...toEvents(removeSpy, 'remove')]
      .filter(event => event.type === type)
      .sort((a, b) => a.order - b.order)
  }

  const addsOf = (type: string) => windowEvents(type).filter(event => event.kind === 'add')

  // 依加入與移除的順序重播：仍掛在 window 上的監聽（DOM 以類型、函式與 capture 配對）
  const liveListeners = (type: string) => {
    const live: ListenerEvent[] = []
    for (const event of windowEvents(type)) {
      const index = live.findIndex(l => l.fn === event.fn && l.capture === event.capture)
      if (event.kind === 'add') {
        if (index === -1) live.push(event)
      } else if (index !== -1) {
        live.splice(index, 1)
      }
    }
    return live
  }

  // 每一個加入的監聽，之後都有以同一個函式（與同樣的 capture）移除，沒有殘留；
  // atLeast 為至少要加入過幾個（選單確實開著的測試要求 1，免得沒有加入任何監聽時空轉通過）
  const expectEveryAddedListenerRemoved = (type: string, atLeast = 0) => {
    const events = windowEvents(type)
    const adds = events.filter(event => event.kind === 'add')
    expect(adds.length, `${type} 監聽應該已加入`).toBeGreaterThanOrEqual(atLeast)
    for (const add of adds) {
      const removed = events.some(event =>
        event.kind === 'remove' && event.fn === add.fn && event.capture === add.capture && event.order > add.order)
      expect(removed, `${type} 監聽沒有以同一個函式移除`).toBe(true)
    }
    expect(liveListeners(type)).toEqual([])
  }

  describe('開啟時依播放器底邊設定行內 max-height', () => {
    it('前提：元件測試不載入 SFC 樣式，選單的 CSS bottom 讀不到數值（offset 為 0）', async () => {
      await setup()
      await openSettings()
      expect(parseFloat(getComputedStyle(menuContainer()!).bottom) || 0).toBe(0)
    })

    it('尚未開啟時沒有設定選單', async () => {
      await setup()
      expect(menuContainer()).toBeNull()
    })

    it.each([
      [265.4, '257px'],
      [248.5, '240px'],
      [295.8, '287px'],
      [1000, '992px'],
    ])('播放器底邊 %f、CSS bottom 0：行內 max-height 為 %s（底邊 − 8，無條件捨去）', async (bottom, expected) => {
      h.state.bottom = bottom
      await setup()
      await openSettings()
      expect(maxHeight()).toBe(expected)
    })

    it('開啟時量的是 .video-js 的矩形', async () => {
      const { fake } = await setup()
      await openSettings()
      expect(fake.rootEl.getBoundingClientRect).toHaveBeenCalled()
    })

    it('只量播放器的矩形，不量選單自己的矩形（開啟動畫有 transform，量出來的值不準）', async () => {
      const measured: unknown[] = []
      const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        measured.push(this)
        return { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, toJSON: () => ({}) } as DOMRect
      })
      try {
        await setup()
        await openSettings()
        h.state.bottom = 320
        window.dispatchEvent(new Event('scroll'))
        await flushPromises()
        expect(maxHeight()).toBe('312px')
        const menu = menuContainer()!
        expect(measured.filter(el => el === menu || menu.contains(el as Node))).toEqual([])
      } finally {
        rectSpy.mockRestore()
      }
    })

    describe('底邊很小時為 80px', () => {
      it.each([
        [50],
        [0],
        [-300],
        [87.9],
        [88],
        [88.9],
      ])('播放器底邊 %f → 80px', async (bottom) => {
        h.state.bottom = bottom
        await setup()
        await openSettings()
        expect(maxHeight()).toBe('80px')
      })

      it('底邊 89（算得 81）不被拉回 80px', async () => {
        h.state.bottom = 89
        await setup()
        await openSettings()
        expect(maxHeight()).toBe('81px')
      })
    })

    describe('底邊不是有限數值：不限制（沒有行內 max-height）', () => {
      it.each([[NaN], [Infinity], [-Infinity]])('播放器底邊 %f', async (bottom) => {
        h.state.bottom = bottom
        await setup()
        await openSettings()
        expect(menuContainer()!.style.maxHeight).toBe('')
      })

      it('量不到時沒有上限，量得到之後設定，又量不到時再解除', async () => {
        h.state.bottom = NaN
        await setup()
        await openSettings()
        expect(maxHeight()).toBe('')

        h.state.bottom = 300
        window.dispatchEvent(new Event('scroll'))
        await flushPromises()
        expect(maxHeight()).toBe('292px')

        h.state.bottom = NaN
        window.dispatchEvent(new Event('scroll'))
        await flushPromises()
        expect(maxHeight()).toBe('')
      })
    })

    it('切換到子選單再返回：容器不變，上限不變', async () => {
      h.state.bottom = 265.4
      await setup()
      await openSettings()
      const container = menuContainer()
      expect(maxHeight()).toBe('257px')

      await clickItem('播放速度')
      expect(document.querySelector('.settings-header'), '應已進入子選單').not.toBeNull()
      expect(menuContainer()).toBe(container)
      expect(maxHeight()).toBe('257px')

      document.querySelector<HTMLElement>('.settings-header')!.click()
      await flushPromises()
      expect(menuContainer()).toBe(container)
      expect(maxHeight()).toBe('257px')
    })

    it('關閉再開啟會以新的底邊重新計算，不沿用上一次的值', async () => {
      h.state.bottom = 265.4
      await setup()
      await openSettings()
      expect(maxHeight()).toBe('257px')

      await toggleSettings()
      expect(menuContainer()).toBeNull()

      h.state.bottom = 400
      await openSettings()
      expect(maxHeight()).toBe('392px')
    })

    it('關閉時清空上限：再次開啟的第一次渲染沒有行內 max-height，更新後才以新的底邊設定', async () => {
      h.state.bottom = 265.4
      await setup()
      await openSettings()
      expect(maxHeight()).toBe('257px')
      await toggleSettings()
      expect(menuContainer()).toBeNull()

      h.state.bottom = 400
      settingsButton()!.click()
      // 測試比元件的 await nextTick() 先繼續執行：選單已渲染，但還沒重新計算上限
      await nextTick()
      expect(menuContainer(), '前提：選單已渲染').not.toBeNull()
      expect(maxHeight()).toBe('')

      await flushPromises()
      expect(maxHeight()).toBe('392px')
    })
  })

  describe('選單的 CSS bottom 要從底邊扣掉', () => {
    it.each([
      ['80px', 265.4, '177px'], // 390×844：播放器 y 64–265.4，手機版選單 bottom 80px
      ['80px', 248.5, '160px'], // 360×780
      ['50px', 295.8, '237px'],
      ['50px', 1000, '942px'],
      ['12.5px', 300, '279px'],
      ['80px', 100, '80px'], // 算得 12，取最小值
      ['80px', 88, '80px'], // 算得 0，取最小值
    ])('CSS bottom %s、播放器底邊 %f → %s', async (cssBottom, bottom, expected) => {
      stubMenuCssBottom(cssBottom)
      h.state.bottom = bottom
      await setup()
      await openSettings()
      expect(maxHeight()).toBe(expected)
    })

    it.each([
      ['auto'],
      [''],
      ['abc'],
    ])('CSS bottom 讀到「%s」（不是數值）時 offset 當作 0', async (cssBottom) => {
      stubMenuCssBottom(cssBottom)
      h.state.bottom = 265.4
      await setup()
      await openSettings()
      expect(maxHeight()).toBe('257px')
    })

    it('scroll 時也依 CSS bottom 重新計算', async () => {
      stubMenuCssBottom('80px')
      h.state.bottom = 265.4
      await setup()
      await openSettings()
      expect(maxHeight()).toBe('177px')

      h.state.bottom = 248.5
      window.dispatchEvent(new Event('scroll'))
      await flushPromises()
      expect(maxHeight()).toBe('160px')
    })
  })

  describe('開著時隨 window 的 scroll、resize 更新', () => {
    it('改變底邊後觸發 scroll：更新', async () => {
      h.state.bottom = 265.4
      await setup()
      await openSettings()
      expect(maxHeight()).toBe('257px')

      h.state.bottom = 300
      window.dispatchEvent(new Event('scroll'))
      await flushPromises()
      expect(maxHeight()).toBe('292px')
    })

    it('改變底邊後觸發 resize：更新', async () => {
      h.state.bottom = 265.4
      await setup()
      await openSettings()
      expect(maxHeight()).toBe('257px')

      h.state.bottom = 500
      window.dispatchEvent(new Event('resize'))
      await flushPromises()
      expect(maxHeight()).toBe('492px')
    })

    it('連續捲動：每次都以最新的底邊為準，捲到很上面時降到 80px，再捲回來又恢復', async () => {
      h.state.bottom = 265.4
      await setup()
      await openSettings()

      for (const [bottom, expected] of [[200, '192px'], [90, '82px'], [40, '80px'], [265.4, '257px']] as const) {
        h.state.bottom = bottom
        window.dispatchEvent(new Event('scroll'))
        await flushPromises()
        expect(maxHeight(), `底邊 ${bottom}`).toBe(expected)
      }
    })

    it('在子選單中觸發 scroll 也會更新', async () => {
      h.state.bottom = 265.4
      await setup()
      await openSettings()
      await clickItem('播放速度')

      h.state.bottom = 310
      window.dispatchEvent(new Event('scroll'))
      await flushPromises()
      expect(maxHeight()).toBe('302px')
    })

    it('尚未開啟前觸發 scroll、resize：不會出錯，開啟時仍以當時的底邊計算', async () => {
      h.state.bottom = 265.4
      await setup()
      h.state.bottom = 350
      window.dispatchEvent(new Event('scroll'))
      window.dispatchEvent(new Event('resize'))
      await flushPromises()
      expect(menuContainer()).toBeNull()

      await openSettings()
      expect(maxHeight()).toBe('342px')
    })
  })

  describe('window 的 scroll、resize 監聽', () => {
    it('尚未開啟時不加入 scroll、resize 監聽，也不建立新的 ResizeObserver', async () => {
      await setup()
      const observers = FakeResizeObserver.instances.length
      watchWindowListeners()
      await flushPromises()

      expect(addsOf('scroll')).toEqual([])
      expect(addsOf('resize')).toEqual([])
      expect(FakeResizeObserver.instances).toHaveLength(observers)
    })

    it('開啟時各加入一個 scroll（passive）與 resize 監聽，且都是函式', async () => {
      await setup()
      watchWindowListeners()
      await openSettings()

      const scrolls = addsOf('scroll')
      const resizes = addsOf('resize')
      expect(scrolls).toHaveLength(1)
      expect(resizes).toHaveLength(1)
      expect(typeof scrolls[0]!.fn).toBe('function')
      expect(typeof resizes[0]!.fn).toBe('function')
      expect(scrolls[0]!.options).toEqual(expect.objectContaining({ passive: true }))
    })

    it('關閉（再按設定按鈕）時，以同一個函式移除 scroll 與 resize 監聽', async () => {
      await setup()
      watchWindowListeners()
      await openSettings()
      const scrollFn = addsOf('scroll')[0]!.fn
      const resizeFn = addsOf('resize')[0]!.fn
      expect(liveListeners('scroll').map(l => l.fn)).toEqual([scrollFn])
      expect(liveListeners('resize').map(l => l.fn)).toEqual([resizeFn])

      await toggleSettings()
      expect(menuContainer()).toBeNull()
      expect(windowEvents('scroll').some(e => e.kind === 'remove' && e.fn === scrollFn)).toBe(true)
      expect(windowEvents('resize').some(e => e.kind === 'remove' && e.fn === resizeFn)).toBe(true)
      expectEveryAddedListenerRemoved('scroll', 1)
      expectEveryAddedListenerRemoved('resize', 1)
    })

    it('選了項目而關閉（播放速度 2x）時，同樣移除監聽', async () => {
      await setup()
      watchWindowListeners()
      await openSettings()
      expect(liveListeners('scroll')).toHaveLength(1)
      expect(liveListeners('resize')).toHaveLength(1)
      await clickItem('播放速度')
      await clickItem('2x')

      expect(menuContainer()).toBeNull()
      expectEveryAddedListenerRemoved('scroll', 1)
      expectEveryAddedListenerRemoved('resize', 1)
    })

    it('點選單外部而關閉時，同樣移除監聽', async () => {
      await setup()
      watchWindowListeners()
      await openSettings()
      expect(liveListeners('scroll')).toHaveLength(1)
      expect(liveListeners('resize')).toHaveLength(1)

      document.body.click()
      await flushPromises()

      expect(menuContainer()).toBeNull()
      expectEveryAddedListenerRemoved('scroll', 1)
      expectEveryAddedListenerRemoved('resize', 1)
    })

    it('在開啟狀態下卸載時，以同一個函式移除 scroll 與 resize 監聽', async () => {
      const { wrapper: w } = await setup()
      watchWindowListeners()
      await openSettings()
      const scrollFn = addsOf('scroll')[0]!.fn
      const resizeFn = addsOf('resize')[0]!.fn

      w.unmount()
      wrapper = null
      await flushPromises()

      expect(menuContainer()).toBeNull()
      expect(windowEvents('scroll').some(e => e.kind === 'remove' && e.fn === scrollFn)).toBe(true)
      expect(windowEvents('resize').some(e => e.kind === 'remove' && e.fn === resizeFn)).toBe(true)
      expectEveryAddedListenerRemoved('scroll', 1)
      expectEveryAddedListenerRemoved('resize', 1)
    })

    it('開關多次：每次開啟只加入一組監聽，關閉後都移除，不累積', async () => {
      await setup()
      watchWindowListeners()
      for (let i = 0; i < 3; i++) {
        await openSettings()
        expect(liveListeners('scroll'), `第 ${i + 1} 次開啟`).toHaveLength(1)
        expect(liveListeners('resize'), `第 ${i + 1} 次開啟`).toHaveLength(1)
        await toggleSettings()
        expect(liveListeners('scroll'), `第 ${i + 1} 次關閉`).toEqual([])
        expect(liveListeners('resize'), `第 ${i + 1} 次關閉`).toEqual([])
      }
      expect(addsOf('scroll')).toHaveLength(3)
      expect(addsOf('resize')).toHaveLength(3)
      expectEveryAddedListenerRemoved('scroll', 3)
      expectEveryAddedListenerRemoved('resize', 3)
    })
  })

  describe('ResizeObserver', () => {
    it('開啟時新建一個觀察者，觀察 .video-js', async () => {
      const { fake } = await setup()
      const before = FakeResizeObserver.instances.length
      await openSettings()

      const created = FakeResizeObserver.instances.slice(before)
      expect(created).toHaveLength(1)
      expect(created[0]!.observed).toHaveLength(1)
      expect(created[0]!.observed[0]).toBe(fake.rootEl)
      expect(created[0]!.disconnect).not.toHaveBeenCalled()
    })

    it('觀察者的回呼會更新行內 max-height', async () => {
      h.state.bottom = 265.4
      await setup()
      const before = FakeResizeObserver.instances.length
      await openSettings()
      expect(maxHeight()).toBe('257px')

      h.state.bottom = 320
      FakeResizeObserver.instances[before]!.fire()
      await flushPromises()
      expect(maxHeight()).toBe('312px')
    })

    it('關閉時 disconnect', async () => {
      await setup()
      const before = FakeResizeObserver.instances.length
      await openSettings()
      const observer = FakeResizeObserver.instances[before]!
      expect(observer.disconnect).not.toHaveBeenCalled()

      await toggleSettings()
      expect(observer.disconnect).toHaveBeenCalled()
    })

    it('在開啟狀態下卸載時 disconnect', async () => {
      const { wrapper: w } = await setup()
      const before = FakeResizeObserver.instances.length
      await openSettings()
      const observer = FakeResizeObserver.instances[before]!

      w.unmount()
      wrapper = null
      expect(observer.disconnect).toHaveBeenCalled()
    })

    it('再次開啟會建立新的觀察者，上一個已經 disconnect', async () => {
      const { fake } = await setup()
      const before = FakeResizeObserver.instances.length
      await openSettings()
      await toggleSettings()
      await openSettings()

      const created = FakeResizeObserver.instances.slice(before)
      expect(created).toHaveLength(2)
      expect(created[0]!.disconnect).toHaveBeenCalled()
      expect(created[1]!.disconnect).not.toHaveBeenCalled()
      expect(created[1]!.observed).toHaveLength(1)
      expect(created[1]!.observed[0]).toBe(fake.rootEl)
    })

    it('開關設定選單不影響字幕縮放用的觀察者', async () => {
      const { fake } = await setup()
      const subtitleObserver = FakeResizeObserver.instances[0]!
      expect(subtitleObserver.observed).toContain(fake.rootEl)

      await openSettings()
      await toggleSettings()
      expect(subtitleObserver.disconnect).not.toHaveBeenCalled()
    })

    it('ResizeObserver 未定義：開啟不拋錯，上限照常設定，scroll 與 resize 仍會更新', async () => {
      vi.stubGlobal('ResizeObserver', undefined)
      expect(typeof ResizeObserver).toBe('undefined')
      h.state.bottom = 265.4
      await setup()
      await openSettings()
      expect(maxHeight()).toBe('257px')

      h.state.bottom = 300
      window.dispatchEvent(new Event('scroll'))
      await flushPromises()
      expect(maxHeight()).toBe('292px')

      h.state.bottom = 500
      window.dispatchEvent(new Event('resize'))
      await flushPromises()
      expect(maxHeight()).toBe('492px')
    })
  })

  describe('開啟與關閉的競態（監聽器的 watch 在 await nextTick 之後才加入監聽）', () => {
    it('開啟後在同一個 tick 內卸載：不加入 scroll、resize 監聽，也不建立 ResizeObserver', async () => {
      const { wrapper: w } = await setup()
      watchWindowListeners()
      const observers = FakeResizeObserver.instances.length

      settingsButton()!.click()
      // 測試比元件的 await nextTick() 先註冊在同一個 flush 上，所以會先繼續執行：
      // 此時選單已渲染，但元件還沒走到加入監聽的那一行
      await nextTick()
      expect(menuContainer(), '前提：選單已渲染').not.toBeNull()
      w.unmount()
      wrapper = null
      await flushPromises()

      expect(addsOf('scroll')).toEqual([])
      expect(addsOf('resize')).toEqual([])
      expect(liveListeners('scroll')).toEqual([])
      expect(liveListeners('resize')).toEqual([])
      expect(FakeResizeObserver.instances).toHaveLength(observers)
    })

    it('開啟後在同一個 tick 內又關閉：不加入 scroll、resize 監聽，也不建立 ResizeObserver', async () => {
      await setup()
      watchWindowListeners()
      const observers = FakeResizeObserver.instances.length

      settingsButton()!.click()
      await nextTick()
      expect(menuContainer(), '前提：選單已渲染').not.toBeNull()
      settingsButton()!.click()
      await flushPromises()

      expect(menuContainer()).toBeNull()
      expect(addsOf('scroll')).toEqual([])
      expect(addsOf('resize')).toEqual([])
      expect(FakeResizeObserver.instances).toHaveLength(observers)
    })

    it('對照：不卸載也不關閉時，同樣的流程會加入監聽並建立 ResizeObserver', async () => {
      await setup()
      watchWindowListeners()
      const observers = FakeResizeObserver.instances.length

      settingsButton()!.click()
      await nextTick()
      await flushPromises()

      expect(addsOf('scroll')).toHaveLength(1)
      expect(addsOf('resize')).toHaveLength(1)
      expect(FakeResizeObserver.instances).toHaveLength(observers + 1)
    })

    it.each([0, 1, 2, 3, 4])('點擊後經過 %i 個 microtask 才卸載：沒有殘留的監聽，觀察者都已 disconnect', async (ticks) => {
      const { wrapper: w } = await setup()
      watchWindowListeners()
      const observers = FakeResizeObserver.instances.length

      settingsButton()!.click()
      for (let i = 0; i < ticks; i++) await Promise.resolve()
      w.unmount()
      wrapper = null
      await flushPromises()

      expect(liveListeners('scroll')).toEqual([])
      expect(liveListeners('resize')).toEqual([])
      expectEveryAddedListenerRemoved('scroll')
      expectEveryAddedListenerRemoved('resize')
      for (const observer of FakeResizeObserver.instances.slice(observers)) {
        expect(observer.disconnect).toHaveBeenCalled()
      }
    })

    it.each([0, 1, 2, 3, 4])('點擊後經過 %i 個 microtask 就關閉：沒有殘留的監聽，觀察者都已 disconnect', async (ticks) => {
      await setup()
      watchWindowListeners()
      const observers = FakeResizeObserver.instances.length

      settingsButton()!.click()
      for (let i = 0; i < ticks; i++) await Promise.resolve()
      settingsButton()!.click()
      await flushPromises()

      expect(menuContainer()).toBeNull()
      expect(liveListeners('scroll')).toEqual([])
      expect(liveListeners('resize')).toEqual([])
      expectEveryAddedListenerRemoved('scroll')
      expectEveryAddedListenerRemoved('resize')
      for (const observer of FakeResizeObserver.instances.slice(observers)) {
        expect(observer.disconnect).toHaveBeenCalled()
      }
    })
  })
})

/*
 * 樣式：元件測試不載入 SFC 的樣式，只能靜態檢查原始碼的 <style>（作法同 playerStacking.test.ts）。
 * 契約：
 * - .settings-menu-container：display: flex、flex-direction: column（保留 overflow: hidden）。
 *   高度上限由 script 以行內 max-height 設定，超出時在 .settings-menu 內捲動。
 * - .settings-menu：min-height: 0、overflow-y: auto、overscroll-behavior: contain。
 * - @media (max-width: 640px) 的 .settings-menu-container 不再設定 max-height（!important 會蓋過行內的
 *   高度上限）與 overflow-y，其餘的定位宣告維持不變。任何規則都不得為 .settings-menu-container 設定 max-height。
 */
const PLAYER_PATH = 'app/components/player/BaseVideoPlayer.vue'

interface Declaration {
  prop: string
  value: string
}

interface Rule {
  /** 外層的 at-rule（例如 @media (max-width: 640px)），由外到內 */
  atRules: string[]
  selectors: string[]
  declarations: Declaration[]
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim()

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, ' ')

/** 找出與 open 位置的 { 成對的 }；字串裡的大括號不算 */
function closingBrace(css: string, open: number): number {
  let depth = 0
  for (let i = open; i < css.length; i++) {
    const ch = css[i]!
    if (ch === '"' || ch === "'") {
      i++
      while (i < css.length && css[i] !== ch) i += css[i] === '\\' ? 2 : 1
    } else if (ch === '{') {
      depth++
    } else if (ch === '}' && --depth === 0) {
      return i
    }
  }
  throw new Error('樣式的大括號不成對')
}

/** 字串之外有沒有 {（有的話代表規則裡還有巢狀的區塊） */
function hasBlock(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (ch === '"' || ch === "'") {
      i++
      while (i < text.length && text[i] !== ch) i += text[i] === '\\' ? 2 : 1
    } else if (ch === '{') {
      return true
    }
  }
  return false
}

/** 以最外層（括號與字串之外）的 separator 切開 */
function splitTop(text: string, separator: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (ch === '"' || ch === "'") {
      let j = i + 1
      while (j < text.length && text[j] !== ch) j += text[j] === '\\' ? 2 : 1
      current += text.slice(i, j + 1)
      i = j
      continue
    }
    if (ch === '(' || ch === '[') depth++
    else if (ch === ')' || ch === ']') depth--
    if (ch === separator && depth === 0) {
      parts.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  parts.push(current)
  return parts
}

function parseDeclarations(body: string): Declaration[] {
  return splitTop(body, ';')
    .map(tidy)
    .filter(Boolean)
    .flatMap((text) => {
      const colon = text.indexOf(':')
      return colon > 0
        ? [{ prop: text.slice(0, colon).trim().toLowerCase(), value: tidy(text.slice(colon + 1)) }]
        : []
    })
}

/** 把 CSS 解析成規則清單；@media、@supports 只是容器，@keyframes、@font-face 與本檢查無關而略過 */
function parseCss(css: string, atRules: string[] = []): Rule[] {
  const src = atRules.length === 0 ? stripComments(css) : css
  const rules: Rule[] = []
  let pos = 0
  while (pos < src.length) {
    const open = src.indexOf('{', pos)
    const semicolon = src.indexOf(';', pos)
    if (open === -1 && semicolon === -1) break
    // 沒有區塊的 at-rule（@import 等）
    if (semicolon !== -1 && (open === -1 || semicolon < open)) {
      pos = semicolon + 1
      continue
    }
    const prelude = tidy(src.slice(pos, open))
    const close = closingBrace(src, open)
    const body = src.slice(open + 1, close)
    pos = close + 1
    if (prelude.startsWith('@')) {
      if (/^@(media|supports|layer|container)\b/i.test(prelude)) {
        rules.push(...parseCss(body, [...atRules, prelude]))
      }
    } else {
      if (hasBlock(body)) throw new Error(`不支援巢狀樣式：${prelude}`)
      rules.push({
        atRules,
        selectors: splitTop(prelude, ',').map(tidy).filter(Boolean),
        declarations: parseDeclarations(body)
      })
    }
  }
  return rules
}

/** 選擇器最後一段複合選擇器的類別；:deep(...)、:not(...) 等括號內與屬性選擇器內的不算 */
function lastCompoundClasses(selector: string): string[] {
  let depth = 0
  let current = ''
  let last = ''
  for (const ch of selector) {
    if (ch === '(' || ch === '[') {
      depth++
    } else if (ch === ')' || ch === ']') {
      depth--
    } else if (depth === 0) {
      if (/[\s>+~]/.test(ch)) {
        if (current) last = current
        current = ''
      } else {
        current += ch
      }
    }
  }
  const compound = current || last
  return [...compound.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map(m => m[1]!)
}

/** 某屬性最後生效的值：去掉 !important、轉小寫；沒有宣告時為 undefined */
function effectiveValue(rules: Rule[], prop: string): string | undefined {
  const values = rules
    .flatMap(rule => rule.declarations)
    .filter(declaration => declaration.prop === prop)
    .map(declaration => declaration.value.replace(/\s*!important\s*$/i, '').trim().toLowerCase())
  return values[values.length - 1]
}

const MOBILE_MEDIA = /^@media\s*\(\s*max-width\s*:\s*640px\s*\)$/i

/** 不在任何 at-rule 內、選擇器就是 selector 本身的規則 */
const baseRules = (css: string, selector: string) =>
  parseCss(css).filter(rule => rule.atRules.length === 0 && rule.selectors.includes(selector))

/** 逐項比對基本規則裡的宣告；回傳不符合的說明，空陣列表示全部符合 */
function declarationProblems(css: string, selector: string, expected: Array<[string, string[]]>): string[] {
  const rules = baseRules(css, selector)
  if (rules.length === 0) return [`找不到 ${selector} 的規則`]
  return expected.flatMap(([prop, accepted]) => {
    const actual = effectiveValue(rules, prop)
    return actual !== undefined && accepted.includes(actual)
      ? []
      : [`${selector} 的 ${prop} 應為 ${accepted.join(' 或 ')}，實際是 ${actual ?? '未宣告'}`]
  })
}

/** 容器：display: flex、flex-direction: column，保留 overflow: hidden */
const containerLayoutProblems = (css: string) =>
  declarationProblems(css, '.settings-menu-container', [
    ['display', ['flex']],
    ['flex-direction', ['column']]
  ])

const containerOverflowProblems = (css: string) =>
  declarationProblems(css, '.settings-menu-container', [['overflow', ['hidden']]])

/** .settings-menu：min-height: 0、overflow-y: auto */
const menuScrollProblems = (css: string) =>
  declarationProblems(css, '.settings-menu', [
    ['min-height', ['0', '0px']],
    ['overflow-y', ['auto']]
  ])

const menuOverscrollProblems = (css: string) =>
  declarationProblems(css, '.settings-menu', [['overscroll-behavior', ['contain']]])

/** ≤640px 的 .settings-menu-container 規則 */
const mobileContainerRules = (css: string) =>
  parseCss(css).filter(rule =>
    rule.atRules.some(atRule => MOBILE_MEDIA.test(atRule)) && rule.selectors.includes('.settings-menu-container'))

/** ≤640px 的 .settings-menu-container 不再設定 max-height，容器也不再自己捲動 */
function mobileContainerProblems(css: string): string[] {
  const rules = mobileContainerRules(css)
  if (rules.length === 0) return ['找不到 @media (max-width: 640px) 內的 .settings-menu-container 規則']
  const declared = rules.flatMap(rule => rule.declarations.map(d => d.prop))
  return ['max-height', 'overflow-y']
    .filter(prop => declared.includes(prop))
    .map(prop => `@media (max-width: 640px) 內的 .settings-menu-container 不應再設定 ${prop}`)
}

/** ≤640px 的定位宣告維持不變（不能連同整條規則一起刪掉） */
function mobilePositionProblems(css: string): string[] {
  const rules = mobileContainerRules(css)
  if (rules.length === 0) return ['找不到 @media (max-width: 640px) 內的 .settings-menu-container 規則']
  const declared = rules.flatMap(rule => rule.declarations.map(d => d.prop))
  return ['bottom', 'right', 'width']
    .filter(prop => !declared.includes(prop))
    .map(prop => `@media (max-width: 640px) 內的 .settings-menu-container 少了 ${prop}`)
}

/** 任何規則（不論在哪個 at-rule 內、選擇器多長）都不得為 .settings-menu-container 設定 max-height */
function anyContainerMaxHeightProblems(css: string): string[] {
  return parseCss(css)
    .filter(rule =>
      rule.selectors.some(selector => lastCompoundClasses(selector).includes('settings-menu-container'))
      && rule.declarations.some(declaration => declaration.prop === 'max-height'))
    .map(rule => `${[...rule.atRules, rule.selectors.join(', ')].join(' ')} 設定了 max-height`)
}

/** 取出所有 <style …> 與 </style> 之間的內容 */
function styleOf(path: string): string {
  const source = readFileSync(resolve(process.cwd(), path), 'utf-8')
  return [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]!).join('\n')
}

/** 符合契約的最小樣式：下面每個「抓得到」的樣本都只改壞其中一處 */
const GOOD_CSS = `
.settings-menu-container {
  position: absolute;
  bottom: 50px;
  /* 高度上限由 script 設定 */
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.settings-menu {
  display: flex;
  flex-direction: column;
  padding: 6px 0;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}
@media (max-width: 640px) {
  .settings-menu-container {
    bottom: 80px !important;
    right: 6px !important;
    width: 190px !important;
  }
  .custom-subtitle-overlay { bottom: 54px !important; }
}
@media (max-width: 640px) {
  .subtitle-report-modal { max-height: 85%; }
}
`

describe('BaseVideoPlayer - 設定選單的樣式（靜態檢查 <style> 原始碼）', () => {
  describe('檢查器本身（內嵌的 CSS）', () => {
    it('符合契約的樣式：所有檢查都沒有問題', () => {
      expect(containerLayoutProblems(GOOD_CSS)).toEqual([])
      expect(containerOverflowProblems(GOOD_CSS)).toEqual([])
      expect(menuScrollProblems(GOOD_CSS)).toEqual([])
      expect(menuOverscrollProblems(GOOD_CSS)).toEqual([])
      expect(mobileContainerProblems(GOOD_CSS)).toEqual([])
      expect(mobilePositionProblems(GOOD_CSS)).toEqual([])
      expect(anyContainerMaxHeightProblems(GOOD_CSS)).toEqual([])
    })

    it('抓得到：容器少了 display: flex 或 flex-direction: column', () => {
      const noDisplay = GOOD_CSS.replace('  display: flex;\n  flex-direction: column;\n  overflow: hidden;', '  flex-direction: column;\n  overflow: hidden;')
      const noDirection = GOOD_CSS.replace('  display: flex;\n  flex-direction: column;\n  overflow: hidden;', '  display: flex;\n  overflow: hidden;')
      const row = GOOD_CSS.replace('  display: flex;\n  flex-direction: column;\n  overflow: hidden;', '  display: flex;\n  flex-direction: row;\n  overflow: hidden;')
      expect(containerLayoutProblems(noDisplay)).toHaveLength(1)
      expect(containerLayoutProblems(noDirection)).toHaveLength(1)
      expect(containerLayoutProblems(row)).toHaveLength(1)
    })

    it('抓得到：容器的 overflow: hidden 被拿掉', () => {
      const css = GOOD_CSS.replace('  overflow: hidden;\n}', '}')
      expect(containerOverflowProblems(css)).toHaveLength(1)
    })

    it('抓得到：.settings-menu 少了 min-height: 0 或 overflow-y: auto', () => {
      expect(menuScrollProblems(GOOD_CSS.replace('  min-height: 0;\n', ''))).toHaveLength(1)
      expect(menuScrollProblems(GOOD_CSS.replace('  overflow-y: auto;\n', ''))).toHaveLength(1)
      expect(menuScrollProblems(GOOD_CSS.replace('overflow-y: auto;', 'overflow-y: visible;'))).toHaveLength(1)
      expect(menuScrollProblems(GOOD_CSS.replace('min-height: 0;', 'min-height: 20px;'))).toHaveLength(1)
    })

    it('min-height 寫成 0px 也算 0', () => {
      expect(menuScrollProblems(GOOD_CSS.replace('min-height: 0;', 'min-height: 0px;'))).toEqual([])
    })

    it('抓得到：.settings-menu 少了 overscroll-behavior: contain', () => {
      expect(menuOverscrollProblems(GOOD_CSS.replace('  overscroll-behavior: contain;\n', ''))).toHaveLength(1)
    })

    it('抓得到：找不到 .settings-menu-container 或 .settings-menu 的規則時，回報而不是通過', () => {
      expect(containerLayoutProblems('.other { display: flex; flex-direction: column; }')).toEqual([
        '找不到 .settings-menu-container 的規則'
      ])
      expect(menuScrollProblems('')).toEqual(['找不到 .settings-menu 的規則'])
    })

    it('以最後生效的宣告為準', () => {
      const overridden = `${GOOD_CSS}\n.settings-menu-container { display: block; }`
      expect(containerLayoutProblems(overridden)).toHaveLength(1)
      const restored = `.settings-menu-container { display: block; }\n${GOOD_CSS}`
      expect(containerLayoutProblems(restored)).toEqual([])
    })

    it('抓得到：≤640px 的 .settings-menu-container 仍設定 max-height（含 !important）', () => {
      const css = GOOD_CSS.replace('width: 190px !important;', 'width: 190px !important;\n    max-height: 50vh !important;')
      expect(mobileContainerProblems(css)).toHaveLength(1)
      expect(anyContainerMaxHeightProblems(css)).toHaveLength(1)
    })

    it('抓得到：≤640px 的 .settings-menu-container 仍設定 overflow-y', () => {
      const css = GOOD_CSS.replace('width: 190px !important;', 'width: 190px !important;\n    overflow-y: auto !important;')
      expect(mobileContainerProblems(css)).toHaveLength(1)
    })

    it('抓得到：整條 ≤640px 的規則被刪掉，或定位宣告少了', () => {
      const noRule = GOOD_CSS.replace(/ {2}\.settings-menu-container \{\s*bottom: 80px !important;[\s\S]*?\}\n/, '')
      expect(mobileContainerProblems(noRule)).toHaveLength(1)
      expect(mobilePositionProblems(noRule)).toHaveLength(1)
      expect(mobilePositionProblems(GOOD_CSS.replace('right: 6px !important;', ''))).toEqual([
        '@media (max-width: 640px) 內的 .settings-menu-container 少了 right'
      ])
    })

    it('抓得到：任何 at-rule 內、任何選擇器長度的 .settings-menu-container 設定 max-height', () => {
      const samples = [
        '.settings-menu-container { max-height: 200px; }',
        '@media (min-width: 1024px) { .settings-menu-container { max-height: 200px; } }',
        '.video-js .settings-menu-container { max-height: 200px; }',
        '.video-js > .settings-menu-container.open { max-height: 200px; }',
        '.a, .settings-menu-container { max-height: 200px; }',
        '.settings-menu-container { MAX-HEIGHT: 50vh !important; }'
      ]
      for (const css of samples) {
        expect(anyContainerMaxHeightProblems(css), css).toHaveLength(1)
      }
    })

    it('不誤報：其他選擇器的 max-height、名稱相近的類別、子孫、註解', () => {
      const samples = [
        '.subtitle-report-modal { max-height: 90%; }',
        '@media (max-width: 640px) { .subtitle-report-modal { max-height: 85%; } }',
        '.settings-menu-container-wide { max-height: 200px; }',
        '.settings-menu-container .settings-menu { max-height: 200px; }',
        '.my-settings-menu-container { max-height: 200px; }',
        '.a :deep(.settings-menu-container) { max-height: 200px; }',
        '/* .settings-menu-container { max-height: 200px; } */ .settings-menu-container { color: red; }',
        '@keyframes grow { to { max-height: 200px; } }'
      ]
      for (const css of samples) {
        expect(anyContainerMaxHeightProblems(css), css).toEqual([])
      }
    })

    it('大括號不成對時丟出錯誤，不默默通過', () => {
      expect(() => parseCss('.a { color: red;')).toThrow()
      expect(() => parseCss('@media (max-width: 640px) { .a { color: red; }')).toThrow()
    })

    it('url(...) 與字串裡的分號、大括號不會切壞宣告', () => {
      const css = '.settings-menu-container { background: url("data:image/svg+xml;utf8,<svg>{}</svg>"); max-height: 1px; }'
      expect(anyContainerMaxHeightProblems(css)).toHaveLength(1)
    })
  })

  describe(PLAYER_PATH, () => {
    const css = styleOf(PLAYER_PATH)

    it('.settings-menu-container 有 display: flex 與 flex-direction: column', () => {
      expect(containerLayoutProblems(css)).toEqual([])
    })

    it('.settings-menu-container 保留 overflow: hidden', () => {
      expect(containerOverflowProblems(css)).toEqual([])
    })

    it('.settings-menu 有 min-height: 0 與 overflow-y: auto', () => {
      expect(menuScrollProblems(css)).toEqual([])
    })

    it('.settings-menu 有 overscroll-behavior: contain（捲到底時頁面不跟著捲）', () => {
      expect(menuOverscrollProblems(css)).toEqual([])
    })

    it('@media (max-width: 640px) 內的 .settings-menu-container 不再設定 max-height（也不再自己捲動）', () => {
      expect(mobileContainerProblems(css)).toEqual([])
    })

    it('@media (max-width: 640px) 內的 .settings-menu-container 仍保留 bottom、right、width', () => {
      expect(mobilePositionProblems(css)).toEqual([])
    })

    it('任何規則都不為 .settings-menu-container 設定 max-height（高度上限只來自行內樣式）', () => {
      expect(anyContainerMaxHeightProblems(css)).toEqual([])
    })
  })
})
