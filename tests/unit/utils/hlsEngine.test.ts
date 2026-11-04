import { describe, it, expect } from 'vitest'
import { usesNativeHls } from '~/utils/hlsEngine'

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
