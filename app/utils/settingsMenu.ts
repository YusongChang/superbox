/** 設定選單頂端與視窗頂端至少保留的距離（px） */
export const SETTINGS_MENU_TOP_GAP = 8

/** 高度上限的最小值（px）：控制列已接近視窗頂端時，至少保留標題列與一個選項 */
export const SETTINGS_MENU_MIN_HEIGHT = 80

/**
 * 設定選單的高度上限：選單底邊到視窗頂端的距離扣掉 SETTINGS_MENU_TOP_GAP，
 * 無條件捨去為整數，且不小於 SETTINGS_MENU_MIN_HEIGHT
 *
 * @param playerBottom 播放器根元素（.video-js）底邊的視窗座標（getBoundingClientRect().bottom）
 * @param menuBottomOffset 選單的 CSS bottom（px），即選單底邊與播放器底邊的距離
 * @returns 高度上限（px）；任一參數不是有限數值時回傳 null（不限制）
 */
export function getSettingsMenuMaxHeight(
  playerBottom: number,
  menuBottomOffset: number,
): number | null {
  if (!Number.isFinite(playerBottom) || !Number.isFinite(menuBottomOffset)) return null
  return Math.max(
    SETTINGS_MENU_MIN_HEIGHT,
    Math.floor(playerBottom - menuBottomOffset - SETTINGS_MENU_TOP_GAP),
  )
}
