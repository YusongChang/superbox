/**
 * 問題反應的大類與細項清單
 * 依「看課平台_意見反饋與權責分派建議」文件。前端只送代碼，名稱與負責單位都由後端決定。
 * 細項代碼格式：<大類代碼>_<英文名稱>
 *
 * 以 as const 宣告，讓大類代碼、細項代碼與「細項必須屬於該大類」都能在編譯時檢查。
 */
export const OPINION_CATEGORIES = [
  {
    code: 'system',
    label: '系統問題',
    /** 提交表單上的說明文案 */
    description: '無法登入、頁面錯誤、App 異常、帳號或權限問題',
    icon: 'pi pi-cog',
    subCategories: [
      { code: 'system_login_failed', label: '無法登入' },
      { code: 'system_wrong_credentials', label: '帳號密碼錯誤' },
      { code: 'system_verification_failed', label: '驗證失敗' },
      { code: 'system_page_load_failed', label: '頁面載入失敗' },
      { code: 'system_app_error', label: 'App 異常' },
      { code: 'system_mobile_playback', label: '手機無法觀看' },
      { code: 'system_permission_error', label: '權限異常' }
    ]
  },
  {
    code: 'course',
    label: '課程問題',
    description: '看不到班級、科目缺漏、課程內容錯誤',
    icon: 'pi pi-book',
    subCategories: [
      { code: 'course_missing_class', label: '看不到班級' },
      { code: 'course_missing_subject', label: '看不到科目' },
      { code: 'course_incomplete_subjects', label: '科目缺漏' },
      { code: 'course_content_error', label: '課程內容錯誤' },
      { code: 'course_license_error', label: '授權錯誤' },
      { code: 'course_access_period', label: '觀看期限問題' }
    ]
  },
  {
    code: 'video',
    label: '影片問題',
    description: '影片無法播放、黑畫面、畫質不佳、聲音異常、字幕錯誤',
    icon: 'pi pi-video',
    subCategories: [
      { code: 'video_cannot_play', label: '影片無法播放' },
      { code: 'video_black_screen', label: '黑畫面' },
      { code: 'video_poor_quality', label: '畫質差' },
      { code: 'video_audio_error', label: '聲音異常' },
      { code: 'video_subtitle_error', label: '字幕錯誤' },
      { code: 'video_missing', label: '影片缺漏' },
      { code: 'video_content_error', label: '影片內容錯誤' }
    ]
  },
  {
    code: 'other',
    label: '其他問題',
    description: '操作詢問、功能建議、其他異常',
    icon: 'pi pi-question-circle',
    subCategories: [
      { code: 'other_how_to', label: '操作詢問' },
      { code: 'other_suggestion', label: '功能建議' },
      { code: 'other_misc', label: '其他異常' }
    ]
  }
] as const

type OpinionCategoryDef = (typeof OPINION_CATEGORIES)[number]

/** 問題大類代碼 */
export type OpinionCategoryCode = OpinionCategoryDef['code']

/** 指定大類底下的細項代碼 */
export type OpinionSubCategoryCodeOf<C extends OpinionCategoryCode> =
  Extract<OpinionCategoryDef, { code: C }>['subCategories'][number]['code']

/** 所有細項代碼 */
export type OpinionSubCategoryCode = OpinionSubCategoryCodeOf<OpinionCategoryCode>

/** 相符的「大類 + 細項」組合；依大類展開，細項必須屬於該大類 */
export type OpinionSelection = {
  [C in OpinionCategoryCode]: {
    /** 問題大類代碼 */
    category: C
    /** 問題細項代碼，必須屬於 category */
    sub_category: OpinionSubCategoryCodeOf<C>
  }
}[OpinionCategoryCode]

/**
 * 驗證大類與細項是否相符，相符時回傳 OpinionSelection，否則回傳 null。
 * 呼叫端不必轉型即可取得精確型別；不相符的組合（包括未選、代碼不存在）在執行期就會被擋下。
 */
export function toOpinionSelection(
  category: string | null | undefined,
  subCategory: string | null | undefined
): OpinionSelection | null {
  const def = OPINION_CATEGORIES.find(c => c.code === category)
  if (!def || !def.subCategories.some(s => s.code === subCategory)) return null
  // 上面已在執行期確認 subCategory 屬於 def；TypeScript 無法把 find/some 的結果與聯集成員對應起來，轉型只集中在這一處
  return { category: def.code, sub_category: subCategory } as OpinionSelection
}

/** 與播放頁「字幕回報」重疊的細項：選到時提示學生改用字幕回報 */
export const SUBTITLE_OVERLAP_SUB_CATEGORY: OpinionSubCategoryCode = 'video_subtitle_error'

/** 分類功能上線前提交的舊資料沒有分類時的顯示文字 */
export const UNCATEGORIZED_LABEL = '未分類'

/** 沒有問題編號時的顯示文字 */
export const EMPTY_REPORT_NO = '—'

/** 問題反應紀錄中與分類有關的欄位（後端可能是 null，舊資料甚至不存在） */
export interface OpinionCategoryFields {
  category?: string | null
  category_label?: string | null
  sub_category?: string | null
  sub_category_label?: string | null
}

/** 問題編號；沒有時顯示「—」 */
export function formatReportNo(reportNo?: string | null): string {
  return reportNo || EMPTY_REPORT_NO
}

/** 大類名稱：優先用後端的 category_label，缺漏時以代碼查本地清單；都沒有則為 null */
export function resolveCategoryLabel(item: OpinionCategoryFields): string | null {
  if (item.category_label) return item.category_label
  return OPINION_CATEGORIES.find(c => c.code === item.category)?.label ?? null
}

/** 細項名稱：優先用後端的 sub_category_label，缺漏時以代碼查本地清單；都沒有則為 null */
export function resolveSubCategoryLabel(item: OpinionCategoryFields): string | null {
  if (item.sub_category_label) return item.sub_category_label
  for (const category of OPINION_CATEGORIES) {
    const found = category.subCategories.find(s => s.code === item.sub_category)
    if (found) return found.label
  }
  return null
}

/** 大類 Tag 的顯示文字；舊資料顯示「未分類」 */
export function categoryTagLabel(item: OpinionCategoryFields): string {
  return resolveCategoryLabel(item) ?? UNCATEGORIZED_LABEL
}

/** 「大類 › 細項」；兩者都沒有時顯示「未分類」 */
export function categoryPathLabel(item: OpinionCategoryFields): string {
  const parts = [resolveCategoryLabel(item), resolveSubCategoryLabel(item)].filter(Boolean)
  return parts.length > 0 ? parts.join(' › ') : UNCATEGORIZED_LABEL
}
