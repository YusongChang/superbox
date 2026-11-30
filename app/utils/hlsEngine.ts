import videojs from 'video.js'
import { sourceFor, type StreamKind } from '~/utils/streamSource'

// Mac 的 Safari 字串有 Safari 自己的 Version/，Chrome、Edge、Firefox、Opera 和內嵌 WebKit 的 App 都沒有。
// iPad 預設、開了「要求桌面版網站」的 iPhone 也送這個字串。
const isDesktopSafari = (userAgent: string): boolean => /Macintosh/.test(userAgent) && /Version\/[\d.]+.*Safari\//.test(userAgent)

// 用瀏覽器自己的播放器播 HLS 的裝置，拿的是只驗 cookie 的 ios 連結。
// iPhone、iPad 和後端 deploy/hls/hls_link.php 的 hls_device() 條件相同，伺服器看字串就給 ios 連結。
// Mac 的 Safari 由 hlsEngine() 帶 hls=native，伺服器開了 HLS_OTHER 才給 ios 連結，沒開就是 mp4。
// Mac 的 Safari 走 MSE 時，2026-11-05 在第 8 站實測畫面會停住，所以改用它自己的播放器。
export const usesNativeHls = (userAgent: string): boolean => /iPhone|iPad/.test(userAgent) || isDesktopSafari(userAgent)

// 播放器的 VHS 設定，hlsEngine() 也拿同一份去問 VHS
export const vhsOptions = (userAgent: string) => ({
  // VHS 預設讓所有 Safari 都走原生播放器，其他裝置的連結要帶 token，只有 VHS 帶得了，所以明確指定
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
