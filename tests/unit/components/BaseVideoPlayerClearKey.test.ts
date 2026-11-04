import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import videojs from 'video.js'
import BaseVideoPlayer from '~/components/player/BaseVideoPlayer.vue'

/*
 * DASH 連結（Windows 桌機）：
 * 來源型別是 application/dash+xml；Video.js 建立前就在 <video> 上建好 ClearKey，每條連結各授權一次；
 * 授權失敗時當成網路錯誤，交給既有的換連結與重試；卸載時關掉 ClearKey。HLS 與 mp4 連結不碰 ClearKey。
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
    const videoEl = { removeAttribute: vi.fn(), hasAttribute: () => true, load: vi.fn(), videoWidth: 0, videoHeight: 0 }
    return {
      el: () => rootEl,
      getChild: vi.fn((name: string) => (name === 'controlBar' ? { el: () => controlBarEl } : null)),
      getDescendant: vi.fn((): any => null),
      currentTime: vi.fn(() => 0),
      paused: vi.fn(() => true),
      ended: vi.fn(() => false),
      duration: vi.fn(() => NaN),
      playbackRate: vi.fn(() => 1),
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
      hasStarted: vi.fn(),
      hasClass: vi.fn(() => false),
      reportUserActivity: vi.fn(),
      addClass: vi.fn(),
      removeClass: vi.fn(),
      tech: vi.fn(() => ({ el: () => videoEl })),
      controlBar: { addChild: vi.fn(() => ({ el: () => document.createElement('div') })) },
      on: vi.fn(),
      one: vi.fn(),
      off: vi.fn(),
      trigger: vi.fn()
    }
  }
  const clearKey = { create: vi.fn(), setLink: vi.fn(() => Promise.resolve()), close: vi.fn() }
  return { createFake, clearKey }
})

vi.mock('video.js', () => ({
  default: Object.assign(
    vi.fn((_el: any, _opts: any, ready?: () => void) => {
      const fake = h.createFake()
      if (ready) Promise.resolve().then(ready)
      return fake
    }),
    { Vhs: { xhr: { onRequest: vi.fn(), onResponse: vi.fn() } }, browser: { IS_ANY_SAFARI: false, IS_IOS: false } }
  )
}))

vi.mock('~/utils/clearKey', () => ({
  createClearKey: (video: HTMLVideoElement) => {
    h.clearKey.create(video)
    return { setLink: h.clearKey.setLink, close: h.clearKey.close }
  }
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

const SITE = 'https://superbox6.aivod.com.tw/backend/_hls/1800000000/sh'
const DASH_1 = `${SITE}/uid1/sig/dash-hd/a.mp4/manifest.mpd`
const DASH_2 = `${SITE}/uid2/sig/dash-hd/a.mp4/manifest.mpd`
const HLS = `${SITE}/uid1/sig/hd/a.mp4/index.m3u8`

const videojsMock = () => videojs as unknown as ReturnType<typeof vi.fn>
const playerOptions = () => videojsMock().mock.calls[0]![1]
const fakePlayer = () => videojsMock().mock.results[0]!.value

describe('BaseVideoPlayer - DASH 的 ClearKey 授權', () => {
  let wrapper: VueWrapper<any>
  let logSpy: ReturnType<typeof vi.spyOn>
  let warnSpy: ReturnType<typeof vi.spyOn>

  const mountWith = (src: string) => {
    wrapper = mount(BaseVideoPlayer, { props: { src } as any, attachTo: document.body })
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    videojsMock().mockClear()
    h.clearKey.create.mockClear()
    h.clearKey.setLink.mockReset().mockImplementation(() => Promise.resolve())
    h.clearKey.close.mockClear()
  })

  afterEach(() => {
    wrapper?.unmount()
    logSpy.mockRestore()
    warnSpy.mockRestore()
    vi.unstubAllGlobals()
  })

  it('DASH 連結的來源型別是 application/dash+xml', () => {
    mountWith(DASH_1)
    expect(playerOptions().sources[0]).toEqual({ src: DASH_1, type: 'application/dash+xml' })
  })

  it('在這個 <video> 上建 ClearKey，比 Video.js 早，並授權這條連結', () => {
    mountWith(DASH_1)
    expect(h.clearKey.create).toHaveBeenCalledTimes(1)
    expect(h.clearKey.create.mock.calls[0]![0]).toBe(wrapper.find('video').element)
    expect(h.clearKey.create.mock.invocationCallOrder[0]!).toBeLessThan(videojsMock().mock.invocationCallOrder[0]!)
    expect(h.clearKey.setLink).toHaveBeenCalledWith(DASH_1)
  })

  it('換連結時沿用同一個 ClearKey，授權新連結', async () => {
    mountWith(DASH_1)
    await wrapper.setProps({ src: DASH_2 })
    expect(h.clearKey.create).toHaveBeenCalledTimes(1)
    expect(h.clearKey.setLink).toHaveBeenLastCalledWith(DASH_2)
    expect(fakePlayer().src).toHaveBeenLastCalledWith({ src: DASH_2, type: 'application/dash+xml' })
  })

  it('授權失敗時當成網路錯誤（MediaError 2）', async () => {
    h.clearKey.setLink.mockImplementationOnce(() => Promise.reject(new Error('403')))
    mountWith(DASH_1)
    await vi.waitFor(() => expect(fakePlayer().error).toHaveBeenCalledWith(expect.objectContaining({ code: 2 })))
  })

  it('卸載時關掉 ClearKey', () => {
    mountWith(DASH_1)
    wrapper.unmount()
    expect(h.clearKey.close).toHaveBeenCalled()
    wrapper = undefined as any
  })

  it('DASH 換成 HLS 連結時關掉 ClearKey，還在等的授權不再進行', async () => {
    mountWith(DASH_1)
    await wrapper.setProps({ src: HLS })
    expect(h.clearKey.close).toHaveBeenCalled()
  })

  it('HLS 連結不建 ClearKey，型別仍是 HLS', () => {
    mountWith(HLS)
    expect(h.clearKey.create).not.toHaveBeenCalled()
    expect(playerOptions().sources[0]).toEqual({ src: HLS, type: 'application/x-mpegURL' })
  })
})
