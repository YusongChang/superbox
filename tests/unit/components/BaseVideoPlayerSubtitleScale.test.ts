import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import BaseVideoPlayer from '~/components/player/BaseVideoPlayer.vue'

// 可控的假 Video.js player：on/one/off/trigger 會真的儲存並觸發 handler，
// el() 回傳掛在 document.body 的真實 DOM（class=video-js，供 Teleport 使用），clientHeight 可控
const h = vi.hoisted(() => {
  // width 為 null 時，clientWidth 依 height 推算為 16:9 的寬度
  const state: { fakes: any[], height: number, width: number | null, els: HTMLElement[] } = { fakes: [], height: 0, width: null, els: [] }

  const createFake = () => {
    const handlers: Record<string, Array<{ fn: (...a: any[]) => void, once: boolean }>> = {}
    const names = (e: string | string[]) => (Array.isArray(e) ? e : [e])

    const rootEl = document.createElement('div')
    rootEl.className = 'video-js'
    Object.defineProperty(rootEl, 'clientHeight', { configurable: true, get: () => state.height })
    Object.defineProperty(rootEl, 'clientWidth', { configurable: true, get: () => state.width ?? (state.height * 16) / 9 })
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
  observeOptions: any[] = []
  disconnect = vi.fn()
  unobserve = vi.fn()
  constructor(public callback: (entries: any[], observer: any) => void) {
    FakeResizeObserver.instances.push(this)
  }

  observe(el: Element, options?: any) {
    this.observed.push(el)
    this.observeOptions.push(options)
  }

  fire(entries: any[] = [{ contentRect: { height: 0 } }]) {
    this.callback(entries, this)
  }
}

const lastFake = () => h.state.fakes[h.state.fakes.length - 1]
const overlay = () => document.querySelector('.custom-subtitle-overlay') as HTMLElement | null
const overlaySize = () => overlay()?.style.fontSize
const lastObserver = () => FakeResizeObserver.instances[FakeResizeObserver.instances.length - 1]!

describe('BaseVideoPlayer - 字幕字體隨播放器高度縮放', () => {
  let logSpy: ReturnType<typeof vi.spyOn>
  let wrapper: VueWrapper<any> | null = null
  const unhandled: unknown[] = []
  const onUnhandled = (reason: unknown) => { unhandled.push(reason) }

  beforeEach(() => {
    setActivePinia(createPinia())
    h.state.fakes.length = 0
    h.state.height = 450
    h.state.width = null
    FakeResizeObserver.instances.length = 0
    unhandled.length = 0
    process.on('unhandledRejection', onUnhandled)
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    h.state.els.forEach(el => el.remove())
    h.state.els.length = 0
    document.querySelectorAll('.video-js').forEach(el => el.remove())
    process.off('unhandledRejection', onUnhandled)
    vi.unstubAllGlobals()
    logSpy.mockRestore()
    vi.useRealTimers()
    expect(unhandled).toEqual([])
  })

  const setup = async (extraProps: Record<string, any> = {}) => {
    const props: Record<string, any> = {
      src: 'https://example.com/hd.mp4',
      videoCode: 'VID1',
      courseName: '課程',
      courseSeq: 1,
      activeSubtitle: '測試字幕',
      ...extraProps
    }
    wrapper = mount(BaseVideoPlayer, { props, global: { stubs: { Transition: false } } })
    await flushPromises()
    expect(overlay()).not.toBeNull()
    return { wrapper, fake: lastFake() }
  }

  // 以新高度觸發 fullscreenchange 並等待更新
  const resizeViaFullscreenChange = async (height: number) => {
    h.state.height = height
    lastFake().trigger('fullscreenchange')
    await flushPromises()
  }

  // 以寬 × 高觸發 fullscreenchange 並等待更新
  const resizeToSize = async (width: number, height: number) => {
    h.state.width = width
    h.state.height = height
    lastFake().trigger('fullscreenchange')
    await flushPromises()
  }

  const clickItem = async (text: string) => {
    const item = Array.from(document.querySelectorAll<HTMLElement>('.settings-item'))
      .find(el => el.textContent?.includes(text))
    expect(item, `找不到選單項目：${text}`).toBeTruthy()
    item!.click()
    await flushPromises()
  }

  const openFontSizeMenu = async () => {
    const btn = document.querySelector<HTMLElement>('.vjs-settings-button')
    expect(btn).toBeTruthy()
    btn!.click()
    await flushPromises()
    await clickItem('字體設定')
    await clickItem('字體大小')
  }

  const slider = () => document.querySelector<HTMLInputElement>('input[type="range"][aria-label="字幕字體大小"]')

  // 以覆寫 value getter 的方式送出 input 事件（避免 range 的原生值淨化影響測試意圖）
  const fireSliderInput = async (value: string) => {
    const input = slider()!
    expect(input).toBeTruthy()
    Object.defineProperty(input, 'value', { configurable: true, get: () => value, set: () => {} })
    input.dispatchEvent(new Event('input', { bubbles: true }))
    delete (input as any).value
    await flushPromises()
  }

  const sliderBadge = () => document.querySelector('.settings-slider-row .settings-value-badge')?.textContent?.trim()

  // 返回上一層讀取「字體大小」列的標籤，再進入字體大小子選單
  const readParentLabel = async () => {
    const header = document.querySelector<HTMLElement>('.settings-header')
    header!.click()
    await flushPromises()
    const row = Array.from(document.querySelectorAll<HTMLElement>('.settings-item'))
      .find(el => el.textContent?.includes('字體大小'))
    const label = row?.querySelector('.settings-value-badge')?.textContent?.trim()
    await clickItem('字體大小')
    return label
  }

  describe('縮放規則', () => {
    it('高度 450 與 500（基準高度）：維持 22px', async () => {
      await setup()
      expect(overlaySize()).toBe('22px')

      await resizeViaFullscreenChange(500)
      expect(overlaySize()).toBe('22px')
    })

    it('高度 1080 → 47.5px；高度 712 → 31.3px', async () => {
      h.state.height = 1080
      await setup()
      expect(overlaySize()).toBe('47.5px')

      await resizeViaFullscreenChange(712)
      expect(overlaySize()).toBe('31.3px')
    })

    it('小型播放器（高度 219）：不會小於所選大小 22px', async () => {
      h.state.height = 219
      await setup()
      expect(overlaySize()).toBe('22px')
    })

    it('尚未量到正高度（0）時 scale 為 1', async () => {
      h.state.height = 0
      await setup()
      expect(overlaySize()).toBe('22px')
    })

    it('ResizeObserver 觀察的是 player.el()', async () => {
      const { fake } = await setup()
      expect(FakeResizeObserver.instances.length).toBeGreaterThan(0)
      expect(lastObserver().observed).toContain(fake.rootEl)
    })

    it('ResizeObserver 以 player.el() 與 { box: "border-box" } 註冊', async () => {
      const { fake } = await setup()
      const ro = lastObserver()
      const idx = ro.observed.indexOf(fake.rootEl)
      expect(idx).toBeGreaterThanOrEqual(0)
      expect(ro.observeOptions[idx]).toEqual(expect.objectContaining({ box: 'border-box' }))
    })

    it('ResizeObserver callback 讀 clientHeight，不用 entry.contentRect.height（為 0 時仍得 31.7px）', async () => {
      await setup()
      h.state.height = 720
      lastObserver().fire([{ contentRect: { height: 0 } }])
      await flushPromises()
      expect(overlaySize()).toBe('31.7px')
    })

    it('高度改為 1080 後觸發 fullscreenchange → 47.5px；回到 450 → 22px', async () => {
      await setup()
      expect(overlaySize()).toBe('22px')

      await resizeViaFullscreenChange(1080)
      expect(overlaySize()).toBe('47.5px')

      await resizeViaFullscreenChange(450)
      expect(overlaySize()).toBe('22px')
    })

    it('量到的高度 0 會被忽略，保留先前的值', async () => {
      h.state.height = 1080
      await setup()
      expect(overlaySize()).toBe('47.5px')

      h.state.height = 0
      lastObserver().fire()
      await flushPromises()
      expect(overlaySize()).toBe('47.5px')
    })

    it('高度 1000 且選擇特大（38.5）→ 77px', async () => {
      h.state.height = 1000
      await setup()
      await openFontSizeMenu()
      await clickItem('特大')
      expect(overlaySize()).toBe('77px')
    })
  })

  describe('以 16:9 畫面高度計算（取 min(高, 寬 × 9 / 16)）', () => {
    it('手機直向原生全螢幕 390×844：畫面高約 219 → 22px', async () => {
      h.state.width = 390
      h.state.height = 844
      await setup()
      expect(overlaySize()).toBe('22px')
    })

    it('手機橫向全螢幕 844×390 → 22px', async () => {
      h.state.width = 844
      h.state.height = 390
      await setup()
      expect(overlaySize()).toBe('22px')
    })

    it('4:3 影片於一般模式 851×638：16:9 高 478.7 < 500 → 22px', async () => {
      h.state.width = 851
      h.state.height = 638
      await setup()
      expect(overlaySize()).toBe('22px')
    })

    it('桌面全螢幕 1920×1080 → 47.5px', async () => {
      h.state.width = 1920
      h.state.height = 1080
      await setup()
      expect(overlaySize()).toBe('47.5px')
    })

    it('16:10 螢幕 1920×1200：以寬度推得 1080 → 47.5px', async () => {
      h.state.width = 1920
      h.state.height = 1200
      await setup()
      expect(overlaySize()).toBe('47.5px')
    })

    it('超寬螢幕 2560×1080：以高度 1080 為準 → 47.5px', async () => {
      h.state.width = 2560
      h.state.height = 1080
      await setup()
      expect(overlaySize()).toBe('47.5px')
    })

    it('尺寸變動後重新量測：1920×1080 → 390×844 → 22px', async () => {
      h.state.width = 1920
      h.state.height = 1080
      await setup()
      expect(overlaySize()).toBe('47.5px')

      await resizeToSize(390, 844)
      expect(overlaySize()).toBe('22px')
    })

    it('寬度 0 的量測會被忽略，保留先前的值（1920×1080 → 寬 0 仍為 47.5px）', async () => {
      h.state.width = 1920
      h.state.height = 1080
      await setup()
      expect(overlaySize()).toBe('47.5px')

      h.state.width = 0
      lastObserver().fire()
      await flushPromises()
      expect(overlaySize()).toBe('47.5px')
    })

    it('掛載時寬度為 0（高度 1080）：視為尚未量到 → 22px', async () => {
      h.state.width = 0
      h.state.height = 1080
      await setup()
      expect(overlaySize()).toBe('22px')
    })
  })

  describe('模擬全螢幕與劇院模式（props 變更後於 nextTick 量測）', () => {
    it('isFakeFullscreen 切換：true(768) → 33.8px；false(450) → 22px；再 true(768) → 33.8px', async () => {
      const { wrapper } = await setup()
      expect(overlaySize()).toBe('22px')

      h.state.height = 768
      await wrapper.setProps({ isFakeFullscreen: true })
      await flushPromises()
      expect(overlaySize()).toBe('33.8px')

      h.state.height = 450
      await wrapper.setProps({ isFakeFullscreen: false })
      await flushPromises()
      expect(overlaySize()).toBe('22px')

      h.state.height = 768
      await wrapper.setProps({ isFakeFullscreen: true })
      await flushPromises()
      expect(overlaySize()).toBe('33.8px')
    })

    it('掛載時即為 isFakeFullscreen 且高度 768 → 33.8px', async () => {
      h.state.height = 768
      await setup({ isFakeFullscreen: true })
      expect(overlaySize()).toBe('33.8px')
    })

    it('isTheaterMode 切換：true(712) → 31.3px；false(450) → 22px', async () => {
      const { wrapper } = await setup()

      h.state.height = 712
      await wrapper.setProps({ isTheaterMode: true })
      await flushPromises()
      expect(overlaySize()).toBe('31.3px')

      h.state.height = 450
      await wrapper.setProps({ isTheaterMode: false })
      await flushPromises()
      expect(overlaySize()).toBe('22px')
    })
  })

  describe('ResizeObserver 生命週期', () => {
    it('ResizeObserver 未定義：掛載不拋錯，fullscreenchange 仍會更新大小', async () => {
      vi.stubGlobal('ResizeObserver', undefined)
      expect(typeof ResizeObserver).toBe('undefined')

      await expect(setup()).resolves.toBeTruthy()
      expect(overlaySize()).toBe('22px')

      await resizeViaFullscreenChange(1080)
      expect(overlaySize()).toBe('47.5px')
    })

    it('卸載時呼叫 observer.disconnect()', async () => {
      const { wrapper } = await setup()
      const ro = lastObserver()
      expect(ro.disconnect).not.toHaveBeenCalled()

      wrapper.unmount()
      expect(ro.disconnect).toHaveBeenCalled()
    })
  })

  describe('字體大小子選單的自訂滑桿', () => {
    it('滑桿存在且具有 min/max/step/aria-label，列內有「自訂」與目前大小徽章', async () => {
      await setup()
      await openFontSizeMenu()

      const row = document.querySelector('.settings-slider-row')
      expect(row).toBeTruthy()
      expect(row!.textContent).toContain('自訂')
      expect(sliderBadge()).toBe('22px')

      const input = slider()
      expect(input).toBeTruthy()
      expect(input!.getAttribute('min')).toBe('8')
      expect(input!.getAttribute('max')).toBe('40')
      expect(input!.getAttribute('step')).toBe('0.5')
      expect(input!.getAttribute('aria-label')).toBe('字幕字體大小')
      expect(Number(input!.value)).toBe(22)
    })

    it('input 30：高度 450 時字幕 30px、徽章 30px、上層選單標籤 30px', async () => {
      await setup()
      await openFontSizeMenu()

      await fireSliderInput('30')
      expect(overlaySize()).toBe('30px')
      expect(sliderBadge()).toBe('30px')
      expect(await readParentLabel()).toBe('30px')
    })

    it('超出範圍夾限：100 → 40px；1 → 8px', async () => {
      await setup()
      await openFontSizeMenu()

      await fireSliderInput('100')
      expect(overlaySize()).toBe('40px')
      expect(sliderBadge()).toBe('40px')

      await fireSliderInput('1')
      expect(overlaySize()).toBe('8px')
      expect(sliderBadge()).toBe('8px')
    })

    it('非數字的值會被忽略，大小不變', async () => {
      await setup()
      await openFontSizeMenu()

      await fireSliderInput('30')
      expect(overlaySize()).toBe('30px')

      await fireSliderInput('abc')
      expect(overlaySize()).toBe('30px')
      expect(sliderBadge()).toBe('30px')
    })

    it('自訂大小同樣乘上縮放比例（30px × 高度 1000 → 60px）', async () => {
      h.state.height = 1000
      await setup()
      await openFontSizeMenu()

      await fireSliderInput('30')
      expect(overlaySize()).toBe('60px')
    })

    it('選擇中預設：徽章 27.5px、滑桿值 27.5、上層標籤為「中」', async () => {
      await setup()
      await openFontSizeMenu()

      await clickItem('中')
      expect(sliderBadge()).toBe('27.5px')
      expect(Number(slider()!.value)).toBe(27.5)
      expect(overlaySize()).toBe('27.5px')
      expect(await readParentLabel()).toBe('中')
    })

    it('預設標籤：22 → 小、38.5 → 特大；非預設值顯示 px', async () => {
      await setup()
      await openFontSizeMenu()
      expect(await readParentLabel()).toBe('小')

      await clickItem('特大')
      expect(await readParentLabel()).toBe('特大')

      await fireSliderInput('30')
      expect(await readParentLabel()).toBe('30px')

      // 滑桿拖回與預設相同的值時，標籤回到預設名稱
      await fireSliderInput('27.5')
      expect(await readParentLabel()).toBe('中')
    })

    it('input 事件後設定選單仍保持開啟', async () => {
      await setup()
      await openFontSizeMenu()

      await fireSliderInput('30')
      expect(document.querySelector('.settings-menu-container')).toBeTruthy()
      expect(slider()).toBeTruthy()
    })
  })
})
