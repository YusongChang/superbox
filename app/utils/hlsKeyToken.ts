/**
 * 金鑰的一次性 token。
 * OpenResty 回應切片清單（HLS 的 index.m3u8、DASH 的 manifest.mpd）時，在 X-HLS-Key-Token 標頭給一個只能用一次的 token，
 * 金鑰與授權請求要帶著它才拿得到金鑰。照抄 cookie 的下載工具沒有這個 token，
 * 重播播放器的金鑰請求也會被拒絕。
 * VHS 的 onResponse 記下每個播放目錄的 token。HLS 由 onRequest 把它放進同一目錄的金鑰請求；
 * DASH 由 ClearKey 授權用 takeKeyToken 拿走，用過的不再給，重試時等下一次清單回應。
 * HLS 的金鑰被拒時 VHS 只會一直重試，不會報錯，onResponse 也記下這件事，播放器用 takeKeyRejection 取走。
 */
export const KEY_TOKEN_HEADER = 'X-HLS-Key-Token'
const RESPONSE_HEADER = 'x-hls-key-token'
const MANIFESTS = ['/index.m3u8', '/manifest.mpd']
const KEY = '/encryption.key'
const TOKEN_WAIT_MS = 30_000

type RequestOptions = { uri?: string, headers?: Record<string, string> }
type Response = { url?: string, statusCode?: number, headers?: Record<string, string> }
type Vhs = { xhr?: { onRequest?: (cb: (o: RequestOptions) => RequestOptions) => void, onResponse?: (cb: (r: RequestOptions, e: unknown, res: Response) => void) => void } }
type Entry = { token: string, taken: boolean }
type Waiter = { give: (token: string) => void, fail: (err: Error) => void }

/** 播放目錄（完整網址去掉最後一段）對應的最新 token */
const tokens = new Map<string, Entry>()
/** 每個目錄最多一個還在等 token 的授權請求；同一目錄又有人要時，舊的失敗，下一個 token 給新的 */
const waiters = new Map<string, Waiter>()
const installed = new WeakSet<object>()
/** HLS 的金鑰請求被拒過（token 已用過或不對），還沒被 takeKeyRejection 取走 */
let keyRejected = false

const toUrl = (uri: string) => new URL(uri, globalThis.location?.href ?? 'http://localhost/')

/** 相對路徑與完整網址都換成同一個目錄鍵，查詢字串不算 */
export const manifestDir = (uri: string) => {
  const url = toUrl(uri)
  url.search = ''
  url.hash = ''
  return url.href.slice(0, url.href.lastIndexOf('/') + 1)
}

export const rememberKeyToken = (request: RequestOptions, error: unknown, response: Response) => {
  if (error) return
  const uri = response?.url || request?.uri
  if (!uri) return
  const path = toUrl(uri).pathname
  if (path.endsWith(KEY)) {
    if (response?.statusCode === 403) keyRejected = true
    return
  }
  if (!MANIFESTS.some((name) => path.endsWith(name))) return
  const token = response?.headers?.[RESPONSE_HEADER]
  if (!token) return
  const dir = manifestDir(uri)
  const entry = { token, taken: false }
  tokens.set(dir, entry)
  const waiter = waiters.get(dir)
  if (waiter) {
    entry.taken = true
    waiter.give(token)
  }
}

export const attachKeyToken = (options: RequestOptions) => {
  const uri = options?.uri
  if (!uri || !uri.endsWith(KEY)) return options
  const token = tokens.get(manifestDir(uri))?.token
  if (!token) return options
  return { ...options, headers: { ...(options.headers || {}), [KEY_TOKEN_HEADER]: token } }
}

/**
 * 拿走這條清單還沒用過的 token；沒有就等下一次清單回應。
 * 逾時、被同一目錄較新的請求取代，或 signal 中止（以中止原因）時失敗；失敗的等待不會再拿走 token。
 */
export const takeKeyToken = (manifestUrl: string, timeoutMs = TOKEN_WAIT_MS, signal?: AbortSignal): Promise<string> => {
  if (signal?.aborted) return Promise.reject(signal.reason)
  const dir = manifestDir(manifestUrl)
  const entry = tokens.get(dir)
  if (entry && !entry.taken) {
    entry.taken = true
    return Promise.resolve(entry.token)
  }
  waiters.get(dir)?.fail(new Error('被同一條連結較新的授權請求取代'))
  return new Promise((resolve, reject) => {
    const onAbort = () => waiter.fail(signal?.reason)
    const settle = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      if (waiters.get(dir) === waiter) waiters.delete(dir)
    }
    const waiter: Waiter = {
      give: (token) => { settle(); resolve(token) },
      fail: (err) => { settle(); reject(err) }
    }
    const timer = setTimeout(() => waiter.fail(new Error('等不到清單回應的金鑰 token')), timeoutMs)
    signal?.addEventListener('abort', onAbort, { once: true })
    waiters.set(dir, waiter)
  })
}

/** 在 videojs.Vhs 上掛一次 hook；同一個 Vhs 重複呼叫不再掛 */
export const installKeyTokenHooks = (vhs: Vhs | undefined) => {
  const xhr = vhs?.xhr
  if (!vhs || !xhr?.onRequest || !xhr.onResponse || installed.has(vhs)) return
  xhr.onRequest(attachKeyToken)
  xhr.onResponse(rememberKeyToken)
  installed.add(vhs)
}

/** 上次取走之後，HLS 的金鑰請求有沒有被拒過 */
export const takeKeyRejection = () => {
  const rejected = keyRejected
  keyRejected = false
  return rejected
}

export const resetKeyTokens = () => {
  tokens.clear()
  waiters.clear()
  keyRejected = false
}
