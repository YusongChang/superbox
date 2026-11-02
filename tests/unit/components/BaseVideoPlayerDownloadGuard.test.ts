import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import BaseVideoPlayer from '~/components/player/BaseVideoPlayer.vue'

/*
 * 第 0 層下載防護：
 * 1. <video> 帶 controlslist="nodownload" 與 disablepictureinpicture
 * 2. .video-wrapper 攔截 contextmenu（preventDefault），但輸入欄位（input／textarea／select／
 *    [contenteditable]）內不攔截，以免影響貼上、拼字檢查等
 * 3. 不 stopPropagation（document 上的監聽仍收得到）
 * Video.js 以最小替身取代（作法同其他 BaseVideoPlayer*.test.ts）。
 */
const h = vi.hoisted(() => {
  const createFake = () => {
    const rootEl = document.createElement('div')
    rootEl.className = 'video-js'
    rootEl.appendChild(document.createElement('video'))
    const controlBarEl = document.createElement('div')
    controlBarEl.className = 'vjs-control-bar'
    rootEl.appendChild(controlBarEl)
    document.body.appendChild(rootEl)
    return {
      rootEl,
      el: () => rootEl,
      getChild: vi.fn((name: string) => (name === 'controlBar' ? { el: () => controlBarEl } : null)),
      getDescendant: vi.fn((): any => null),
      currentTime: vi.fn(() => 0),
      paused: vi.fn(() => true),
      duration: vi.fn(() => NaN),
      readyState: vi.fn(() => 0),
      src: vi.fn(),
      load: vi.fn(),
      play: vi.fn(() => Promise.resolve()),
      pause: vi.fn(),
      error: vi.fn((): any => null),
      dispose: vi.fn(() => rootEl.remove()),
      isDisposed: vi.fn(() => false),
      isFullscreen: vi.fn(() => false),
      exitFullscreen: vi.fn(),
      reportUserActivity: vi.fn(),
      addClass: vi.fn(),
      removeClass: vi.fn(),
      tech: vi.fn(() => undefined),
      controlBar: { addChild: vi.fn(() => ({ el: () => document.createElement('div') })) },
      on: vi.fn(),
      one: vi.fn(),
      off: vi.fn(),
      trigger: vi.fn()
    }
  }
  return { createFake }
})

vi.mock('video.js', () => ({
  default: vi.fn((_el: any, _opts: any, ready?: () => void) => {
    const fake = h.createFake()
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

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

/** 在 target 上派發 contextmenu，回傳事件（供檢查 defaultPrevented） */
const fireContextMenu = (target: Element) => {
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  return event
}

describe('BaseVideoPlayer - 第 0 層下載防護', () => {
  let wrapper: VueWrapper<any>
  let wrapperEl: HTMLElement
  let logSpy: ReturnType<typeof vi.spyOn>
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    wrapper = mount(BaseVideoPlayer, {
      props: { src: 'https://example.com/video.mp4' } as any,
      attachTo: document.body
    })
    wrapperEl = wrapper.element as HTMLElement
  })

  afterEach(() => {
    wrapper.unmount()
    logSpy.mockRestore()
    errorSpy.mockRestore()
    vi.unstubAllGlobals()
  })

  describe('<video> 屬性', () => {
    it('帶有 controlslist="nodownload"', () => {
      const video = wrapperEl.querySelector('video')!
      expect(video).not.toBeNull()
      expect(video.getAttribute('controlslist')).toBe('nodownload')
    })

    it('帶有 disablepictureinpicture', () => {
      const video = wrapperEl.querySelector('video')!
      expect(video.hasAttribute('disablepictureinpicture')).toBe(true)
    })
  })

  describe('右鍵選單（contextmenu）', () => {
    it('根元素為 .video-wrapper', () => {
      expect(wrapperEl.classList.contains('video-wrapper')).toBe(true)
    })

    it('在 .video-wrapper 本身派發時被攔截', () => {
      expect(fireContextMenu(wrapperEl).defaultPrevented).toBe(true)
    })

    it('在 <video> 上派發時被攔截', () => {
      const video = wrapperEl.querySelector('video')!
      expect(fireContextMenu(video).defaultPrevented).toBe(true)
    })

    it('在一般非欄位子元素上派發時被攔截', () => {
      const div = document.createElement('div')
      const span = document.createElement('span')
      div.appendChild(span)
      wrapperEl.appendChild(div)
      expect(fireContextMenu(span).defaultPrevented).toBe(true)
    })

    it.each([
      ['input', () => document.createElement('input')],
      ['textarea', () => document.createElement('textarea')],
      ['select', () => document.createElement('select')],
      ['[contenteditable]', () => {
        const el = document.createElement('div')
        el.setAttribute('contenteditable', 'true')
        return el
      }]
    ])('在 %s 上派發時不攔截', (_name, create) => {
      const field = create()
      wrapperEl.appendChild(field)
      expect(fireContextMenu(field).defaultPrevented).toBe(false)
    })

    it('在欄位內的子節點上派發時不攔截（contenteditable 內的子元素）', () => {
      const editable = document.createElement('div')
      editable.setAttribute('contenteditable', 'true')
      const inner = document.createElement('span')
      editable.appendChild(inner)
      wrapperEl.appendChild(editable)
      expect(fireContextMenu(inner).defaultPrevented).toBe(false)
    })

    it('在 select 內的 option 上派發時不攔截', () => {
      const select = document.createElement('select')
      const option = document.createElement('option')
      select.appendChild(option)
      wrapperEl.appendChild(select)
      expect(fireContextMenu(option).defaultPrevented).toBe(false)
    })

    it('攔截時不停止冒泡：document 上的監聽仍收到事件', () => {
      const onDocument = vi.fn()
      document.addEventListener('contextmenu', onDocument)
      try {
        const video = wrapperEl.querySelector('video')!
        const event = fireContextMenu(video)
        expect(event.defaultPrevented).toBe(true)
        expect(onDocument).toHaveBeenCalledTimes(1)
      } finally {
        document.removeEventListener('contextmenu', onDocument)
      }
    })

    it('在欄位上派發時 document 上的監聽同樣收到事件', () => {
      const onDocument = vi.fn()
      document.addEventListener('contextmenu', onDocument)
      try {
        const textarea = document.createElement('textarea')
        wrapperEl.appendChild(textarea)
        fireContextMenu(textarea)
        expect(onDocument).toHaveBeenCalledTimes(1)
      } finally {
        document.removeEventListener('contextmenu', onDocument)
      }
    })

    it('.video-wrapper 之外的元素不受影響', () => {
      const outside = document.createElement('div')
      document.body.appendChild(outside)
      try {
        expect(fireContextMenu(outside).defaultPrevented).toBe(false)
      } finally {
        outside.remove()
      }
    })
  })
})
