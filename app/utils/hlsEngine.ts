// 和後端 deploy/hls/hls_link.php 的 hls_device() 同一個條件：只有這些裝置拿只驗 cookie 的 ios 連結，其他裝置的金鑰要帶 token，只能走 MSE
export const usesNativeHls = (userAgent: string): boolean => /iPhone|iPad/.test(userAgent)
