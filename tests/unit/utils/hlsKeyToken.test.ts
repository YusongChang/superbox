import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  KEY_TOKEN_HEADER,
  attachKeyToken,
  installKeyTokenHooks,
  rememberKeyToken,
  resetKeyTokens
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
