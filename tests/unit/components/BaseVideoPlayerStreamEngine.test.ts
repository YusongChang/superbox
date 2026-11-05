import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import videojs from 'video.js'
import BaseVideoPlayer from '~/components/player/BaseVideoPlayer.vue'

/*
 * 切片串流的播放引擎：
 * Chrome 156 起 canPlayType('application/vnd.apple.mpegurl') 回 maybe，Video.js 若被告知不覆寫原生播放，
 * 會把 m3u8 網址直接交給 <video>，右鍵「複製影片位址」就拿得到簽章網址。
 * 金鑰要快取，否則 VHS 每抓一段就重抓一次金鑰。
 */
const h = vi.hoisted(() => {
  const progressControl = { name: 'progressControl' }
  const defer = vi.fn()
  const createFake = () => {
    const rootEl = document.createElement('div')
    rootEl.className = 'video-js'
    rootEl.appendChild(document.createElement('video'))
    const controlBarEl = document.createElement('div')
    controlBarEl.className = 'vjs-control-bar'
    rootEl.appendChild(controlBarEl)
    document.body.appendChild(rootEl)
    return {
      el: () => rootEl,
      getChild: vi.fn((name: string) => (name === 'controlBar' ? { el: () => controlBarEl } : null)),
      getDescendant: vi.fn((...names: string[]): any => (names.join('/') === 'ControlBar/ProgressControl' ? progressControl : null)),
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
  return { createFake, progressControl, defer }
})

vi.mock('~/utils/seekBarDrag', () => ({ deferSeekWhileDragging: h.defer }))

vi.mock('video.js', () => ({
  default: Object.assign(
    vi.fn((_el: any, _opts: any, ready?: () => void) => {
      const fake = h.createFake()
      if (ready) Promise.resolve().then(ready)
      return fake
    }),
    { Vhs: { xhr: { onRequest: vi.fn(), onResponse: vi.fn() } } }
  )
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

const playerOptions = () => (videojs as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![1]

const mountPlayer = () =>
  mount(BaseVideoPlayer, {
    props: { src: 'https://superbox6.aivod.com.tw/backend/_hls/x/hd/a.mp4/index.m3u8' } as any,
    attachTo: document.body
  })

const MAC_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.2 Safari/605.1.15'
const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1'
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36'
// 假設的字串：有 Safari/ 卻沒有 Safari 自己的 Version/，Video.js 當成 Safari，但不是 Mac 的 Safari，照舊走 MSE
const MAC_OTHER_WEBKIT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Safari/605.1.15'

describe('BaseVideoPlayer - 切片串流的播放引擎', () => {
  let wrapper: VueWrapper<any>
  let logSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    ;(videojs as unknown as ReturnType<typeof vi.fn>).mockClear()
    wrapper = mountPlayer()
  })

  afterEach(() => {
    wrapper.unmount()
    logSpy.mockRestore()
    vi.unstubAllGlobals()
  })

  const remountAs = (userAgent: string) => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent)
    try {
      wrapper.unmount()
      ;(videojs as unknown as ReturnType<typeof vi.fn>).mockClear()
      wrapper = mountPlayer()
    } finally {
      ua.mockRestore()
    }
    return playerOptions().html5?.vhs?.overrideNative
  }

  it('Mac 的 Safari 用原生播放器，配合只驗 cookie 的 ios 連結', () => {
    expect(remountAs(MAC_SAFARI)).toBe(false)
  })

  it('Mac 的 Chrome 要求 VHS 走 MSE，金鑰請求才帶得到 token', () => {
    expect(remountAs(MAC_CHROME)).toBe(true)
  })

  it('iPhone 用原生播放器，配合只驗 cookie 的 ios 連結', () => {
    expect(remountAs(IPHONE_SAFARI)).toBe(false)
  })

  describe('換來源', () => {
    const OLD_BLOB = 'blob:https://superbox6.aivod.com.tw/old'
    const NEW_HLS = 'https://superbox6.aivod.com.tw/backend/_hls/y/hd/b.mp4/index.m3u8'
    const OLD_MP4 = 'https://superbox6.aivod.com.tw/backend/check.php?unique_id=a1&sig=old'
    const NEW_MP4 = 'https://superbox6.aivod.com.tw/backend/check.php?unique_id=a1&sig=new'
    const WINDOWS_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36'
    const SAFARI = { IS_ANY_SAFARI: true, IS_IOS: false }
    const CHROME = { IS_ANY_SAFARI: false, IS_IOS: false }
    const videojsBrowser = videojs as unknown as { browser?: typeof SAFARI }
    let ua: ReturnType<typeof vi.spyOn> | undefined

    afterEach(() => {
      ua?.mockRestore()
      delete videojsBrowser.browser
      vi.useRealTimers()
    })

    const sourceEl = (src: string) => Object.assign(document.createElement('source'), { src })

    // 記下每次 player.src(新來源) 時 <video> 的狀態（VHS 接手時看到的元素），以及在那之前元素自己 load() 過幾次
    const playingAs = async (userAgent: string, browser: typeof SAFARI) => {
      ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent)
      videojsBrowser.browser = browser
      wrapper.unmount()
      ;(videojs as unknown as ReturnType<typeof vi.fn>).mockClear()
      wrapper = mountPlayer()
      await flushPromises()
      const fake = (videojs as unknown as ReturnType<typeof vi.fn>).mock.results[0]!.value
      const video = fake.el().querySelector('video') as HTMLVideoElement
      fake.tech.mockReturnValue({ el: () => video })
      const resets = vi.spyOn(video, 'load')
      const atSrc: Array<{ sources: number, src: string | null, resets: number }> = []
      fake.src.mockImplementation((source?: unknown) => {
        if (source) atSrc.push({ sources: video.querySelectorAll('source').length, src: video.getAttribute('src'), resets: resets.mock.calls.length })
      })
      return { fake, video, atSrc }
    }

    it('Safari 走 MSE 時，VHS 放進 <video> 的 <source> 換來源後不會移除；交給 VHS 前要先清空，也不能再 load()', async () => {
      const { fake, video, atSrc } = await playingAs(MAC_OTHER_WEBKIT, SAFARI)
      video.append(sourceEl(OLD_BLOB), sourceEl('https://superbox6.aivod.com.tw/backend/_hls/x/hd/a.mp4/index.m3u8'))

      await wrapper.setProps({ src: NEW_HLS })

      expect(atSrc).toEqual([{ sources: 0, src: null, resets: 1 }])
      expect(fake.load).not.toHaveBeenCalled()
    })

    it('Safari 走 MSE 時網路重試：一樣先清空 <video>，只交給 VHS 一次', async () => {
      const { fake, video, atSrc } = await playingAs(MAC_OTHER_WEBKIT, SAFARI)
      video.append(sourceEl(OLD_BLOB), sourceEl('https://superbox6.aivod.com.tw/backend/_hls/x/hd/a.mp4/index.m3u8'))
      vi.useFakeTimers()
      fake.error.mockReturnValue({ code: 2 })

      fake.on.mock.calls.find(([event]: [string]) => event === 'error')![1]()
      vi.advanceTimersByTime(2000)

      expect(atSrc).toEqual([{ sources: 0, src: null, resets: 1 }])
      expect(fake.load).not.toHaveBeenCalled()
    })

    it('Safari 走 MSE 時從 mp4 換到切片：<video> 還帶著 mp4 的 src，也要一起清掉', async () => {
      const { fake, video, atSrc } = await playingAs(MAC_OTHER_WEBKIT, SAFARI)
      video.setAttribute('src', OLD_MP4)

      await wrapper.setProps({ src: NEW_HLS })

      expect(atSrc).toEqual([{ sources: 0, src: null, resets: 1 }])
      expect(fake.load).not.toHaveBeenCalled()
    })

    it('Chrome 換來源：<video> 不動，照舊 load()', async () => {
      const { fake, video, atSrc } = await playingAs(WINDOWS_CHROME, CHROME)
      video.setAttribute('src', OLD_BLOB)

      await wrapper.setProps({ src: NEW_HLS })

      expect(atSrc).toEqual([{ sources: 0, src: OLD_BLOB, resets: 0 }])
      expect(fake.load).toHaveBeenCalledTimes(1)
    })

    it('Mac 的 Safari 用原生播放器換切片：<video> 不動，照舊 load()', async () => {
      const OLD_IOS = 'https://superbox9.aivod.com.tw/backend/_hls/x/ios-hd/a.mp4/index.m3u8'
      const { fake, video, atSrc } = await playingAs(MAC_SAFARI, SAFARI)
      video.setAttribute('src', OLD_IOS)

      await wrapper.setProps({ src: NEW_HLS })

      expect(atSrc).toEqual([{ sources: 0, src: OLD_IOS, resets: 0 }])
      expect(fake.load).toHaveBeenCalledTimes(1)
    })

    it('Mac 的 Safari 從 mp4 換到 mp4：<video> 不動，照舊 load()', async () => {
      const { fake, video, atSrc } = await playingAs(MAC_SAFARI, SAFARI)
      video.setAttribute('src', OLD_MP4)

      await wrapper.setProps({ src: NEW_MP4 })

      expect(atSrc).toEqual([{ sources: 0, src: OLD_MP4, resets: 0 }])
      expect(fake.load).toHaveBeenCalledTimes(1)
    })
  })

  it('要求 VHS 快取金鑰，不會每段都重抓', () => {
    expect(playerOptions().html5?.vhs?.cacheEncryptionKeys).toBe(true)
  })

  it('來源型別仍標為 HLS', () => {
    expect(playerOptions().sources[0].type).toBe('application/x-mpegURL')
  })

  it('拖曳進度條時放開才跳轉：拖曳中重畫進度條，並套用到這個播放器的進度列', async () => {
    expect(playerOptions().enableSmoothSeeking).toBe(true)
    await vi.waitFor(() => expect(h.defer).toHaveBeenCalledWith(h.progressControl))
  })

  it('在 VHS 掛上金鑰 token 的 hook，清單回應的 token 會進到金鑰請求', () => {
    const xhr = (videojs as any).Vhs.xhr
    expect(xhr.onResponse).toHaveBeenCalledTimes(1)
    expect(xhr.onRequest).toHaveBeenCalledTimes(1)
    const dir = 'https://superbox6.aivod.com.tw/backend/_hls/1/sh/uid/sig/hd/a.mp4/'
    xhr.onResponse.mock.calls[0][0]({ uri: `${dir}index.m3u8` }, null, { url: `${dir}index.m3u8`, headers: { 'x-hls-key-token': 'abcd' } })
    expect(xhr.onRequest.mock.calls[0][0]({ uri: `${dir}encryption.key` }).headers).toEqual({ 'X-HLS-Key-Token': 'abcd' })
  })
})
