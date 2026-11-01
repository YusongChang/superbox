/**
 * 播放連結的效期判斷。
 * 各站效期不同（第 9 站 6 小時，其他站 2 小時），所以到期時間一律從網址讀，不寫死。
 */

/** 到期前多久換新。換一次只多一次短暫緩衝，提早換可以多留時間給後端異常時重試。 */
export const REFRESH_BEFORE_EXPIRY_MS = 5 * 60 * 1000

/**
 * 閒置（暫停或還沒開始播放）多久要換新。
 * 其他站的 PHP session 閒置 1 小時就會被清掉，網址上看不出來，連結沒到期也可能已經失效。
 * 暫停前瀏覽器可能已有一段時間沒發請求，所以取 30 分鐘留足餘裕。
 */
export const MAX_IDLE_MS = 30 * 60 * 1000

/** 出錯時換連結的最短間隔。同一處壞掉的影片換了連結還是會出錯，不能一直取連結（會打到 ERP）。 */
export const ERROR_REFRESH_INTERVAL_MS = 10 * 60 * 1000

/** 定時檢查連結的間隔，也是取不到新連結時的重試間隔。 */
export const LINK_CHECK_INTERVAL_MS = 30 * 1000

/**
 * 算出連結在裝置時鐘上的到期時間（毫秒）。
 * exp 是伺服器時鐘，用同一個回應的 Date 標頭校正，裝置時間不準也不會誤判。
 * 回傳 null 代表不知道到期時間，呼叫端不該依到期時間換新：
 * 網址沒有 exp，或剛拿到就已進入換新期（效期太短或時鐘不可信），照算會不斷重取。
 */
export function playLinkExpiresAt(
  url: string,
  serverDate: string | undefined,
  now: number,
): number | null {
  const exp = url.match(/[?&]exp=(\d+)/) ?? url.match(/\/_hls\/(\d+)\//)
  if (!exp) return null

  const serverNow = serverDate ? Date.parse(serverDate) : NaN
  const clockOffset = Number.isNaN(serverNow) ? 0 : serverNow - now
  const expiresAt = Number(exp[1]) * 1000 - clockOffset

  return expiresAt - now > REFRESH_BEFORE_EXPIRY_MS ? expiresAt : null
}

/** 這條連結是否該換新。idleSince 為 null 代表正在播放。 */
export function isPlayLinkStale(link: {
  expiresAt: number | null
  idleSince: number | null
  now: number
}): boolean {
  const { expiresAt, idleSince, now } = link
  if (expiresAt !== null && now >= expiresAt - REFRESH_BEFORE_EXPIRY_MS) return true
  return idleSince !== null && now - idleSince >= MAX_IDLE_MS
}
