import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createClearKey } from '~/utils/clearKey'
import { rememberKeyToken, resetKeyTokens } from '~/utils/hlsKeyToken'

/*
 * DASH 的 ClearKey 授權：
 * 每個 <video> 只建一次 MediaKeys；每條連結等清單回應給的一次性 token，向同目錄的 clearkey.json 要授權，
 * 用授權裡的 kid 以 keyids 開一個 session，CDM 要求時把授權交給它。換連結時關掉上一個 session。
 * 同一條連結已授權就沿用；被取代或關掉的授權不拿 token、不裝金鑰；拿到 token 後 15 秒內沒完成就失敗。
 */
const dirOf = (n: number) => `https://superbox6.aivod.com.tw/backend/_hls/1800000000/sh/uid${n}/sig/dash-hd/a.mp4/`
const mpd = (n: number) => `${dirOf(n)}manifest.mpd`
const manifestResponse = (n: number, token: string) =>
  rememberKeyToken({ uri: mpd(n) }, null, { url: mpd(n), headers: { 'x-hls-key-token': token } })
/** 讓已排入的 promise 都跑完 */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

let updateResult: () => Promise<void> = async () => {}
/** true 時 generateRequest 不自動送出 message，由測試自己送 */
let holdMessage = false

class FakeSession extends EventTarget {
  /** 讓 closed 完成；測試直接呼叫時代表 CDM 自己關掉 session（例如解密模組當掉） */
  shut: () => void = () => {}
  closed = new Promise<void>((resolve) => { this.shut = resolve })
  generateRequest = vi.fn(async () => {
    if (!holdMessage) queueMicrotask(() => this.dispatchEvent(new Event('message')))
  })

  update = vi.fn((_license: Uint8Array) => updateResult())
  close = vi.fn(async () => { this.shut() })
}

const license = (kid: string) => JSON.stringify({ keys: [{ kty: 'oct', kid, k: 'a2V5' }], type: 'temporary' })

