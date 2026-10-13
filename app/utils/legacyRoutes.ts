import {
  DIALOG_LANDING_ROUTE,
  DIALOG_QUERY_KEY,
  DIALOG_TARGET_QUERY_KEY,
  STUDENT_AREA_DEFAULT_ROUTE,
  STUDENT_AREA_TAB_ROUTES,
} from '~/constants/navigation'
import type { AppDialog } from '~/stores/ui'

/**
 * 舊版學員專區網址（/student-area?tab=xxx）的轉址目標
 * tab 來自網址，可能是任意值：非字串、未知的分頁、或物件原型上的屬性名稱
 * （例如 constructor）一律回到預設頁。
 */
export function studentAreaRedirect(tab: unknown): string {
  if (typeof tab === 'string' && Object.prototype.hasOwnProperty.call(STUDENT_AREA_TAB_ROUTES, tab)) {
    return STUDENT_AREA_TAB_ROUTES[tab] ?? STUDENT_AREA_DEFAULT_ROUTE
  }
  return STUDENT_AREA_DEFAULT_ROUTE
}

/**
 * 舊的通知、公告網址的轉址目標
 * targetId 只接受純數字字串，其他值直接略過。
 */
export function dialogRedirect(
  name: AppDialog,
  targetId?: unknown,
): { path: string; query: Record<string, string> } {
  const query: Record<string, string> = { [DIALOG_QUERY_KEY]: name }
  if (typeof targetId === 'string' && /^\d+$/.test(targetId)) {
    query[DIALOG_TARGET_QUERY_KEY] = targetId
  }
  return { path: DIALOG_LANDING_ROUTE, query }
}
