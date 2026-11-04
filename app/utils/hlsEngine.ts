import type { StreamKind } from '~/utils/streamSource'

// 和後端 deploy/hls/hls_link.php 的 hls_device() 同一個條件：只有這些裝置拿只驗 cookie 的 ios 連結，其他裝置的金鑰要帶 token，只能走 MSE
export const usesNativeHls = (userAgent: string): boolean => /iPhone|iPad/.test(userAgent)

// VHS 在 Safari 走 MSE 播 HLS 時不設 <video> 的 src，改加 blob 與清單網址兩個 <source>，換來源時也不移除（http-streaming 的 VhsHandler.src）
export const vhsFeedsSourceElements = (
  browser: { IS_ANY_SAFARI: boolean, IS_IOS: boolean },
  userAgent: string,
  kind: StreamKind
): boolean => kind === 'hls' && !usesNativeHls(userAgent) && (browser.IS_ANY_SAFARI || browser.IS_IOS)
