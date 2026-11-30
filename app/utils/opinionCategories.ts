/**
 * 問題反應的問題分類顯示工具
 * 問題大類與問題細項的清單由 4.5 取得（見 useOpinionCategories），前端不寫死；
 * 這裡只負責把後端回傳的分類名稱組成畫面上的文字。
 */

/** 沒有問題分類時的顯示文字（分類功能上線前的舊資料，或學員未選） */
export const UNCATEGORIZED_LABEL = '未分類'

/** 問題大類沒有對應圖示時使用的通用圖示 */
const DEFAULT_CATEGORY_ICON = 'pi pi-tag'

/** 依問題大類的英文代碼對應圖示；代碼不認得時用通用圖示 */
const CATEGORY_ICONS: Record<string, string> = {
  system: 'pi pi-cog',
  course: 'pi pi-book',
  video: 'pi pi-video',
  material: 'pi pi-file',
  other: 'pi pi-question-circle'
}

/** 問題反應紀錄中與問題分類有關的欄位（後端可能是 null，舊資料甚至不存在） */
export interface OpinionCategoryFields {
  feedback_category_name?: string | null
  feedback_subcategory_name?: string | null
}

/** 問題大類卡片的圖示 */
export function categoryIcon(code: string): string {
  return CATEGORY_ICONS[code] ?? DEFAULT_CATEGORY_ICON
}

/** 問題大類名稱；沒有則為 null */
export function resolveCategoryLabel(item: OpinionCategoryFields): string | null {
  return item.feedback_category_name || null
}

/** 問題細項名稱；沒有則為 null */
export function resolveSubCategoryLabel(item: OpinionCategoryFields): string | null {
  return item.feedback_subcategory_name || null
}

/** 問題大類 Tag 的顯示文字；舊資料顯示「未分類」 */
export function categoryTagLabel(item: OpinionCategoryFields): string {
  return resolveCategoryLabel(item) ?? UNCATEGORIZED_LABEL
}

/** 「大類 › 細項」；兩者都沒有時顯示「未分類」 */
export function categoryPathLabel(item: OpinionCategoryFields): string {
  const parts = [resolveCategoryLabel(item), resolveSubCategoryLabel(item)].filter(Boolean)
  return parts.length > 0 ? parts.join(' › ') : UNCATEGORIZED_LABEL
}
