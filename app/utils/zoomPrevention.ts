/**
 * 全域縮放防禦
 *
 * 刻意不做 touchend 時間差（300ms 內連續兩次 touchend 就 preventDefault）的雙擊縮放防禦：
 * 那會連帶吃掉後續的 mousedown / click，使 PrimeVue Select 選項（在 mousedown 時選取）
 * 在連續點擊或捲動後的輕點被吞掉。雙擊縮放已由 touch-action: manipulation 處理。
 */
export const initGlobalZoomPrevention = (doc: Document = document): void => {
  // 預設 body touch-action: manipulation（允許捲動與點擊，禁止縮放手勢，含雙擊縮放）
  doc.body.style.touchAction = 'manipulation'

  // 1. 兩指觸控防禦
  doc.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length > 1) {
        e.preventDefault()
      }
    },
    { passive: false },
  )

  // 2. iOS Safari gesturestart 防禦
  doc.addEventListener(
    'gesturestart',
    (e) => {
      e.preventDefault()
    },
    { passive: false },
  )

  // 3. dblclick 防禦（桌面端/跨平台一致性）
  doc.addEventListener('dblclick', (e) => {
    e.preventDefault()
  })
}
