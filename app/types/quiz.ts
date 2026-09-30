/** 測驗選項（API 回傳格式） */
export interface QuizQuestionOption {
  /** 選項 ID，如 "A"、"B" */
  id: string
  /** 選項 ID（流水號，API 新增） */
  option_id?: number
  /** 選項文字 */
  text: string
  /** 是否為正確答案 */
  is_answer: boolean
  /** 正確原因解析 */
  correct_reason?: string
  /** 錯誤原因解析 */
  wrong_reason?: string
}

/** 測驗題目（API 回傳格式） */
export interface QuizQuestion {
  /** 題目 ID（流水號，API 新增） */
  question_id?: number
  /** 題目文字 */
  Question: string
  /** 選項陣列 */
  Options: QuizQuestionOption[]
  /** 學生答案（前端選取後存入） */
  Student_answer: string
}

/** 取得測驗題目 API 回應 */
export interface QuizApiResponse {
  success: boolean
  data: QuizQuestion[]
  meta: {
    video_name: string
    total_available: number
    selected_count: number
  }
  /** 失敗時回傳 */
  message?: string
  error_code?: string
}

export interface QuizResult {
  id: string
  quizId: string
  studentId: string
  score: number
  submittedAt: string
  /** 答對題數 */
  correctAnswers: number
  /** 總題數 */
  totalQuestions: number
  /** 每題作答對照 */
  details: QuizResultDetail[]
}

/** 每題作答對照 */
export interface QuizResultDetail {
  questionId: string
  /** 使用者選擇的選項 ID */
  userOptionId: string | null
  /** 正確答案選項 ID */
  correctOptionId: string
  /** 是否答對 */
  isCorrect: boolean
}

/** 提交測驗結果 API 請求格式 (/backend/api/exam/results) */
export interface QuizSubmitRequest {
  subject_string: string
  studentpid: string
  student_name: string
  course_seq: number
  video_name: string
  score: number
  data: QuizQuestion[]
}

/** 提交測驗結果 API 回應格式 (/backend/api/exam/results) */
export interface QuizSubmitResponse {
  success: boolean
  message: string
  data?: {
    id: number
    studentpid: string
    student_name: string
    video_name: string
    score: number
    exam_count: number
    created_at: string
  }
  error_code?: string
  errors?: Record<string, string[]>
}
