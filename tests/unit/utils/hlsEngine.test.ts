import { describe, it, expect } from 'vitest'
import { usesNativeHls, vhsFeedsSourceElements } from '~/utils/hlsEngine'

const NATIVE: Record<string, string> = {
  'iPhone Safari': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
  'iPhone Chrome': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/141.0.0.0 Mobile/15E148 Safari/604.1',
  'iPhone App': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X; CekApp) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1 jurui',
  'iPad 行動版字串': 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
}

const MSE: Record<string, string> = {
  'Mac Safari': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.2 Safari/605.1.15',
  'Mac Chrome': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36',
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

  it('Mac 的 Safari 播 HLS：VHS 用 <source>', () => {
    expect(vhsFeedsSourceElements(SAFARI, MSE['Mac Safari']!, 'hls')).toBe(true)
  })

  it('iPad 用桌機字串（Video.js 靠觸控判斷為 iOS）播 HLS：VHS 用 <source>', () => {
    expect(vhsFeedsSourceElements(IOS, MSE['Mac Safari']!, 'hls')).toBe(true)
  })

  it('mp4 與 DASH 不經過 VHS 的 <source>', () => {
    expect(vhsFeedsSourceElements(SAFARI, MSE['Mac Safari']!, 'mp4')).toBe(false)
    expect(vhsFeedsSourceElements(SAFARI, MSE['Mac Safari']!, 'dash')).toBe(false)
  })

  it('iPhone 用原生播放器，不經過 VHS', () => {
    expect(vhsFeedsSourceElements(IOS, NATIVE['iPhone Safari']!, 'hls')).toBe(false)
  })

  it('Chrome 由 VHS 設 src，不用 <source>', () => {
    expect(vhsFeedsSourceElements(CHROME, MSE['Mac Chrome']!, 'hls')).toBe(false)
    expect(vhsFeedsSourceElements(CHROME, MSE['Windows Chrome']!, 'hls')).toBe(false)
  })
})
