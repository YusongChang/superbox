/**
 * 影片畫面底邊到播放器底邊的距離（px），即 object-fit: contain 時下方黑邊的高度
 * 影片原始尺寸不可用（尚未載入中繼資料）時以 16:9 計算
 *
 * @param playerWidth 播放器寬度（px）
 * @param playerHeight 播放器高度（px）
 * @param videoWidth 影片原始寬度（HTMLVideoElement.videoWidth）
 * @param videoHeight 影片原始高度（HTMLVideoElement.videoHeight）
 * @returns 下方黑邊高度（px，四捨五入到小數一位，不小於 0）；播放器尺寸不是正的有限數值時回傳 0
 */
export function getPictureBottomInset(
  playerWidth: number,
  playerHeight: number,
  videoWidth: number,
  videoHeight: number,
): number {
  const isPositive = (n: number) => Number.isFinite(n) && n > 0
  if (!isPositive(playerWidth) || !isPositive(playerHeight)) return 0
  const ratio = isPositive(videoWidth) && isPositive(videoHeight) ? videoHeight / videoWidth : 9 / 16
  const pictureHeight = Math.min(playerHeight, playerWidth * ratio)
  return Math.max(0, Math.round(((playerHeight - pictureHeight) / 2) * 10) / 10)
}
