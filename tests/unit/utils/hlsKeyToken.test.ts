import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  KEY_TOKEN_HEADER,
  attachKeyToken,
  installKeyTokenHooks,
  rememberKeyToken,
  resetKeyTokens,
  takeKeyRejection,
  takeKeyToken
} from '~/utils/hlsKeyToken'

/*
 * 金鑰的一次性 token：
 * OpenResty 回應清單時在 X-HLS-Key-Token 標頭給一個 token，金鑰請求要帶著它才拿得到金鑰。
 * VHS 的 onResponse 記下清單的 token，onRequest 把它放進同一個播放目錄的金鑰請求。
 */
const HD = 'https://superbox6.aivod.com.tw/backend/_hls/1/sh/uid/sig/hd/a.mp4/'
const SD = 'https://superbox6.aivod.com.tw/backend/_hls/1/sh/uid/sig/sd/a.mp4/'

const manifestResponse = (dir: string, token: string) =>
  rememberKeyToken({ uri: `${dir}index.m3u8` }, null, { url: `${dir}index.m3u8`, headers: { 'x-hls-key-token': token } })

describe('hlsKeyToken', () => {
  beforeEach(() => resetKeyTokens())

  it('清單回應後，同一目錄的金鑰請求帶上 token', () => {
    manifestResponse(HD, 'aaaa')
    const out = attachKeyToken({ uri: `${HD}encryption.key`, headers: { Accept: '*/*' } })
    expect(out.headers).toEqual({ Accept: '*/*', [KEY_TOKEN_HEADER]: 'aaaa' })
  })

  it('HD 與 SD 各用各的 token', () => {
    manifestResponse(HD, 'aaaa')
    manifestResponse(SD, 'bbbb')
    expect(attachKeyToken({ uri: `${SD}encryption.key` }).headers).toEqual({ [KEY_TOKEN_HEADER]: 'bbbb' })
    expect(attachKeyToken({ uri: `${HD}encryption.key` }).headers).toEqual({ [KEY_TOKEN_HEADER]: 'aaaa' })
  })

  it('同一目錄再抓一次清單，換用新的 token', () => {
    manifestResponse(HD, 'aaaa')
    manifestResponse(HD, 'cccc')
    expect(attachKeyToken({ uri: `${HD}encryption.key` }).headers).toEqual({ [KEY_TOKEN_HEADER]: 'cccc' })
  })

  it('沒有 token 的目錄，金鑰請求照原樣送出', () => {
    const options = { uri: `${HD}encryption.key` }
    expect(attachKeyToken(options)).toBe(options)
    expect(options).not.toHaveProperty('headers')
  })

  it('清單與段落的請求不加標頭', () => {
    manifestResponse(HD, 'aaaa')
    expect(attachKeyToken({ uri: `${HD}index.m3u8` })).not.toHaveProperty('headers')
    expect(attachKeyToken({ uri: `${HD}seg-12-v1-a1.ts` })).not.toHaveProperty('headers')
  })

  it('清單回應沒有 token 時不記任何東西', () => {
    rememberKeyToken({ uri: `${HD}index.m3u8` }, null, { url: `${HD}index.m3u8`, headers: {} })
    expect(attachKeyToken({ uri: `${HD}encryption.key` })).not.toHaveProperty('headers')
  })

  it('清單請求失敗時不記 token', () => {
    rememberKeyToken({ uri: `${HD}index.m3u8` }, new Error('timeout'), { url: `${HD}index.m3u8`, headers: { 'x-hls-key-token': 'dddd' } })
    expect(attachKeyToken({ uri: `${HD}encryption.key` })).not.toHaveProperty('headers')
  })

  it('沒有 url 的回應改用請求的 uri 判斷目錄', () => {
    rememberKeyToken({ uri: `${HD}index.m3u8` }, null, { headers: { 'x-hls-key-token': 'eeee' } })
    expect(attachKeyToken({ uri: `${HD}encryption.key` }).headers).toEqual({ [KEY_TOKEN_HEADER]: 'eeee' })
  })

  describe('金鑰被拒：VHS 只會一直重試，播放器用 takeKeyRejection 判斷要不要換連結', () => {
    it('金鑰回 403：取走一次是 true，之後是 false', () => {
      rememberKeyToken({ uri: `${HD}encryption.key` }, null, { url: `${HD}encryption.key`, statusCode: 403 })
      expect(takeKeyRejection()).toBe(true)
      expect(takeKeyRejection()).toBe(false)
    })

    it('金鑰成功、清單或段落被拒、請求失敗都不算', () => {
      rememberKeyToken({ uri: `${HD}encryption.key` }, null, { url: `${HD}encryption.key`, statusCode: 200 })
      rememberKeyToken({ uri: `${HD}index.m3u8` }, null, { url: `${HD}index.m3u8`, statusCode: 403 })
      rememberKeyToken({ uri: `${HD}seg-1-v1-a1.ts` }, null, { url: `${HD}seg-1-v1-a1.ts`, statusCode: 403 })
      rememberKeyToken({ uri: `${HD}encryption.key` }, new Error('timeout'), { url: `${HD}encryption.key`, statusCode: 0 })
      expect(takeKeyRejection()).toBe(false)
    })

    it('resetKeyTokens 也清掉被拒的紀錄', () => {
      rememberKeyToken({ uri: `${HD}encryption.key` }, null, { url: `${HD}encryption.key`, statusCode: 403 })
      resetKeyTokens()
      expect(takeKeyRejection()).toBe(false)
    })
  })

  describe('DASH：授權請求拿走 token', () => {
    const DASH = 'https://superbox6.aivod.com.tw/backend/_hls/1/sh/uid/sig/dash-hd/a.mp4/'
    const mpdResponse = (token: string) =>
      rememberKeyToken({ uri: `${DASH}manifest.mpd` }, null, { url: `${DASH}manifest.mpd`, headers: { 'x-hls-key-token': token } })

    afterEach(() => vi.useRealTimers())

    it('manifest.mpd 的回應也記下 token', async () => {
      mpdResponse('dddd')
      await expect(takeKeyToken(`${DASH}manifest.mpd`)).resolves.toBe('dddd')
    })

    it('拿走的 token 不再給第二次，下一次等新的清單回應', async () => {
      mpdResponse('aaaa')
      await takeKeyToken(`${DASH}manifest.mpd`)
      const next = takeKeyToken(`${DASH}manifest.mpd`)
      let got: string | undefined
      void next.then((t) => { got = t })
      await Promise.resolve()
      expect(got).toBeUndefined()
      mpdResponse('bbbb')
      await expect(next).resolves.toBe('bbbb')
    })

    it('清單回應前先要，回應到了才拿到', async () => {
      const pending = takeKeyToken(`${DASH}manifest.mpd`)
      mpdResponse('cccc')
      await expect(pending).resolves.toBe('cccc')
    })

    it('同一目錄又有人要時，先前的等待失敗，下一個 token 給最新的', async () => {
      const older = takeKeyToken(`${DASH}manifest.mpd`)
      const newer = takeKeyToken(`${DASH}manifest.mpd`)
      await expect(older).rejects.toThrow()
      mpdResponse('gggg')
      await expect(newer).resolves.toBe('gggg')
    })

    it('中止的等待馬上以中止原因失敗，也不會拿走下一個 token', async () => {
      const ctl = new AbortController()
      const aborted = takeKeyToken(`${DASH}manifest.mpd`, undefined, ctl.signal)
      ctl.abort(new Error('closed'))
      const stillWaiting = new Promise((resolve) => setTimeout(() => resolve('still waiting'), 0))
      await expect(Promise.race([aborted, stillWaiting])).rejects.toThrow('closed')
      mpdResponse('hhhh')
      await expect(takeKeyToken(`${DASH}manifest.mpd`)).resolves.toBe('hhhh')
    })

    it('signal 已中止時不拿 token，留給下一次', async () => {
      mpdResponse('iiii')
      const ctl = new AbortController()
      ctl.abort(new Error('closed'))
      await expect(takeKeyToken(`${DASH}manifest.mpd`, undefined, ctl.signal)).rejects.toThrow('closed')
      await expect(takeKeyToken(`${DASH}manifest.mpd`)).resolves.toBe('iiii')
    })

    it('等不到清單回應時逾時失敗', async () => {
      vi.useFakeTimers()
      const pending = takeKeyToken(`${DASH}manifest.mpd`, 1000)
      const check = expect(pending).rejects.toThrow()
      await vi.advanceTimersByTimeAsync(1001)
      await check
    })

    it('相對路徑與完整網址指到同一個目錄', async () => {
      const path = '/backend/_hls/1/sh/uid/sig/dash-hd/b.mp4/'
      rememberKeyToken({ uri: `${location.origin}${path}manifest.mpd` }, null, {
        url: `${location.origin}${path}manifest.mpd`,
        headers: { 'x-hls-key-token': 'eeee' }
      })
      await expect(takeKeyToken(`${path}manifest.mpd`)).resolves.toBe('eeee')
    })

    it('HLS 的金鑰請求照舊：同一目錄可以帶多次', () => {
      manifestResponse(HD, 'ffff')
      expect(attachKeyToken({ uri: `${HD}encryption.key` }).headers).toEqual({ [KEY_TOKEN_HEADER]: 'ffff' })
      expect(attachKeyToken({ uri: `${HD}encryption.key` }).headers).toEqual({ [KEY_TOKEN_HEADER]: 'ffff' })
    })
  })

  describe('installKeyTokenHooks', () => {
    it('在 VHS 上各掛一個 onRequest 與 onResponse，重複呼叫不再掛', () => {
      const vhs = { xhr: { onRequest: vi.fn(), onResponse: vi.fn() } }
      installKeyTokenHooks(vhs)
      installKeyTokenHooks(vhs)
      expect(vhs.xhr.onRequest).toHaveBeenCalledTimes(1)
      expect(vhs.xhr.onResponse).toHaveBeenCalledTimes(1)
    })

    it('掛上去的 hook 就是記 token 與帶標頭', () => {
      const vhs = { xhr: { onRequest: vi.fn(), onResponse: vi.fn() } }
      installKeyTokenHooks(vhs)
      const onResponse = vhs.xhr.onResponse.mock.calls[0]![0]
      const onRequest = vhs.xhr.onRequest.mock.calls[0]![0]
      onResponse({ uri: `${HD}index.m3u8` }, null, { url: `${HD}index.m3u8`, headers: { 'x-hls-key-token': 'ffff' } })
      expect(onRequest({ uri: `${HD}encryption.key` }).headers).toEqual({ [KEY_TOKEN_HEADER]: 'ffff' })
    })

    it('沒有 VHS 時什麼都不做', () => {
      expect(() => installKeyTokenHooks(undefined)).not.toThrow()
      expect(() => installKeyTokenHooks({})).not.toThrow()
    })
  })
})
