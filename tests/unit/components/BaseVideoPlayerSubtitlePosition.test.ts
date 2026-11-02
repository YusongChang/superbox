import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import BaseVideoPlayer from '~/components/player/BaseVideoPlayer.vue'

// 可控的假 Video.js player（作法同 BaseVideoPlayerSubtitleScale.test.ts）：
// el() 回傳掛在 document.body 的真實 DOM，clientWidth／clientHeight 可控，
// 根元素內放一個 <video>，其 videoWidth／videoHeight 可控
const h = vi.hoisted(() => {
  const state: {
    fakes: any[]
    height: number
    width: number
    videoWidth: number
    videoHeight: number
    els: HTMLElement[]
  } = { fakes: [], height: 0, width: 0, videoWidth: 0, videoHeight: 0, els: [] }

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
const overlay = () => document.querySelector('.custom-subtitle-overlay') as HTMLElement | null
const pictureBottom = () => overlay()?.style.getPropertyValue('--subtitle-picture-bottom')
const fontSize = () => overlay()?.style.fontSize
const lastObserver = () => FakeResizeObserver.instances[FakeResizeObserver.instances.length - 1]!

describe('BaseVideoPlayer - 字幕依影片畫面底邊定位（--subtitle-picture-bottom）', () => {
  let logSpy: ReturnType<typeof vi.spyOn>
  let wrapper: VueWrapper<any> | null = null
  const unhandled: unknown[] = []
  const onUnhandled = (reason: unknown) => { unhandled.push(reason) }

  beforeEach(() => {
    setActivePinia(createPinia())
    h.state.fakes.length = 0
    h.state.width = 1308
    h.state.height = 936
    h.state.videoWidth = 1920
    h.state.videoHeight = 1080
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

  // 改變播放器尺寸後由 ResizeObserver 回呼觸發量測
  const resizeViaObserver = async (width: number, height: number) => {
    h.state.width = width
    h.state.height = height
    lastObserver().fire()
    await flushPromises()
  }

  describe('行內 style', () => {
    it('1308×936 播放器、1920×1080 影片：--subtitle-picture-bottom 為 100.1px', async () => {
      await setup()
      expect(pictureBottom()).toBe('100.1px')
    })

    it('變數寫在字幕疊層的行內 style 屬性中', async () => {
      await setup()
      expect(overlay()!.getAttribute('style')).toContain('--subtitle-picture-bottom: 100.1px')
    })

    it('沒有黑邊（1280×720、16:9 影片）：0px', async () => {
      h.state.width = 1280
      h.state.height = 720
      await setup()
      expect(pictureBottom()).toBe('0px')
    })

    it('4:3 影片 640×480 在 1308×936：0px（只有左右黑邊）', async () => {
      h.state.videoWidth = 640
      h.state.videoHeight = 480
      await setup()
      expect(pictureBottom()).toBe('0px')
    })

    it('掛載時影片尺寸尚不可用（0×0）：以 16:9 計算為 100.1px', async () => {
      h.state.videoWidth = 0
      h.state.videoHeight = 0
      await setup()
      expect(pictureBottom()).toBe('100.1px')
    })

    it('掛載時播放器尺寸尚未量到（0×0）：維持 0px', async () => {
      h.state.width = 0
      h.state.height = 0
      await setup()
      expect(pictureBottom()).toBe('0px')
    })
  })

  describe('ResizeObserver 回呼', () => {
    it('改為 754×624 後更新為 99.9px', async () => {
      await setup()
      expect(pictureBottom()).toBe('100.1px')

      await resizeViaObserver(754, 624)
      expect(pictureBottom()).toBe('99.9px')
    })

    it('改為 16:9 播放器 1280×720 後更新為 0px，再回到 1308×936 又是 100.1px', async () => {
      await setup()

      await resizeViaObserver(1280, 720)
      expect(pictureBottom()).toBe('0px')

      await resizeViaObserver(1308, 936)
      expect(pictureBottom()).toBe('100.1px')
    })

    it('量到寬或高為 0 時忽略，保留先前的值', async () => {
      await setup()

      await resizeViaObserver(0, 936)
      expect(pictureBottom()).toBe('100.1px')

      await resizeViaObserver(1308, 0)
      expect(pictureBottom()).toBe('100.1px')
    })
  })

  describe('loadedmetadata', () => {
    it('觸發後依新的影片尺寸更新：16:9 → 4:3 變為 0px', async () => {
      await setup()
      expect(pictureBottom()).toBe('100.1px')

      h.state.videoWidth = 640
      h.state.videoHeight = 480
      lastFake().trigger('loadedmetadata')
      await flushPromises()
      expect(pictureBottom()).toBe('0px')
    })

    it('一開始 0×0（以 16:9 計算），載入中繼資料後改為 4:3 影片 → 0px', async () => {
      h.state.videoWidth = 0
      h.state.videoHeight = 0
      await setup()
      expect(pictureBottom()).toBe('100.1px')

      h.state.videoWidth = 640
      h.state.videoHeight = 480
      lastFake().trigger('loadedmetadata')
      await flushPromises()
      expect(pictureBottom()).toBe('0px')
    })

    it('切換畫質再次觸發：4:3 換回 16:9 影片後回到 100.1px', async () => {
      h.state.videoWidth = 640
      h.state.videoHeight = 480
      await setup()
      expect(pictureBottom()).toBe('0px')

      h.state.videoWidth = 1920
      h.state.videoHeight = 1080
      lastFake().trigger('loadedmetadata')
      await flushPromises()
      expect(pictureBottom()).toBe('100.1px')
    })
  })

  describe('字幕縮放（font-size）不受影響', () => {
    it('1920×1080：字體 47.5px、黑邊 0px', async () => {
      h.state.width = 1920
      h.state.height = 1080
      await setup()
      expect(fontSize()).toBe('47.5px')
      expect(pictureBottom()).toBe('0px')
    })

    it('1920×1200：字體仍是 47.5px（以 16:9 畫面高 1080 計算），黑邊 60px', async () => {
      h.state.width = 1920
      h.state.height = 1200
      await setup()
      expect(fontSize()).toBe('47.5px')
      expect(pictureBottom()).toBe('60px')
    })

    it('390×844：字體 22px、黑邊 312.3px', async () => {
      h.state.width = 390
      h.state.height = 844
      await setup()
      expect(fontSize()).toBe('22px')
      expect(pictureBottom()).toBe('312.3px')
    })

    it('尺寸變動後兩者同步更新', async () => {
      h.state.width = 1920
      h.state.height = 1080
      await setup()

      await resizeViaObserver(1920, 1200)
      expect(fontSize()).toBe('47.5px')
      expect(pictureBottom()).toBe('60px')
    })
  })
})

/*
 * 樣式：元件測試不載入 SFC 的樣式，只能靜態檢查原始碼的 <style>（作法同 BaseVideoPlayerSettingsMenu.test.ts）。
 * 檢查器本身以內嵌 CSS 驗證，每個檢查都附反例（對字串做最小修改後檢查器必須失敗）。
 */
interface CssRule {
  atRules: string[]
  selector: string
  declarations: Array<{ prop: string, value: string }>
}

/** 極簡 CSS 解析：去註解，追蹤 @media 巢狀，宣告值的空白壓成單一空格 */
function parseCss(css: string): CssRule[] {
  const source = css.replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '')
  const rules: CssRule[] = []
  const stack: Array<{ kind: 'at' | 'rule', header: string }> = []
  let buf = ''
  for (const ch of source) {
    if (ch === '{') {
      const header = buf.trim().replace(/\s+/g, ' ')
      stack.push({ kind: header.startsWith('@') ? 'at' : 'rule', header })
      buf = ''
    } else if (ch === '}') {
      const top = stack.pop()
      if (top?.kind === 'rule') {
        const declarations = buf.split(';')
          .map(part => part.trim())
          .filter(part => part.includes(':'))
          .map((part) => {
            const index = part.indexOf(':')
            return {
              prop: part.slice(0, index).trim(),
              value: part.slice(index + 1).trim().replace(/\s+/g, ' ')
            }
          })
        rules.push({
          atRules: stack.filter(item => item.kind === 'at').map(item => item.header),
          selector: top.header,
          declarations
        })
      }
      buf = ''
    } else {
      buf += ch
    }
  }
  return rules
}

/** 取出所有 <style …> 與 </style> 之間的內容 */
function styleOf(path: string): string {
  const source = readFileSync(resolve(process.cwd(), path), 'utf-8')
  return [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]!).join('\n')
}

const OVERLAY = '.custom-subtitle-overlay'
const INACTIVE = '.video-js.vjs-has-started.vjs-user-inactive.vjs-playing .custom-subtitle-overlay'
const MOBILE = '@media (max-width: 640px)'

/** 契約要求的三條字幕 bottom 規則（key 為「at 規則 | 選擇器」） */
const EXPECTED_BOTTOMS: Record<string, string> = {
  [` | ${OVERLAY}`]: 'max(10%, calc(var(--subtitle-picture-bottom, 0px) + 12px))',
  [`${MOBILE} | ${OVERLAY}`]: 'max(76px, calc(var(--subtitle-picture-bottom, 0px) + 12px)) !important',
  [` | ${INACTIVE}`]: 'calc(var(--subtitle-picture-bottom, 0px) + 12px) !important'
}

/** 回傳字幕疊層 bottom 規則與契約的差異；空陣列代表符合 */
function subtitleBottomProblems(css: string): string[] {
  const problems: string[] = []
  const found = new Map<string, string[]>()
  for (const rule of parseCss(css)) {
    if (!rule.selector.split(',').some(sel => sel.includes(OVERLAY))) continue
    for (const declaration of rule.declarations) {
      if (declaration.prop !== 'bottom' && declaration.prop !== 'inset') continue
      const key = `${rule.atRules.join(' ')} | ${rule.selector}`
      found.set(key, [...(found.get(key) ?? []), `${declaration.prop}: ${declaration.value}`])
    }
  }
  for (const [key, value] of Object.entries(EXPECTED_BOTTOMS)) {
    const actual = found.get(key)
    if (!actual) problems.push(`缺少規則：${key}`)
    else if (actual.length !== 1 || actual[0] !== `bottom: ${value}`) {
      problems.push(`${key} 的 bottom 不符：${actual.join(' / ')}`)
    }
  }
  for (const key of found.keys()) {
    if (!(key in EXPECTED_BOTTOMS)) problems.push(`多出其他設定字幕位置的規則：${key}`)
  }
  return problems
}

/** 符合契約的最小樣式：下面每個反例都只改壞其中一處 */
const GOOD_CSS = `
.custom-subtitle-overlay {
  position: absolute;
  /* 字幕以影片畫面的底邊為準 */
  bottom: max(10%, calc(var(--subtitle-picture-bottom, 0px) + 12px));
  left: 0;
}
@media (max-width: 640px) {
  .settings-menu-container { bottom: 80px !important; }
  .custom-subtitle-overlay {
    bottom: max(76px, calc(var(--subtitle-picture-bottom, 0px) + 12px)) !important;
  }
}
.video-js.vjs-has-started.vjs-user-inactive.vjs-playing .custom-subtitle-overlay {
  bottom: calc(var(--subtitle-picture-bottom, 0px) + 12px) !important;
  transition: bottom 0.4s ease !important;
}
.custom-subtitle-overlay {
  transition: bottom 0.3s ease !important;
}
.settings-menu-container { bottom: 50px; }
`

describe('BaseVideoPlayer - 字幕 bottom 規則（靜態檢查 <style> 原始碼）', () => {
  describe('檢查器本身（內嵌的 CSS）', () => {
    it('符合契約的樣式：沒有問題', () => {
      expect(subtitleBottomProblems(GOOD_CSS)).toEqual([])
    })

    it('不受 CRLF 與多餘空白影響', () => {
      const crlf = GOOD_CSS.replace(/\n/g, '\r\n').replace('max(10%,', 'max(10%,   ')
      expect(subtitleBottomProblems(crlf)).toEqual([])
    })

    it('抓得到：基本規則 bottom 還原為 10%', () => {
      const bad = GOOD_CSS.replace('bottom: max(10%, calc(var(--subtitle-picture-bottom, 0px) + 12px));', 'bottom: 10%;')
      expect(bad).not.toBe(GOOD_CSS)
      expect(subtitleBottomProblems(bad)).not.toEqual([])
    })

    it('抓得到：手機規則 bottom 退回 54px（未含 76px 下限）', () => {
      const bad = GOOD_CSS.replace('bottom: max(76px, calc(var(--subtitle-picture-bottom, 0px) + 12px)) !important;', 'bottom: max(54px, calc(var(--subtitle-picture-bottom, 0px) + 12px)) !important;')
      expect(bad).not.toBe(GOOD_CSS)
      expect(subtitleBottomProblems(bad)).not.toEqual([])
    })

    it('抓得到：控制列隱藏規則 bottom 還原為 12px !important', () => {
      const bad = GOOD_CSS.replace('bottom: calc(var(--subtitle-picture-bottom, 0px) + 12px) !important;', 'bottom: 12px !important;')
      expect(bad).not.toBe(GOOD_CSS)
      expect(subtitleBottomProblems(bad)).not.toEqual([])
    })

    it('抓得到：12px 被改成 10px', () => {
      const bad = GOOD_CSS.replace('0px) + 12px) !important;\n  transition', '0px) + 10px) !important;\n  transition')
      expect(bad).not.toBe(GOOD_CSS)
      expect(subtitleBottomProblems(bad)).not.toEqual([])
    })

    it('抓得到：var() 少了 0px 後備值', () => {
      const bad = GOOD_CSS.replace('max(10%, calc(var(--subtitle-picture-bottom, 0px)', 'max(10%, calc(var(--subtitle-picture-bottom)')
      expect(bad).not.toBe(GOOD_CSS)
      expect(subtitleBottomProblems(bad)).not.toEqual([])
    })

    it('抓得到：變數名稱拼錯', () => {
      const bad = GOOD_CSS.replace('max(76px, calc(var(--subtitle-picture-bottom,', 'max(76px, calc(var(--subtitle-picture-bottm,')
      expect(bad).not.toBe(GOOD_CSS)
      expect(subtitleBottomProblems(bad)).not.toEqual([])
    })

    it('抓得到：手機規則少了 !important', () => {
      const bad = GOOD_CSS.replace('+ 12px)) !important;\n  }', '+ 12px));\n  }')
      expect(bad).not.toBe(GOOD_CSS)
      expect(subtitleBottomProblems(bad)).not.toEqual([])
    })

    it('抓得到：手機規則被移出 @media', () => {
      const bad = GOOD_CSS.replace('@media (max-width: 640px) {', '@media (max-width: 800px) {')
      expect(bad).not.toBe(GOOD_CSS)
      expect(subtitleBottomProblems(bad)).not.toEqual([])
    })

    it('抓得到：少了一條規則（控制列隱藏規則整段刪除 bottom）', () => {
      const bad = GOOD_CSS.replace('  bottom: calc(var(--subtitle-picture-bottom, 0px) + 12px) !important;\n', '')
      expect(bad).not.toBe(GOOD_CSS)
      expect(subtitleBottomProblems(bad)).not.toEqual([])
    })

    it('抓得到：另有規則設定 .custom-subtitle-overlay 的 bottom', () => {
      const bad = `${GOOD_CSS}\n.custom-subtitle-overlay { bottom: 20px; }\n`
      expect(subtitleBottomProblems(bad)).not.toEqual([])
    })

    it('抓得到：另有規則在其他 @media 設定 .custom-subtitle-overlay 的 bottom', () => {
      const bad = `${GOOD_CSS}\n@media (min-width: 1024px) {\n  .custom-subtitle-overlay { bottom: 20px !important; }\n}\n`
      expect(subtitleBottomProblems(bad)).not.toEqual([])
    })

    it('抓得到：另有規則以 inset 簡寫設定字幕位置', () => {
      const bad = `${GOOD_CSS}\n.custom-subtitle-overlay { inset: auto 0 20px 0; }\n`
      expect(subtitleBottomProblems(bad)).not.toEqual([])
    })

    it('抓得到：以逗號群組選擇器另外設定字幕 bottom', () => {
      const bad = `${GOOD_CSS}\n.foo, .custom-subtitle-overlay { bottom: 20px; }\n`
      expect(subtitleBottomProblems(bad)).not.toEqual([])
    })

    it('不誤判：不含 bottom 的字幕規則與其他元素的 bottom 不算', () => {
      const ok = `${GOOD_CSS}\n.custom-subtitle-overlay { color: red; }\n.other { bottom: 20px; }\n`
      expect(subtitleBottomProblems(ok)).toEqual([])
    })

    it('註解中的舊值不影響結果', () => {
      const ok = GOOD_CSS.replace('/* 字幕以影片畫面的底邊為準 */', '/* 原本 bottom: 10%; */')
      expect(ok).not.toBe(GOOD_CSS)
      expect(subtitleBottomProblems(ok)).toEqual([])
    })
  })

  describe('BaseVideoPlayer.vue 的 <style> 原始碼', () => {
    const css = styleOf('app/components/player/BaseVideoPlayer.vue')

    it('讀得到 <style> 內容', () => {
      expect(css).toContain(OVERLAY)
    })

    it('三條 bottom 規則為新值，且沒有其他設定字幕 bottom 的規則', () => {
      expect(subtitleBottomProblems(css)).toEqual([])
    })

    it('反例：真實原始碼把基本規則改回 10% 時，檢查器會失敗', () => {
      const bad = css.replace('bottom: max(10%, calc(var(--subtitle-picture-bottom, 0px) + 12px));', 'bottom: 10%;')
      expect(bad).not.toBe(css)
      expect(subtitleBottomProblems(bad)).not.toEqual([])
    })

    it('反例：真實原始碼多一條 .custom-subtitle-overlay 的 bottom 規則時，檢查器會失敗', () => {
      expect(subtitleBottomProblems(`${css}\n.custom-subtitle-overlay { bottom: 5px; }\n`)).not.toEqual([])
    })
  })
})
