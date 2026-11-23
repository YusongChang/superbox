/**
 * 學員專區相關型別定義
 * @description 定義觀看紀錄、收藏課程、AI問答、測驗紀錄等功能的資料結構
 */

/** 學員專區 Tab 類型 */
export type StudentAreaTab =
    | 'diagnosis'
    | 'watch-history'
    | 'saved-courses'
    | 'ai-history'
    | 'quiz-history'
    | 'my-notes'
    | 'feedback-history'
    | 'opinions'
    | 'notifications'

/** 推播通知狀態 */
export type NotificationStatus = 'unread' | 'read'

/** 推播通知項目 */
export interface NotificationItem {
    id: number
    /** 通知標題 */
    title: string
    /** 通知狀態 */
    status: NotificationStatus
    /** 預覽內容 (列表顯示用) */
    preview: string
    /** 完整內容 (詳細頁顯示用) */
    content: string
    /** 通知時間 */
    createdAt: string
}

/** API 回傳的推播通知項目 */
export interface ApiNotificationItem {
    id: number
    title: string
    body: string
    status: string
    error_code: number
    message: string
    azure_status: number
    created_at: string
    /**
     * 私訊推播內容 ID：為空（null / undefined / 空白字串 / 0 或 '0'）是一般推播，有值則是私訊推播
     * 數字或字串皆可能，使用時請透過 getReadIdentity 判斷，不要直接比較
     */
    notificationId?: number | string | null
}

/** API 回傳的推播列表回應格式 */
export interface NotificationListResponse {
    success: boolean
    message: string
    data: {
        list: ApiNotificationItem[]
        pagination: {
            current_page: number
            per_page: number
            total: number
            last_page: number
        }
    }
}

/** 觀看紀錄項目 */
export interface WatchHistoryItem {
    id: number
    /** 課程單元標題 */
    title: string
    /** 所屬課程名稱（含講師） */
    course: string
    /** 觀看進度 (0-100) */
    progress: number
    /** 課程時長（格式化字串） */
    duration: string
    /** 觀看時間（完整時間戳） */
    watchedAt: string
    /** 觀看日期（用於篩選，格式：YYYY-MM-DD） */
    watchDate: string
}

/** 收藏課程項目 */
export interface SavedCourse {
    id: number
    /** 課程標題 */
    title: string
    /** 講師名稱 */
    instructor: string
    /** 完成進度 (0-100) */
    progress: number
    /** 總課程數 */
    totalLessons: number
    /** 已完成課程數 */
    completedLessons: number
    /** 收藏日期（格式：YYYY-MM-DD） */
    savedDate: string
}

/** AI 對話訊息 */
export interface AiMessage {
    /** 角色：使用者或 AI */
    role: 'user' | 'ai'
    /** 訊息內容 */
    content: string
}

/** AI 問答紀錄項目 */
export interface AiInteraction {
    id: number | string // 選課序 或 複合鍵 (course_seq + video_name)
    videoFile: string // 影片編碼(檔名)
    /** 提問時間（完整時間戳） */
    date: string
    /** 互動日期（用於篩選，格式：YYYY-MM-DD） */
    interactionDate: string
    /** 相關課程名稱 */
    course: string
    /** 學員提問內容 */
    question: string
    /** 提問次數 */
    question_count?: number
    /** 完整對話紀錄 */
    messages: AiMessage[]
}

/** 單則筆記明細（對應後端 note/list 回傳的項目） */
export interface NoteItem {
    id: number
    /** 學生帳號 */
    student_id: string
    /** 科目編碼 */
    subject_string: string
    /** 班級選課序號 */
    course_seq: number
    /** 影片編碼 */
    video_name: string
    /** 筆記文字內容 */
    content: string
    /** 影片時間秒數 */
    seconds: number
    /** 建立時間 */
    created_at: string
    /** 更新時間 */
    updated_at: string
}

/** 筆記群組（以影片分組，對應 note/group-list 回傳） */
export interface NoteGroup {
    /** 科目編碼 */
    subject_string: string
    /** 班級選課序號 */
    course_seq: number
    /** 影片編碼 */
    video_name: string
    /** 該分組筆記數量 */
    noteCount: number
    /** 最後筆記時間 */
    lastNoteAt: string
    /** UI 顯示用標題（由快取解析） */
    title: string
    /** UI 顯示用分類（由快取解析） */
    category: string
    /** 筆記列表（點擊後從 API 載入） */
    notes: NoteItem[]
    /** 0 表示未過期，1 表示已過期 */
    is_expire?: number
}

/** 測驗選項（學員專區歷史展示） */
export interface StudentAreaQuizOption {
    /** 選項代號，如 (A)、(B) */
    label: string
    /** 選項文字內容 */
    content: string
}

/** 測驗題目（學員專區歷史展示） */
export interface StudentAreaQuizQuestion {
    id: number
    /** 題型（如「單選題」） */
    type: string
    /** 題目文字 */
    question: string
    /** 選項列表 */
    options: StudentAreaQuizOption[]
    /** 正確答案 index */
    correctAnswer: number
    /** 使用者作答 index（null = 未作答） */
    userAnswer: number | null
}

