import videojs from 'video.js'
import { sourceFor, type StreamKind } from '~/utils/streamSource'

// 和後端 deploy/hls/hls_link.php 的 hls_device() 認 iPhone、iPad 的條件相同：這些裝置一律拿只驗 cookie 的 ios 連結，所以照它們的預設用原生播放器
export const usesNativeHls = (userAgent: string): boolean => /iPhone|iPad/.test(userAgent)

// 播放器的 VHS 設定，hlsEngine() 也拿同一份去問 VHS
export const vhsOptions = (userAgent: string) => ({
  // VHS 預設讓 Safari 也走原生播放器，原生播放器的金鑰請求帶不了 token，所以明確指定
  overrideNative: !usesNativeHls(userAgent),
  cacheEncryptionKeys: true // 不設的話 VHS 每抓一段就重抓一次金鑰
})

export type HlsEngine = 'mse' | 'native'

type VhsSourceHandler = {
  canHandleSource: (source: { src: string, type: string }, options: { vhs: ReturnType<typeof vhsOptions> }) => string | boolean
}

// 取連結時帶給伺服器（hls=mse 或 hls=native），Windows、iPhone 與 iPad 以外的裝置靠它決定拿哪一種切片：
// mse 的金鑰由 VHS 取，帶得了 token；native 是瀏覽器自己的播放器，只能播只驗 cookie 的 ios 連結。
// 要問播放器會用的 VHS，只看字串分不出開了「要求桌面版網站」的 iPhone：它送 Mac 的字串，卻沒有 MediaSource，VHS 接不下來。
// 兩種都播不了時回 null，伺服器照舊給 mp4。
// 伺服器端渲染時也回 null：這樣伺服器的打包會把 video.js 整個拿掉，和播放器只在瀏覽器端用它一樣。
export const hlsEngine = (userAgent?: string): HlsEngine | null => {
  if (import.meta.server) return null
  const hls = sourceFor('/index.m3u8')
  const { VhsSourceHandler } = videojs as unknown as { VhsSourceHandler: VhsSourceHandler }
  if (VhsSourceHandler.canHandleSource(hls, { vhs: vhsOptions(userAgent ?? navigator.userAgent) })) return 'mse'
  return document.createElement('video').canPlayType(hls.type) ? 'native' : null
}

// VHS 在 Safari 走 MSE 播 HLS 時不設 <video> 的 src，改加 blob 與清單網址兩個 <source>，換來源時也不移除（http-streaming 的 VhsHandler.src）
export const vhsFeedsSourceElements = (
  browser: { IS_ANY_SAFARI: boolean, IS_IOS: boolean },
  userAgent: string,
  kind: StreamKind
): boolean => kind === 'hls' && !usesNativeHls(userAgent) && (browser.IS_ANY_SAFARI || browser.IS_IOS)
