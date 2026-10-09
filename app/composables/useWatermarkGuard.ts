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
/** 浮水印與容器交集面積需佔浮水印面積的最低比例（避免窄螢幕誤判） */
const MIN_VISIBLE_RATIO = 0.8
/** 自身與祖先的 opacity 下限，低於此值視為隱藏 */
const MIN_OPACITY = 0.5
/** 文字顏色 alpha 下限 */
const MIN_COLOR_ALPHA = 0.2
/** 與允許色比對時每個 RGB 通道可容許的差距（容許 Dark Reader 等外掛小幅調色） */
const COLOR_CHANNEL_TOLERANCE = 48

interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

/** 解析 rgb() / rgba()（逗號、空白、斜線語法皆可）與 transparent；無法解析回傳 null */
const parseColor = (value: string): Rgba | null => {
  const v = value.trim().toLowerCase()
  if (v === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }
  const m = /^rgba?\(([^)]*)\)$/.exec(v)
  if (!m) return null
  const parts = m[1]!
    .split(/[\s,/]+/)
    .filter(Boolean)
  if (parts.length < 3 || parts.length > 4) return null
  const nums = parts.map((p) => (p.endsWith('%') ? parseFloat(p) / 100 : parseFloat(p)))
  if (nums.some((n) => Number.isNaN(n))) return null
  const [r, g, b] = nums as [number, number, number]
  const a = parts.length === 4 ? nums[3]! : 1
  return { r, g, b, a }
}

/** 顏色可解析、alpha 不低於下限，且與任一允許色的每個通道差距皆在容許範圍內 */
const matchesAllowed = (value: string, allowed: string[]): boolean => {
  const c = parseColor(value)
  if (!c || c.a < MIN_COLOR_ALPHA) return false
  return allowed.some((allowedValue) => {
    const t = parseColor(allowedValue)
    if (!t) return false
    return (
      Math.abs(c.r - t.r) <= COLOR_CHANNEL_TOLERANCE &&
      Math.abs(c.g - t.g) <= COLOR_CHANNEL_TOLERANCE &&
      Math.abs(c.b - t.b) <= COLOR_CHANNEL_TOLERANCE
    )
  })
}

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
      parseFloat(s.opacity) < MIN_OPACITY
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

  // 5. 顏色（alpha 過低或偏離所有允許色即判定；容許小幅調色）
  if (!matchesAllowed(style.color, expected.allowedColors)) return 'color'

  // 6. 文字填色（-webkit-text-fill-color 可在不改 color 的情況下讓文字透明）
  const fill = (style.getPropertyValue('-webkit-text-fill-color') || '').trim().toLowerCase()
  if (fill && fill !== 'currentcolor' && !matchesAllowed(fill, expected.allowedColors)) return 'fill'

  // 7. 裁切與濾鏡（clip-path、overflow 非 visible、text-indent 位移皆視為裁切；缺值視為預設）
  if (style.clipPath && style.clipPath !== 'none') return 'clipped'
  const overflows = [style.overflow, style.overflowX, style.overflowY]
  if (overflows.some((o) => o && o !== 'visible')) return 'clipped'
  const textIndent = parseFloat(style.textIndent)
  if (!Number.isNaN(textIndent) && textIndent !== 0) return 'clipped'
  if (style.filter && style.filter !== 'none') return 'filtered'

  // 8. 尺寸（font-size、transform: scale、width: 0 等）
  const fontSize = parseFloat(style.fontSize)
  if (!Number.isNaN(fontSize) && fontSize < MIN_FONT_SIZE_PX) return 'too-small'
  const rect = node.getBoundingClientRect()
  if (rect.width < MIN_RENDER_WIDTH_PX || rect.height < MIN_RENDER_HEIGHT_PX) return 'too-small'

  // 9. 邊界：與容器的交集面積佔浮水印面積需 >= MIN_VISIBLE_RATIO
  const nodeArea = (rect.right - rect.left) * (rect.bottom - rect.top)
  const ix = Math.min(rect.right, containerRect.right) - Math.max(rect.left, containerRect.left)
  const iy = Math.min(rect.bottom, containerRect.bottom) - Math.max(rect.top, containerRect.top)
  const intersection = Math.max(0, ix) * Math.max(0, iy)
  if (nodeArea <= 0 || intersection / nodeArea < MIN_VISIBLE_RATIO) return 'out-of-bounds'

  return null
}

/**
 * 產生隨機的隱藏時間（毫秒）。
 * @param minMs 最短隱藏時間（含）
 * @param maxMs 最長隱藏時間（含）
 * @returns [minMs, maxMs] 區間內的整數
 */
export function randomHideMs(minMs: number, maxMs: number): number {
  return minMs + Math.floor(Math.random() * (maxMs - minMs + 1))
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
