import { describe, it, expect, vi, afterEach } from 'vitest'
import videojs from 'video.js'
import { hlsEngine, usesNativeHls, vhsFeedsSourceElements } from '~/utils/hlsEngine'

const NATIVE: Record<string, string> = {
  'iPhone Safari': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
  'iPhone Chrome': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/141.0.0.0 Mobile/15E148 Safari/604.1',
  'iPhone App': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X; CekApp) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1 jurui',
  'iPad 行動版字串': 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
  // iPad 預設、開了「要求桌面版網站」的 iPhone 也送這個字串
  'Mac Safari': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.2 Safari/605.1.15',
}

const MSE: Record<string, string> = {
  'Mac Chrome': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36',
  'Mac Edge': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36 Edg/156.0.0.0',
  'Mac Firefox': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:144.0) Gecko/20100101 Firefox/144.0',
  // 假設的字串：有 Safari/ 卻沒有 Safari 自己的 Version/ 的 Mac WebKit 瀏覽器，不當成 Mac 的 Safari
  'Mac 其他 WebKit': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Safari/605.1.15',
  'Windows Chrome': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36',
  'Android Chrome': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Mobile Safari/537.36',
  'Android App': 'Mozilla/5.0 (Linux; Android 14; CekApp) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 jurui',
}

describe('usesNativeHls', () => {
  it.each(Object.entries(NATIVE))('%s 用原生播放器', (_name, ua) => {
    expect(usesNativeHls(ua)).toBe(true)
  })

  it.each(Object.entries(MSE))('%s 走 MSE', (_name, ua) => {
    expect(usesNativeHls(ua)).toBe(false)
  })
})

describe('vhsFeedsSourceElements', () => {
  const SAFARI = { IS_ANY_SAFARI: true, IS_IOS: false }
  const IOS = { IS_ANY_SAFARI: true, IS_IOS: true }
  const CHROME = { IS_ANY_SAFARI: false, IS_IOS: false }

  it('Safari 家族走 MSE 播 HLS：VHS 用 <source>', () => {
    expect(vhsFeedsSourceElements(SAFARI, MSE['Mac 其他 WebKit']!, 'hls')).toBe(true)
  })

  it('mp4 與 DASH 不經過 VHS 的 <source>', () => {
    expect(vhsFeedsSourceElements(SAFARI, MSE['Mac 其他 WebKit']!, 'mp4')).toBe(false)
    expect(vhsFeedsSourceElements(SAFARI, MSE['Mac 其他 WebKit']!, 'dash')).toBe(false)
  })

  it('iPhone 與 Mac 的 Safari 用原生播放器，不經過 VHS', () => {
    expect(vhsFeedsSourceElements(IOS, NATIVE['iPhone Safari']!, 'hls')).toBe(false)
    expect(vhsFeedsSourceElements(SAFARI, NATIVE['Mac Safari']!, 'hls')).toBe(false)
  })

  it('iPad 用桌機字串（Video.js 靠觸控判斷為 iOS）：和 Mac 的 Safari 一樣用原生播放器', () => {
    expect(vhsFeedsSourceElements(IOS, NATIVE['Mac Safari']!, 'hls')).toBe(false)
  })

  it('Chrome 由 VHS 設 src，不用 <source>', () => {
    expect(vhsFeedsSourceElements(CHROME, MSE['Mac Chrome']!, 'hls')).toBe(false)
    expect(vhsFeedsSourceElements(CHROME, MSE['Windows Chrome']!, 'hls')).toBe(false)
  })
})

describe('hlsEngine：取連結時告訴伺服器，這支瀏覽器播 HLS 用哪一種播放器', () => {
  const vhs = (videojs as unknown as { Vhs: { supportsNativeHls: boolean } }).Vhs
  const nativeAtLoad = vhs.supportsNativeHls

  // 瀏覽器有沒有能播 H.264 + AAC 的 MediaSource、只有 ManagedMediaSource（iPhone）、<video> 能不能自己播 HLS。
  // VHS 在載入時就問過 <video> 能不能播 HLS，所以那個答案也要一起換。
  const browser = ({ mse, managedOnly = false, nativeHls }: { mse: boolean, managedOnly?: boolean, nativeHls: boolean }) => {
    const source = { isTypeSupported: (type: string) => type === 'video/mp4;codecs="avc1.4d400d,mp4a.40.2"' }
    vi.stubGlobal('MediaSource', mse ? source : undefined)
    vi.stubGlobal('ManagedMediaSource', managedOnly ? source : undefined)
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockImplementation(type => (nativeHls && /mpegurl/i.test(type) ? 'maybe' : ''))
    vhs.supportsNativeHls = nativeHls
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vhs.supportsNativeHls = nativeAtLoad
  })

  it('Mac 的 Safari 兩種都能播：用原生播放器，拿只驗 cookie 的 ios 連結', () => {
    browser({ mse: true, nativeHls: true })
    expect(hlsEngine(NATIVE['Mac Safari']!)).toBe('native')
  })

  it.each(['Mac Chrome', 'Mac Edge', 'Mac Firefox', 'Android Chrome', 'Android App', 'Windows Chrome'])('%s 走 MSE', (name) => {
    browser({ mse: true, nativeHls: false })
    expect(hlsEngine(MSE[name]!)).toBe('mse')
  })

  it('iPhone 開「要求桌面版網站」：送 Mac 的字串，但只有 ManagedMediaSource，VHS 接不下來，用原生播放器', () => {
    browser({ mse: false, managedOnly: true, nativeHls: true })
    expect(hlsEngine(NATIVE['Mac Safari']!)).toBe('native')
  })

  it('iPad 送行動版字串：就算有 MediaSource，播放器也照設定用原生播放器', () => {
    browser({ mse: true, nativeHls: true })
    expect(hlsEngine(NATIVE['iPad 行動版字串']!)).toBe('native')
  })

  it('iPhone 的 Safari 用原生播放器', () => {
    browser({ mse: false, managedOnly: true, nativeHls: true })
    expect(hlsEngine(NATIVE['iPhone Safari']!)).toBe('native')
  })

  it('兩種都播不了：不回報，伺服器照舊給 mp4', () => {
    browser({ mse: false, nativeHls: false })
    expect(hlsEngine(MSE['Android Chrome']!)).toBeNull()
  })
})
