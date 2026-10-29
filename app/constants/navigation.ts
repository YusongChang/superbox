/**
 * 導覽項目與路由對應（凍結契約）
 *
 * 側邊欄、手機版選單與舊網址轉址都以此檔為準。
 * 新增頁面時先在這裡加項目，再建立對應的 pages 檔案。
 */

export interface NavItem {
    /** 唯一識別碼 */
    key: string
    /** 顯示文字 */
    label: string
    /** PrimeIcons class */
    icon: string
    /**
     * 目的路徑。'player' 是特例：代表當前科目的看課頁，
     * 實際路徑由 useCurrentSubjectStore().playerPath 決定。
     */
    to: string | 'player'
    /** 判斷此項目是否為目前頁面的路徑前綴 */
    activePrefix: string
}

export const NAV_ITEMS: NavItem[] = [
    { key: 'player', label: '觀看課程', icon: 'pi pi-play-circle', to: 'player', activePrefix: '/courses/' },
    { key: 'watch-history', label: '觀看紀錄', icon: 'pi pi-history', to: '/watch-history', activePrefix: '/watch-history' },
    { key: 'favorites', label: '收藏影片', icon: 'pi pi-heart', to: '/favorites', activePrefix: '/favorites' },
    { key: 'ai-history', label: '問答紀錄', icon: 'pi pi-comments', to: '/ai-history', activePrefix: '/ai-history' },
    { key: 'ai-essay', label: 'AI申論批改', icon: 'pi pi-pencil', to: '/ai-essay', activePrefix: '/ai-essay' },
    { key: 'learning-report', label: '學習報告', icon: 'pi pi-chart-bar', to: '/learning-report', activePrefix: '/learning-report' },
    { key: 'quiz-history', label: '測驗紀錄', icon: 'pi pi-check-square', to: '/quiz-history', activePrefix: '/quiz-history' },
    { key: 'my-notes', label: '我的筆記', icon: 'pi pi-pencil', to: '/my-notes', activePrefix: '/my-notes' },
    { key: 'feedback-history', label: '問題回饋', icon: 'pi pi-exclamation-circle', to: '/feedback-history', activePrefix: '/feedback-history' },
    { key: 'opinions', label: '意見反映', icon: 'pi pi-envelope', to: '/opinions', activePrefix: '/opinions' }
]

/**
 * 舊版學員專區分頁（/student-area?tab=xxx）→ 新路徑
 * 保留舊網址可用，/student-area 頁面依此表轉址。
 */
export const STUDENT_AREA_TAB_ROUTES: Record<string, string> = {
    'diagnosis': '/learning-report',
    'watch-history': '/watch-history',
    'saved-courses': '/favorites',
    'ai-history': '/ai-history',
    'quiz-history': '/quiz-history',
    'my-notes': '/my-notes',
}

/** /student-area 未帶 tab 或 tab 無法辨識時的預設目的地 */
export const STUDENT_AREA_DEFAULT_ROUTE = '/learning-report'

/** 開啟彈窗的網址參數名稱：/myCourses?dialog=announcements */
export const DIALOG_QUERY_KEY = 'dialog'

/** 指定彈窗內項目的網址參數名稱：/myCourses?dialog=notifications&dialogId=123 */
export const DIALOG_TARGET_QUERY_KEY = 'dialogId'

/** 舊的通知、公告網址轉址後的落地頁 */
export const DIALOG_LANDING_ROUTE = '/myCourses'

/** 依識別碼取得導覽項目的顯示文字；找不到時回傳空字串 */
export function navLabel(key: string): string {
    return NAV_ITEMS.find((item) => item.key === key)?.label ?? ''
}
