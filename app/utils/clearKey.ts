import { KEY_TOKEN_HEADER, manifestDir, takeKeyToken } from '~/utils/hlsKeyToken'

/**
 * DASH 的 ClearKey 授權。
 * 段落以 CENC 加密，解密在瀏覽器的解密模組裡，頁面與擴充功能只拿得到密文。
 * 每個 <video> 只建一次 MediaKeys（換掉已播放中元素的 MediaKeys 會被瀏覽器拒絕）；每條連結：
 * 等清單回應給的一次性 token → 向同目錄的 clearkey.json 要授權（同源，帶 hls_key cookie）→
 * 用授權裡的 kid 以 keyids 開 session → CDM 要求時把授權交給它。新的 session 好了才關掉上一個。
 * 同一條連結已授權就沿用：網路重試時 CDM 裡已有金鑰，再要一次只會用掉 token。
 * 換連結或 close 會中止還沒完成的授權，中止的授權不再拿 token，也不把授權交給 CDM。
 * 拿到 token 後 LICENSE_TIMEOUT_MS 內沒完成就失敗，交給播放器的重試。
 */
const CLEARKEY = 'org.w3.clearkey'
const CONFIG: MediaKeySystemConfiguration[] = [{
  initDataTypes: ['keyids'],
  videoCapabilities: [
    { contentType: 'video/mp4; codecs="avc1.640028"' },
    { contentType: 'video/mp4; codecs="avc1.64001F"' },
    { contentType: 'video/mp4; codecs="avc1.42E01E"' }
  ],
  audioCapabilities: [{ contentType: 'audio/mp4; codecs="mp4a.40.2"' }]
}]
const LICENSE_TIMEOUT_MS = 15_000
const SUPPORT_TIMEOUT_MS = 3_000

export type ClearKey = {
  /** 授權這條連結；被下一次呼叫或 close 取代時直接結束，不報錯 */
  setLink: (manifestUrl: string) => Promise<void>
  close: () => void
}

/** 換連結或 close 中止授權時的原因；setLink 遇到它不報錯 */
class Superseded extends Error {}

const requestAccess = () => navigator.requestMediaKeySystemAccess(CLEARKEY, CONFIG)

let support: Promise<boolean> | null = null
let deadline: Promise<boolean> | null = null
/**
 * 瀏覽器能不能播 ClearKey 加密的 DASH；同一頁只問一次。
 * 取連結要等這個答案，所以從第一次問起 SUPPORT_TIMEOUT_MS 內瀏覽器沒回答就當成不能播，
 * 之後在它回答前都立刻這樣回答；它回答了再照實回答。
 */
export const clearKeySupported = (): Promise<boolean> => {
  support ??= Promise.resolve().then(requestAccess).then(() => true, () => false)
  deadline ??= new Promise((resolve) => setTimeout(resolve, SUPPORT_TIMEOUT_MS, false))
  // 兩者都已有結果時 race 取先列的，所以瀏覽器回答之後一律照實回答
  return Promise.race([support, deadline])
}

/** 一條連結的授權：中止它的 controller、結果、是否失敗 */
type Attempt = { dir: string, ctl: AbortController, done: Promise<void>, failed: boolean }

export const createClearKey = (video: HTMLVideoElement): ClearKey => {
  // 瀏覽器沒有 EME 時不在這裡丟例外，讓每次授權失敗，交給播放器的重試與換畫質
  const mediaKeys = Promise.resolve()
    .then(requestAccess)
    .then((access) => access.createMediaKeys())
    .then(async (keys) => {
      await video.setMediaKeys(keys)
      return keys
    })
  mediaKeys.catch(() => {})
  let attempt: Attempt | null = null
  let session: MediaKeySession | null = null

  const license = async (manifestUrl: string, ctl: AbortController): Promise<MediaKeySession> => {
    const { signal } = ctl
    // 每一步在中止時（換連結、close、逾時）以中止原因結束
    const aborted = new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
    aborted.catch(() => {})
    const step = <T>(p: Promise<T>) => Promise.race([p, aborted])

    const keys = await step(mediaKeys)
    const token = await step(takeKeyToken(manifestUrl, undefined, signal))
    const timer = setTimeout(() => ctl.abort(new Error('ClearKey 授權逾時')), LICENSE_TIMEOUT_MS)
    try {
      const res = await step(fetch(`${manifestDir(manifestUrl)}clearkey.json`, {
        headers: { [KEY_TOKEN_HEADER]: token },
        credentials: 'same-origin',
        cache: 'no-store',
        signal
      }))
      if (!res.ok) throw new Error(`ClearKey 授權回應 ${res.status}`)
      const body = new Uint8Array(await step(res.arrayBuffer()))
      const kid: unknown = JSON.parse(new TextDecoder().decode(body))?.keys?.[0]?.kid
      if (typeof kid !== 'string') throw new Error('ClearKey 授權沒有金鑰')

      const s = keys.createSession('temporary')
      try {
        const updated = new Promise<void>((resolve, reject) => {
          s.addEventListener('message', () => {
            if (!signal.aborted) s.update(body).then(resolve, reject)
          }, { once: true })
        })
        updated.catch(() => {})
        await step(s.generateRequest('keyids', new TextEncoder().encode(JSON.stringify({ kids: [kid] }))))
        await step(updated)
        return s
      } catch (err) {
        s.close().catch(() => {})
        throw err
      }
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    setLink(manifestUrl) {
      const dir = manifestDir(manifestUrl)
      if (attempt?.dir === dir && !attempt.failed) return attempt.done
      attempt?.ctl.abort(new Superseded())
      const ctl = new AbortController()
      const mine: Attempt = { dir, ctl, failed: false, done: Promise.resolve() }
      mine.done = license(manifestUrl, ctl).then(
        (s) => {
          // 授權剛完成時正好換連結或 close
          if (ctl.signal.aborted) {
            s.close().catch(() => {})
            return
          }
          session?.close().catch(() => {})
          session = s
          // CDM 自己關掉 session 時金鑰也沒了，同一條連結下次要重新授權
          void s.closed.then(() => {
            if (session !== s) return
            session = null
            mine.failed = true
          })
        },
        (err: unknown) => {
          mine.failed = true
          if (ctl.signal.reason instanceof Superseded) return
          throw err
        }
      )
      attempt = mine
      return mine.done
    },
    close() {
      attempt?.ctl.abort(new Superseded())
      attempt = null
      session?.close().catch(() => {})
      session = null
    }
  }
}
