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

const MIN_FONT_SIZE_PX = 10
const MIN_RENDER_WIDTH_PX = 20
const MIN_RENDER_HEIGHT_PX = 8
const BOUNDS_TOLERANCE_PX = 20

const normalizeColor = (value: string) => value.replace(/\s/g, '').toLowerCase()

/** 檢查浮水印節點；正常回傳 null。容器尺寸為 0 時回傳 null（尚未排版完成）。 */
export function inspectWatermark(
  node: HTMLElement | null,
  container: HTMLElement,
  expected: WatermarkExpectation,
): WatermarkTamperReason | null {
  // 1. 節點存在且位於容器內
  if (!node || !node.isConnected || !container.contains(node)) return 'missing'

  // 容器尚未排版完成時不判定
  const containerRect = container.getBoundingClientRect()
  if (containerRect.width === 0 || containerRect.height === 0) return null

  // 2. 自身與祖先（直到容器，含容器）皆不可被隱藏
  for (let el: HTMLElement | null = node; el; el = el.parentElement) {
    const s = window.getComputedStyle(el)
    if (
      s.display === 'none' ||
      s.visibility === 'hidden' ||
      s.visibility === 'collapse' ||
      parseFloat(s.opacity) < 0.1
    ) {
      return 'hidden'
    }
    if (el === container) break
  }

  const style = window.getComputedStyle(node)

  // 3. 定位與圖層
  if (style.position !== 'absolute' || parseInt(style.zIndex, 10) < 0) return 'position'

  // 4. 文字內容
  if ((node.textContent ?? '').trim() !== expected.text.trim()) return 'text'

  // 5. 顏色
  const color = normalizeColor(style.color)
  if (!expected.allowedColors.map(normalizeColor).includes(color)) return 'color'

  // 6. 文字填色（-webkit-text-fill-color 可在不改 color 的情況下讓文字透明）
  const fill = normalizeColor(style.getPropertyValue('-webkit-text-fill-color') || '')
  if (fill && fill !== color && fill !== 'currentcolor') return 'fill'

  // 7. 裁切與濾鏡
  if (style.clipPath && style.clipPath !== 'none') return 'clipped'
  if (style.filter && style.filter !== 'none') return 'filtered'

  // 8. 尺寸（font-size、transform: scale、width: 0 等）
  const fontSize = parseFloat(style.fontSize)
  if (!Number.isNaN(fontSize) && fontSize < MIN_FONT_SIZE_PX) return 'too-small'
  const rect = node.getBoundingClientRect()
  if (rect.width < MIN_RENDER_WIDTH_PX || rect.height < MIN_RENDER_HEIGHT_PX) return 'too-small'

  // 9. 邊界
  if (
    rect.top < containerRect.top - BOUNDS_TOLERANCE_PX ||
    rect.left < containerRect.left - BOUNDS_TOLERANCE_PX ||
    rect.bottom > containerRect.bottom + BOUNDS_TOLERANCE_PX ||
    rect.right > containerRect.right + BOUNDS_TOLERANCE_PX
  ) {
    return 'out-of-bounds'
  }

  return null
}

/**
 * 依獨立時程判斷此刻浮水印「應該」顯示，不讀取任何 Vue 狀態。
 * 週期：顯示 showMs → 隱藏 hideMs → 重複。距離任一切換點小於 graceMs 時回傳 'uncertain'。
 */
export function expectedWatermarkState(
  startedAt: number,
  now: number,
  showMs: number,
  hideMs: number,
  graceMs: number,
): WatermarkPhase {
  const elapsed = now - startedAt
  if (elapsed < 0) return 'uncertain'
  const period = showMs + hideMs
  const t = elapsed % period
  // 距離最近切換點（週期起點 0 / period，與顯示結束點 showMs）的時間
  const distance = Math.min(t, Math.abs(t - showMs), period - t)
  if (distance < graceMs) return 'uncertain'
  return t < showMs ? 'visible' : 'hidden'
}
