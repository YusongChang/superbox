/**
 * 浮水印防竄改偵測（純函式，無 Vue / Nuxt 依賴）
 */

export type WatermarkTamperReason =
  | 'missing'
  | 'hidden'
  | 'text'
  | 'color'
  | 'fill'
  | 'too-small'
  | 'clipped'
  | 'filtered'
  | 'position'
  | 'out-of-bounds'
  | 'stalled'

export interface WatermarkExpectation {
  /** 初始化時的浮水印文字快照 */
  text: string
  /** 去除空白後的合法顏色字串，例如 'rgba(255,255,255,0.38)' */
  allowedColors: string[]
}

export type WatermarkPhase = 'visible' | 'hidden' | 'uncertain'

/** 檢查浮水印節點；正常回傳 null。容器尺寸為 0 時回傳 null（尚未排版完成）。 */
export function inspectWatermark(
  _node: HTMLElement | null,
  _container: HTMLElement,
  _expected: WatermarkExpectation,
): WatermarkTamperReason | null {
  throw new Error('not implemented')
}

/**
 * 依獨立時程判斷此刻浮水印「應該」顯示，不讀取任何 Vue 狀態。
 * 週期：顯示 showMs → 隱藏 hideMs → 重複。距離任一切換點小於 graceMs 時回傳 'uncertain'。
 */
export function expectedWatermarkState(
  _startedAt: number,
  _now: number,
  _showMs: number,
  _hideMs: number,
  _graceMs: number,
): WatermarkPhase {
  throw new Error('not implemented')
}
