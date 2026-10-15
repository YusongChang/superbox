/** 矩形（px 或 %，視函式而定），相對於播放器左上角 */
export interface PictureBox {
  left: number
  top: number
  width: number
  height: number
}

const isPositive = (n: number) => Number.isFinite(n) && n > 0
const round1 = (n: number) => Math.round(n * 10) / 10

/**
 * 影片畫面（object-fit: contain）在播放器內的位置與大小（px，四捨五入到小數一位）
 * 影片原始尺寸不可用時以 16:9 計算；播放器寬或高不是正的有限數值時回傳 null
 *
 * @param playerWidth 播放器寬度（px）
 * @param playerHeight 播放器高度（px）
 * @param videoWidth 影片原始寬度（HTMLVideoElement.videoWidth）
 * @param videoHeight 影片原始高度（HTMLVideoElement.videoHeight）
 */
export function getPictureBox(
  playerWidth: number,
  playerHeight: number,
  videoWidth: number,
  videoHeight: number,
): PictureBox | null {
  if (!isPositive(playerWidth) || !isPositive(playerHeight)) return null
  const ratio = isPositive(videoWidth) && isPositive(videoHeight) ? videoHeight / videoWidth : 9 / 16
  const pictureWidth = Math.min(playerWidth, playerHeight / ratio)
  const pictureHeight = Math.min(playerHeight, playerWidth * ratio)
  return {
    left: round1((playerWidth - pictureWidth) / 2),
    top: round1((playerHeight - pictureHeight) / 2),
    width: round1(pictureWidth),
    height: round1(pictureHeight),
  }
}

/**
 * 把 px 的畫面矩形換成播放器的百分比（四捨五入到小數一位）
 * 播放器寬或高不是正的有限數值、或 box 為 null 時回傳整個播放器 { left: 0, top: 0, width: 100, height: 100 }
 */
export function pictureBoxToPercent(
  box: PictureBox | null,
  playerWidth: number,
  playerHeight: number,
): PictureBox {
  if (!box || !isPositive(playerWidth) || !isPositive(playerHeight)) {
    return { left: 0, top: 0, width: 100, height: 100 }
  }
  return {
    left: round1((box.left / playerWidth) * 100),
    top: round1((box.top / playerHeight) * 100),
    width: round1((box.width / playerWidth) * 100),
    height: round1((box.height / playerHeight) * 100),
  }
}