describe('clearKey', () => {
  let sessions: FakeSession[]
  let requestAccess: ReturnType<typeof vi.fn>
  let fetchMock: ReturnType<typeof vi.fn>
  let video: { setMediaKeys: ReturnType<typeof vi.fn> }

  beforeEach(() => {
    resetKeyTokens()
    updateResult = async () => {}
    holdMessage = false
    sessions = []
    const mediaKeys = {
      createSession: vi.fn(() => {
        const s = new FakeSession()
        sessions.push(s)
        return s
      })
    }
    requestAccess = vi.fn(async () => ({ createMediaKeys: async () => mediaKeys }))
    vi.stubGlobal('navigator', { ...navigator, requestMediaKeySystemAccess: requestAccess })
    fetchMock = vi.fn(async () => new Response(license('S0lE'), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    video = { setMediaKeys: vi.fn(async () => {}) }
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('向瀏覽器要 ClearKey，MediaKeys 掛在這個 video 上', async () => {
    manifestResponse(1, 'tok1')
    await createClearKey(video as unknown as HTMLVideoElement).setLink(mpd(1))
    expect(requestAccess.mock.calls[0]![0]).toBe('org.w3.clearkey')
    expect(video.setMediaKeys).toHaveBeenCalledTimes(1)
  })

  it('授權請求打同目錄的 clearkey.json，帶清單回應給的 token', async () => {
    manifestResponse(1, 'tok1')
    await createClearKey(video as unknown as HTMLVideoElement).setLink(mpd(1))
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe(`${dirOf(1)}clearkey.json`)
    expect(new Headers(init.headers).get('X-HLS-Key-Token')).toBe('tok1')
    expect(init.credentials).toBe('same-origin')
  })

  it('清單回應還沒到時先等，到了才要授權', async () => {
    const ck = createClearKey(video as unknown as HTMLVideoElement)
    const done = ck.setLink(mpd(1))
    await Promise.resolve()
    expect(fetchMock).not.toHaveBeenCalled()
    manifestResponse(1, 'late')
    await done
    expect(new Headers(fetchMock.mock.calls[0]![1].headers).get('X-HLS-Key-Token')).toBe('late')
  })

  it('用授權裡的 kid 以 keyids 開 session，CDM 要求時交出整份授權', async () => {
    manifestResponse(1, 'tok1')
    await createClearKey(video as unknown as HTMLVideoElement).setLink(mpd(1))
    const [initDataType, initData] = sessions[0]!.generateRequest.mock.calls[0]!
    expect(initDataType).toBe('keyids')
    expect(JSON.parse(new TextDecoder().decode(initData))).toEqual({ kids: ['S0lE'] })
    const given = sessions[0]!.update.mock.calls[0]![0] as Uint8Array
    expect(JSON.parse(new TextDecoder().decode(given))).toEqual(JSON.parse(license('S0lE')))
  })

  it('換連結：沿用同一個 MediaKeys，關掉上一個 session，用新連結的 token', async () => {
    const ck = createClearKey(video as unknown as HTMLVideoElement)
    manifestResponse(1, 'tok1')
    await ck.setLink(mpd(1))
    manifestResponse(2, 'tok2')
    await ck.setLink(mpd(2))
    expect(video.setMediaKeys).toHaveBeenCalledTimes(1)
    expect(sessions).toHaveLength(2)
    expect(sessions[0]!.close).toHaveBeenCalled()
    expect(sessions[1]!.close).not.toHaveBeenCalled()
    expect(new Headers(fetchMock.mock.calls[1]![1].headers).get('X-HLS-Key-Token')).toBe('tok2')
  })

  it('同一條連結再授權一次（例如網路重試）：已授權就沿用，不再要授權也不關 session', async () => {
    const ck = createClearKey(video as unknown as HTMLVideoElement)
    manifestResponse(1, 'tok1')
    await ck.setLink(mpd(1))
    manifestResponse(1, 'tok2')
    await ck.setLink(mpd(1))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(sessions).toHaveLength(1)
    expect(sessions[0]!.close).not.toHaveBeenCalled()
  })

  it('CDM 自己關掉已授權的 session 後，同一條連結再授權時重新要授權', async () => {
    const ck = createClearKey(video as unknown as HTMLVideoElement)
    manifestResponse(1, 'tok1')
    await ck.setLink(mpd(1))
    sessions[0]!.shut()
    await flush()
    manifestResponse(1, 'tok2')
    await ck.setLink(mpd(1))
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(new Headers(fetchMock.mock.calls[1]![1].headers).get('X-HLS-Key-Token')).toBe('tok2')
    expect(sessions).toHaveLength(2)
  })

  it('換連結時關掉的舊 session 不影響新連結：同一條新連結再授權時沿用', async () => {
    const ck = createClearKey(video as unknown as HTMLVideoElement)
    manifestResponse(1, 'tok1')
    await ck.setLink(mpd(1))
    manifestResponse(2, 'tok2')
    await ck.setLink(mpd(2))
    await flush()
    await ck.setLink(mpd(2))
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(sessions).toHaveLength(2)
  })

  it('第一次授權失敗後重試同一條連結：用下一次清單回應的 token 再要一次', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 403 }))
    const ck = createClearKey(video as unknown as HTMLVideoElement)
    manifestResponse(1, 'tok1')
    await expect(ck.setLink(mpd(1))).rejects.toThrow()
    const again = ck.setLink(mpd(1))
    manifestResponse(1, 'tok2')
    await again
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(new Headers(fetchMock.mock.calls[1]![1].headers).get('X-HLS-Key-Token')).toBe('tok2')
    expect(sessions).toHaveLength(1)
  })

  it('前一次還在等清單回應時重試：下一個 token 給這一次，不白白用掉', async () => {
    const ck = createClearKey(video as unknown as HTMLVideoElement)
    const first = ck.setLink(mpd(1))
    const again = ck.setLink(mpd(1))
    manifestResponse(1, 'tok2')
    await again
    await expect(first).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(new Headers(fetchMock.mock.calls[0]![1].headers).get('X-HLS-Key-Token')).toBe('tok2')
    expect(sessions).toHaveLength(1)
  })

  it('授權被拒時 setLink 失敗，不開 session', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 403 }))
    manifestResponse(1, 'tok1')
    await expect(createClearKey(video as unknown as HTMLVideoElement).setLink(mpd(1))).rejects.toThrow()
    expect(sessions).toHaveLength(0)
  })

  it('授權沒有金鑰時 setLink 失敗', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"keys":[]}', { status: 200 }))
    manifestResponse(1, 'tok1')
    await expect(createClearKey(video as unknown as HTMLVideoElement).setLink(mpd(1))).rejects.toThrow()
  })

  it('CDM 不接受授權時 setLink 失敗', async () => {
    updateResult = async () => { throw new Error('bad license') }
    manifestResponse(1, 'tok1')
    await expect(createClearKey(video as unknown as HTMLVideoElement).setLink(mpd(1))).rejects.toThrow('bad license')
  })

  it('瀏覽器沒有 EME 時 setLink 失敗，建立時不丟例外', async () => {
    vi.stubGlobal('navigator', { ...navigator, requestMediaKeySystemAccess: undefined })
    manifestResponse(1, 'tok1')
    const ck = createClearKey(video as unknown as HTMLVideoElement)
    await expect(ck.setLink(mpd(1))).rejects.toThrow()
  })

  it('等不到清單回應時逾時失敗', async () => {
    vi.useFakeTimers()
    const done = createClearKey(video as unknown as HTMLVideoElement).setLink(mpd(1))
    const check = expect(done).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(31_000)
    await check
  })

  it('拿到 token 後授權請求 15 秒沒回應就失敗', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementationOnce(() => new Promise(() => {}))
    manifestResponse(1, 'tok1')
    const done = createClearKey(video as unknown as HTMLVideoElement).setLink(mpd(1))
    let settled = false
    void done.then(() => { settled = true }, () => { settled = true })
    const check = expect(done).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(14_000)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(settled).toBe(true)
    await check
  })

  it('CDM 15 秒沒收下授權就失敗，並關掉那個 session', async () => {
    vi.useFakeTimers()
    updateResult = () => new Promise(() => {})
    manifestResponse(1, 'tok1')
    const done = createClearKey(video as unknown as HTMLVideoElement).setLink(mpd(1))
    let settled = false
    void done.then(() => { settled = true }, () => { settled = true })
    const check = expect(done).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(14_000)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(settled).toBe(true)
    await check
    expect(sessions[0]!.close).toHaveBeenCalled()
  })

  it('被下一條連結取代的授權不報錯，也不開 session', async () => {
    const ck = createClearKey(video as unknown as HTMLVideoElement)
    const first = ck.setLink(mpd(1))
    manifestResponse(2, 'tok2')
    await ck.setLink(mpd(2))
    manifestResponse(1, 'tok1')
    await expect(first).resolves.toBeUndefined()
    expect(sessions).toHaveLength(1)
  })

  it('被取代的授權不會裝上金鑰：CDM 在取代之後才要授權時不交出，並關掉那個 session', async () => {
    holdMessage = true
    const ck = createClearKey(video as unknown as HTMLVideoElement)
    manifestResponse(1, 'tok1')
    const first = ck.setLink(mpd(1))
    await vi.waitFor(() => expect(sessions).toHaveLength(1))
    holdMessage = false
    manifestResponse(2, 'tok2')
    const second = ck.setLink(mpd(2))
    sessions[0]!.dispatchEvent(new Event('message'))
    await second
    await expect(first).resolves.toBeUndefined()
    expect(sessions[0]!.update).not.toHaveBeenCalled()
    expect(sessions[0]!.close).toHaveBeenCalled()
  })

  it('close 關掉 session，之後才到的授權不再開 session', async () => {
    const ck = createClearKey(video as unknown as HTMLVideoElement)
    manifestResponse(1, 'tok1')
    await ck.setLink(mpd(1))
    const pending = ck.setLink(mpd(2))
    ck.close()
    expect(sessions[0]!.close).toHaveBeenCalled()
    manifestResponse(2, 'tok2')
    await expect(pending).resolves.toBeUndefined()
    expect(sessions).toHaveLength(1)
  })

  it('關掉後還在等的授權不會拿走 token：之後同一條連結的新授權拿得到', async () => {
    const old = createClearKey(video as unknown as HTMLVideoElement)
    const pending = old.setLink(mpd(1))
    await flush()
    old.close()
    manifestResponse(1, 'tok1')
    await expect(pending).resolves.toBeUndefined()
    const fresh = createClearKey(video as unknown as HTMLVideoElement).setLink(mpd(1))
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await fresh
    expect(new Headers(fetchMock.mock.calls[0]![1].headers).get('X-HLS-Key-Token')).toBe('tok1')
  })
})

