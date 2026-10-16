/**
 * 外殼（側邊欄、頂部列選單按鈕、抽屜）切換為行動版的條件
 * 寬度 768px 以下，或觸控裝置的畫面高度在 500px 以下（例如手機橫放）時使用抽屜，不顯示側邊欄。
 * CSS 的 @media 無法引用此常數，請在樣式中照抄同一字串，並保留 max-width: 768px 的寫法。
 */
export const COMPACT_SHELL_QUERY =
  '(max-width: 768px), (hover: none) and (pointer: coarse) and (max-height: 500px)'
