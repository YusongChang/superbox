/**
 * 金鑰的一次性 token。
 * OpenResty 回應切片清單時，在 X-HLS-Key-Token 標頭給一個只能用一次的 token，
 * 金鑰請求要帶著它才拿得到金鑰。照抄 cookie 的下載工具沒有這個 token，
 * 重播播放器的金鑰請求也會被拒絕。
 * VHS 的 onResponse 記下每個播放目錄的 token，onRequest 把它放進同一目錄的金鑰請求。
 */
export const KEY_TOKEN_HEADER = 'X-HLS-Key-Token'
const RESPONSE_HEADER = 'x-hls-key-token'
const MANIFEST = '/index.m3u8'
const KEY = '/encryption.key'

type RequestOptions = { uri?: string, headers?: Record<string, string> }
type Response = { url?: string, headers?: Record<string, string> }
type Vhs = { xhr?: { onRequest?: (cb: (o: RequestOptions) => RequestOptions) => void, onResponse?: (cb: (r: RequestOptions, e: unknown, res: Response) => void) => void } }

/** 播放目錄（網址去掉最後一段）對應的最新 token */
const tokens = new Map<string, string>()
const installed = new WeakSet<object>()

const dirOf = (uri: string) => uri.slice(0, uri.lastIndexOf('/') + 1)

export const rememberKeyToken = (request: RequestOptions, error: unknown, response: Response) => {
  if (error) return
  const uri = response?.url || request?.uri
  if (!uri || !uri.endsWith(MANIFEST)) return
  const token = response?.headers?.[RESPONSE_HEADER]
  if (!token) return
  tokens.set(dirOf(uri), token)
}

export const attachKeyToken = (options: RequestOptions) => {
  const uri = options?.uri
  if (!uri || !uri.endsWith(KEY)) return options
  const token = tokens.get(dirOf(uri))
  if (!token) return options
  return { ...options, headers: { ...(options.headers || {}), [KEY_TOKEN_HEADER]: token } }
}

/** 在 videojs.Vhs 上掛一次 hook；同一個 Vhs 重複呼叫不再掛 */
export const installKeyTokenHooks = (vhs: Vhs | undefined) => {
  const xhr = vhs?.xhr
  if (!vhs || !xhr?.onRequest || !xhr.onResponse || installed.has(vhs)) return
  xhr.onRequest(attachKeyToken)
  xhr.onResponse(rememberKeyToken)
  installed.add(vhs)
}

export const resetKeyTokens = () => tokens.clear()