describe('clearKeySupported', () => {
  const load = async () => (await import('~/utils/clearKey')).clearKeySupported

  beforeEach(() => vi.resetModules())
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('瀏覽器一直不回答時，3 秒後當成不支援，不擋住取連結', async () => {
    vi.stubGlobal('navigator', { ...navigator, requestMediaKeySystemAccess: vi.fn(() => new Promise(() => {})) })
    const clearKeySupported = await load()
    vi.useFakeTimers()
    let answer: boolean | undefined
    void clearKeySupported().then((v) => { answer = v })
    await vi.advanceTimersByTimeAsync(2_900)
    expect(answer).toBeUndefined()
    await vi.advanceTimersByTimeAsync(200)
    expect(answer).toBe(false)
  })

  it('第一次還在等瀏覽器回答時又問一次：兩次都在第一次問滿 3 秒時當成不能播', async () => {
    vi.stubGlobal('navigator', { ...navigator, requestMediaKeySystemAccess: vi.fn(() => new Promise(() => {})) })
    const clearKeySupported = await load()
    vi.useFakeTimers()
    const first = clearKeySupported()
    await vi.advanceTimersByTimeAsync(2_900)
    let second: boolean | undefined
    void clearKeySupported().then((v) => { second = v })
    await vi.advanceTimersByTimeAsync(100)
    await expect(first).resolves.toBe(false)
    expect(second).toBe(false)
  })

  it('逾時一次之後，瀏覽器還沒回答前，之後的呼叫立刻當成不能播', async () => {
    vi.stubGlobal('navigator', { ...navigator, requestMediaKeySystemAccess: vi.fn(() => new Promise(() => {})) })
    const clearKeySupported = await load()
    vi.useFakeTimers()
    const first = clearKeySupported()
    await vi.advanceTimersByTimeAsync(3_000)
    await expect(first).resolves.toBe(false)
    let answer: boolean | undefined
    void clearKeySupported().then((v) => { answer = v })
    await vi.advanceTimersByTimeAsync(0)
    expect(answer).toBe(false)
  })

  it('逾時之後瀏覽器才回答：下一次照實回答', async () => {
    let grant: (access: unknown) => void = () => {}
    vi.stubGlobal('navigator', {
      ...navigator,
      requestMediaKeySystemAccess: vi.fn(() => new Promise((resolve) => { grant = resolve }))
    })
    const clearKeySupported = await load()
    vi.useFakeTimers()
    const first = clearKeySupported()
    await vi.advanceTimersByTimeAsync(3_000)
    await expect(first).resolves.toBe(false)
    grant({})
    await vi.advanceTimersByTimeAsync(0)
    await expect(clearKeySupported()).resolves.toBe(true)
  })

  it('瀏覽器給 ClearKey 時為 true，同一頁只問一次', async () => {
    const requestAccess = vi.fn(async () => ({}))
    vi.stubGlobal('navigator', { ...navigator, requestMediaKeySystemAccess: requestAccess })
    const clearKeySupported = await load()
    await expect(clearKeySupported()).resolves.toBe(true)
    await expect(clearKeySupported()).resolves.toBe(true)
    expect(requestAccess).toHaveBeenCalledTimes(1)
    expect(requestAccess.mock.calls[0]![0]).toBe('org.w3.clearkey')
  })

  it('瀏覽器拒絕時為 false', async () => {
    vi.stubGlobal('navigator', { ...navigator, requestMediaKeySystemAccess: vi.fn(async () => { throw new Error('NotSupportedError') }) })
    await expect((await load())()).resolves.toBe(false)
  })

  it('沒有 EME 時為 false', async () => {
    vi.stubGlobal('navigator', { ...navigator, requestMediaKeySystemAccess: undefined })
    await expect((await load())()).resolves.toBe(false)
  })
})