/** 測驗紀錄項目 */
export interface QuizRecord {
    id: number
    /** 測驗時間（完整時間戳） */
    date: string
    /** 測驗日期（用於篩選，格式：YYYY-MM-DD） */
    quizDate: string
    /** 所屬課程名稱 */
    course: string
    /** 測驗標題 */
    title: string
    /** 測驗分數 (0-100) */
    score: number
    /** 測驗狀態 */
    status: '優秀' | '已通過' | '未通過'
    /** 完整題目與作答紀錄 */
    questions: StudentAreaQuizQuestion[]
}

/** 隨堂測驗紀錄項目 (API: /exam/records) */
export interface ApiQuizRecord {
    id: number
    course_seq: number
    video_name: string
    course_name?: string
    score: number
    created_at: string
}

/** 測驗選項 (API: /exam/results) */
export interface ApiQuizOption {
    id: string
    text: string
    is_answer: boolean
    option_id?: number | string
    /** 正確原因解析 */
    correct_reason?: string
    /** 錯誤原因解析 */
    wrong_reason?: string
}

/** 測驗題目 (API: /exam/results) */
export interface ApiQuizQuestion {
    id?: number
    question_id?: number
    Question: string
    Options: ApiQuizOption[]
    Student_answer: string
}

/** 測驗詳情回傳格式 (API: /exam/results) */
export interface ApiQuizDetailResponse {
    subject_string: string
    course_seq: number
    video_name: string
    course_name?: string
    score: number
    data: ApiQuizQuestion[]
}

/** 學習統計資料（雷達圖用） */
export interface LearningStats {
    /** 科目名稱 */
    subject: string
    /** 學習投入度 (0-100) */
    effort: number
    /** 學科掌握度 (0-100) */
    mastery: number
}

/** 同儕競爭力資料 */
export interface PeerComparison {
    /** PR 值 (0-100) */
    prValue: number
    /** 考試年度 */
    year: string
    /** 考試類別 */
    examType: string
    /** 職類 */
    category: string
}

/** 近期活動項目 */
export interface RecentActivity {
    id: number
    /** 活動描述 */
    description: string
    /** 活動時間（格式化字串） */
    time: string
}

/** 儀表板統計摘要 */
export interface DashboardSummary {
    /** 總課程數 */
    totalCourses: number
    /** 進行中課程數 */
    inProgressCourses: number
    /** 已完成課程數 */
    completedCourses: number
}

/** 雷達圖 API 回傳項目 */
export interface RadarItem {
    id: number
    studentpid: string
    student_name: string
    course_seq: number
    video_code: string
    subject_name: string
    /** 學習投入度 (1-10) */
    engagement_score: number
    /** 學科掌握度 (1-10) */
    mastery_score: number
    /** 優勢科目評分 (0/1) */
    strength_subject_score: number
    /** 改善建議評分 (0/1) */
    improvement_suggestion_score: number
    /** 待加強科目評分 (0/1) */
    weak_subject_score: number
    /** PR 值 */
    pr_value: number
    /** 總課程數 */
    total_courses: number
    /** 進行中課程數 */
    in_progress_courses: number
    /** 已完成課程數 */
    completed_courses: number
    /** 學習洞察文字 */
    feedback: string
}

/** 雷達圖 API 回應格式 */
export interface RadarDataResponse {
    success: boolean
    message: string
    data: {
        avg_pr_value: number
        total_courses_sum: number
        in_progress_courses_sum: number
        completed_courses_sum: number
        list: RadarItem[]
    }
}

/** PrimeVue 分頁切換事件物件 */
export interface PaginatorPageEvent {
    page: number
    first: number
    rows: number
    pageCount?: number
}

/** 播放紀錄列表回傳項目 (API: /play-record/list) */
export interface ApiPlayRecordListItem {
    id: number
    student_id?: string
    subject_string?: string
    course_seq: number
    video_name: string
    course_name?: string
    total_length: number
    now_length: number
    created_at?: string
    updated_at: string
}

/** 播放紀錄列表 API 回應 (/play-record/list) */
export interface ApiPlayRecordListResponse {
    error_code: number
    message?: string
    data?: ApiPlayRecordListItem[]
    pagination?: {
        total: number
        current_page: number
        per_page: number
        last_page?: number
    }
}

/** AI 提問歷史列表項目 (API: /ai-talk/list) */
export interface ApiAiTalkListItem {
    course_seq: number
    video_name: string
    course_name?: string
    last_question_time?: string
    last_question?: string
    question_count?: number
}

/** AI 提問歷史列表回應 (/ai-talk/list) */
export interface ApiAiTalkListResponse {
    error_code: number
    message?: string
    data?: {
        list: ApiAiTalkListItem[]
        pagination?: {
            total: number
            current_page: number
            per_page: number
            last_page?: number
        }
    } | ApiAiTalkListItem[]
    pagination?: {
        total: number
        current_page: number
        per_page: number
        last_page?: number
    }
}

/** AI 對話訊息明細項目 (API: /ai-talk/history) */
export interface ApiAiHistoryMessageItem {
    role?: number
    role_text?: string
    context?: string
}

/** AI 對話訊息歷史回應 (/ai-talk/history) */
export interface ApiAiHistoryResponse {
    error_code: number
    message?: string
    data?: {
        list: ApiAiHistoryMessageItem[]
        pagination?: {
            total: number
            current_page: number
            per_page: number
            last_page?: number
        }
    } | ApiAiHistoryMessageItem[]
    pagination?: {
        total: number
        current_page: number
        per_page: number
        last_page?: number
    }
}
