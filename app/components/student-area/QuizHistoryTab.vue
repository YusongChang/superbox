<template>
    <div class="quiz-history-tab">
        <!-- 頁面標題 -->
        <div class="tab-header">
            <h2 class="tab-title">隨堂測驗紀錄</h2>
            <p class="tab-description">您的測驗成績與答題記錄</p>
            <p v-if="!isOpen">尚未開放。</p>
        </div>

        <!-- 日期篩選器 -->
        <DateRangeFilter :filtered-count="filteredHistory.length" @filter="handleFilter" />

        <!-- 載入中 -->
        <div v-if="loading" class="loading-state">
            <ProgressSpinner stroke-width="4" />
            <p>載入中...</p>
        </div>

        <template v-else>
            <!-- 桌面版表格 -->
            <div v-if="pagedHistory.length > 0" class="desktop-table">
                <DataTable :value="pagedHistory" striped-rows class="history-table"
                    :row-class="(data: ApiQuizRecord) => isItemExpired(data) ? 'is-expired-row' : ''">
                    <Column header="測驗日期" style="width: 20%">
                        <template #body="slotProps">
                            <span class="column-cell-text">{{ formatDisplayDate(slotProps.data.created_at) }}</span>
                        </template>
                    </Column>
                    <Column header="課程名稱" style="width: 50%">
                        <template #body="slotProps">
                            <span class="column-cell-text">
                                {{
                                    (courseCache.getNames(slotProps.data.course_seq, slotProps.data.video_name)?.lesson ||
                                        progressCache.getCourseName(slotProps.data.course_seq, slotProps.data.video_name) ||
                                        slotProps.data.course_name || slotProps.data.video_name).replace(/;/g, ' ')
                                }}
                            </span>
                        </template>
                    </Column>
                    <Column field="score" header="成績" style="width: 15%">
                        <template #body="slotProps">
                            <span :class="[getScoreClass(slotProps.data.score), 'column-cell-text']">
                                {{ slotProps.data.score }}分
                            </span>
                        </template>
                    </Column>
                    <Column header="操作" style="width: 15%">
                        <template #body="slotProps">
                            <Button label="詳情" size="small" outlined class="view-btn"
                                @click="openDialog(slotProps.data)" />
                        </template>
                    </Column>
                </DataTable>
            </div>

            <!-- 手機版卡片 -->
            <div v-if="pagedHistory.length > 0" class="mobile-cards">
                <Card v-for="item in pagedHistory" :key="item.id"
                    :class="['history-card', { 'is-expired': isItemExpired(item) }]">
                    <template #content>
                        <div class="card-content">
                            <div class="card-header">
                                <div class="card-info">
                                    <h3 class="card-title">{{ (courseCache.getNames(item.course_seq,
                                        item.video_name)?.lesson || progressCache.getCourseName(item.course_seq,
                                            item.video_name) || item.course_name || item.video_name).replace(/;/g, ' ') }}
                                    </h3>
                                    <p class="card-course">{{ courseCache.getNames(item.course_seq,
                                        item.video_name)?.courseName || '尚未提供課程名稱' }}</p>
                                    <p class="card-date">{{ formatDisplayDate(item.created_at) }}</p>
                                </div>
                                <div class="card-score" :class="getScoreClass(item.score)">
                                    {{ item.score }}分
                                </div>
                            </div>
                            <div class="card-footer">
                                <div /> <!-- 佔位符 -->
                                <Button label="查看詳情" size="small" outlined class="view-btn" @click="openDialog(item)" />
                            </div>
                        </div>
                    </template>
                </Card>
            </div>

            <Paginator v-if="totalRecords > 0" v-model:first="firstRecordOffset" :rows="rowsPerPage"
                :total-records="totalRecords" :rows-per-page-options="[10, 20, 50]" class="history-paginator"
                @page="onPageChange" />

            <!-- 空狀態 -->
            <Card v-if="filteredHistory.length === 0" class="empty-state">
                <template #content>
                    <div class="empty-content">
                        <i class="pi pi-check-square empty-icon" />
                        <p class="empty-text">此日期範圍內沒有測驗紀錄</p>
                    </div>
                </template>
            </Card>
        </template>

        <!-- 測驗詳情 Dialog -->
        <Dialog v-model:visible="dialogVisible" :header="dialogTitle" modal :style="{ width: '750px' }"
            :breakpoints="{ '768px': '95vw' }" class="quiz-detail-dialog">

            <div v-if="detailLoading" class="loading-state">
                <ProgressSpinner stroke-width="4" />
                <p>載入詳情中...</p>
            </div>

            <template v-else-if="selectedDetail">
                <!-- 標頭資訊 -->
                <div class="dialog-header-info">
                    <div class="header-meta">
                        <div class="meta-text">
                            <span>測驗時間：<strong>{{ formatDisplayDate(selectedQuizDate) }}</strong></span>
                            <span> | 得分：<strong>{{ selectedDetail.score }}分</strong></span>
                        </div>
                        <Button v-if="!isDetailExpired" label="前往課程" severity="warn" size="small" rounded
                            icon="pi pi-play" class="goto-course-btn" @click="goToCourse(selectedDetail)" />
                    </div>
                </div>

                <!-- 題目列表 -->
                <div class="question-list">
                    <div v-for="(q, qIndex) in selectedDetail.data" :key="qIndex" class="question-block"
                        :class="isCorrect(q) ? 'block-correct' : 'block-wrong'">
                        <!-- 題號與結果 -->
                        <div class="question-header">
                            <span>第 {{ Number(qIndex) + 1 }} 題</span>
                            <Tag :value="isCorrect(q) ? '正確' : '錯誤'" :severity="isCorrect(q) ? 'success' : 'danger'"
                                :icon="isCorrect(q) ? 'pi pi-check-circle' : 'pi pi-times-circle'" />
                        </div>

                        <!-- 題目文字 -->
                        <div class="question-text">
                            {{ q.Question }}
                        </div>

                        <!-- 選項列表 -->
                        <div class="options-list">
                            <div v-for="opt in q.Options" :key="opt.option_id ?? opt.id" class="option-item"
                                :class="getOptionClass(q, opt)">
                                <span class="option-icon">
                                    <i v-if="opt.is_answer" class="pi pi-check-circle" />
                                    <i v-else-if="(q.Student_answer === opt.id || (opt.option_id != null && String(q.Student_answer) === String(opt.option_id))) && !opt.is_answer"
                                        class="pi pi-times-circle" />
                                    <i v-else class="pi pi-circle" />
                                </span>
                                <span class="option-label">({{ opt.id }})</span>
                                <span class="option-content">{{ opt.text }}</span>
                            </div>
                        </div>

                        <!-- 答案解析 -->
                        <div v-if="getSelectedOptionReason(q)" class="reason-container mt-4">
                            <Message :severity="isCorrect(q) ? 'success' : 'error'" :closable="false"
                                class="reason-message m-0">
                                <div class="reason-content flex items-center gap-2">
                                    <span class="font-bold">{{ isCorrect(q) ? '正確原因：' : '錯誤原因：' }}</span>
                                    <span>{{ getSelectedOptionReason(q) }}</span>
                                </div>
                            </Message>
                        </div>

                        <!-- 答案疑義回報按鈕 ---暫停使用 -->
                        <div class="dispute-btn-container">
                            <Button label="答案疑義回報" icon="pi pi-question-circle" severity="secondary" outlined
                                size="small" class="dispute-trigger-btn" @click="openDisputeModal(qIndex, q)" />
                        </div>
                    </div>
                </div>
            </template>
        </Dialog>

        <!-- 答案疑義回報 Modal -->
        <Dialog v-model:visible="disputeDialogVisible" modal header="答案疑義回報"
            :style="{ width: '48rem', maxWidth: '95vw' }" :draggable="false" class="dispute-dialog">
            <!-- 題目訂正內容 -->
            <div v-if="disputeQuestion" class="dispute-question-preview">
                <div class="dispute-question-header">
                    <span>第 {{ disputeQuestionIndex + 1 }} 題</span>
                    <Tag :value="isCorrect(disputeQuestion) ? '正確' : '錯誤'"
                        :severity="isCorrect(disputeQuestion) ? 'success' : 'danger'"
                        :icon="isCorrect(disputeQuestion) ? 'pi pi-check-circle' : 'pi pi-times-circle'" />
                </div>
                <div class="dispute-question-text">{{ disputeQuestion.Question }}</div>
                <div class="dispute-options-list">
                    <div v-for="opt in disputeQuestion.Options" :key="opt.option_id ?? opt.id"
                        class="dispute-option-item" :class="getOptionClass(disputeQuestion, opt)">
                        <span class="option-icon">
                            <i v-if="opt.is_answer" class="pi pi-check-circle" />
                            <i v-else-if="(disputeQuestion.Student_answer === opt.id || (opt.option_id != null && String(disputeQuestion.Student_answer) === String(opt.option_id))) && !opt.is_answer"
                                class="pi pi-times-circle" />
                            <i v-else class="pi pi-circle" />
                        </span>
                        <span class="option-label">({{ opt.id }})</span>
                        <span class="option-content">{{ opt.text }}</span>
                    </div>
                </div>
                <!-- 解析 -->
                <div v-if="getSelectedOptionReason(disputeQuestion)" class="reason-container mt-3">
                    <Message :severity="isCorrect(disputeQuestion) ? 'success' : 'error'" :closable="false"
                        class="reason-message m-0">
                        <div class="reason-content flex items-center gap-2">
                            <span class="font-bold">{{ isCorrect(disputeQuestion) ? '正確原因：' : '錯誤原因：' }}</span>
                            <span>{{ getSelectedOptionReason(disputeQuestion) }}</span>
                        </div>
                    </Message>
                </div>
            </div>

            <!-- 分隔線 -->
            <Divider />

            <!-- 回報區塊 -->
            <div class="dispute-report-section">
                <div class="dispute-report-title">
                    <i class="pi pi-question-circle" />
                    <span>答案疑義回報</span>
                </div>
                <p class="dispute-report-desc">如果你認為本題答案有誤，請填寫以下內容送交老師審核。</p>

                <!-- 你覺得答案應該是哪一個 -->
                <div class="dispute-field">
                    <label class="dispute-field-label">
                        你覺得這題的答案應該是哪一個？
                        <span class="required-mark">*</span>
                    </label>
                    <div class="dispute-answer-options">
                        <div v-for="opt in disputeQuestion?.Options ?? []" :key="opt.option_id ?? opt.id"
                            class="dispute-answer-option" :class="{ 'selected': disputeSelectedAnswer === opt.id }"
                            @click="disputeSelectedAnswer = opt.id">
                            <RadioButton v-model="disputeSelectedAnswer" :value="opt.id" :name="'dispute-answer'" />
                            <span class="dispute-answer-label">({{ opt.id }})</span>
                        </div>
                    </div>
                </div>

                <!-- 原因為何 -->
                <div class="dispute-field">
                    <label class="dispute-field-label">
                        原因為何？
                        <span class="required-mark">*</span>
                    </label>
                    <Textarea v-model="disputeReason" rows="4" placeholder="請說明你認為答案有誤的原因，或提供你的解題方式。"
                        class="dispute-textarea" auto-resize />
                </div>

                <!-- 底部提示 + 送出按鈕 -->
                <div class="dispute-footer">
                    <span class="dispute-footer-note">送出後將由老師審核，答案不會立即變更。</span>
                    <Button label="送出回報" icon="pi pi-send" class="dispute-submit-btn" :loading="disputeSubmitting"
                        :disabled="!disputeSelectedAnswer || !disputeReason.trim()" @click="submitDispute" />
                </div>
            </div>
        </Dialog>
    </div>
</template>

<script setup lang="ts">
import DateRangeFilter from './DateRangeFilter.vue'
import { useBackendApi } from '~/composables/useBackendApi'
import { useAuthStore } from '~/stores/auth'
import { useCourseStore } from '~/stores/course'
import { useCourseCache } from '~/composables/useCourseCache'
import { useProgressCache } from '~/composables/useProgressCache'
import { useToast } from 'primevue/usetoast'
import type {
    ApiQuizRecord,
    ApiQuizOption,
    ApiQuizQuestion,
    ApiQuizDetailResponse,
    ExamReportRequest,
    ReportApiResponse,
    PaginatorPageEvent
} from '~/types'

const api = useBackendApi()
const authStore = useAuthStore()
const courseStore = useCourseStore()
const courseCache = useCourseCache()
const progressCache = useProgressCache()
const toast = useToast()

const isOpen = ref(true) // 是否開放頁面

/**
 * 檢查單筆紀錄是否屬於已過期科目
 */
const isItemExpired = (item: { course_seq: number; video_name: string }): boolean => {
    const names = courseCache.getNames(item.course_seq, item.video_name)
    // 若匹配不到名稱 (names 為 null) 則視同過期，確保 UI 狀態一致
    return !names || names.is_expire === 1
}

/** Dialog 中的選取項目是否過期 */
const isDetailExpired = computed(() => {
    if (!selectedDetail.value) return false
    return isItemExpired(selectedDetail.value)
})

const loading = ref(false)
const detailLoading = ref(false)
const quizHistoryList = ref<ApiQuizRecord[]>([])

// 分頁狀態
const currentPage = ref(1)
const rowsPerPage = ref(10)
const firstRecordOffset = ref(0) // 用於 Paginator 的 v-model:first

// 篩選狀態
const startDate = ref<Date | null>(null)
const endDate = ref<Date | null>(null)
const currentKeyword = ref('')

// Dialog 狀態
const dialogVisible = ref(false)
const selectedDetail = ref<ApiQuizDetailResponse | null>(null)
const selectedQuizDate = ref<string>('')

/** 前端日期篩選後的資料 */
const filteredHistory = computed(() => {
    // 搜尋模式下資料已由 API 篩選，直接回傳
    if (currentKeyword.value) {
        return quizHistoryList.value
    }

    // 一般模式下進行前端日期篩選
    if (!startDate.value && !endDate.value) {
        return quizHistoryList.value
    }

    return quizHistoryList.value.filter((item: ApiQuizRecord) => {
        const itemDate = new Date(item.created_at)
        const compareDate = new Date(itemDate.getFullYear(), itemDate.getMonth(), itemDate.getDate())

        let startMatch = true
        let endMatch = true

        if (startDate.value) {
            const s = new Date(startDate.value.getFullYear(), startDate.value.getMonth(), startDate.value.getDate())
            startMatch = compareDate >= s
        }
        if (endDate.value) {
            const e = new Date(endDate.value.getFullYear(), endDate.value.getMonth(), endDate.value.getDate())
            endMatch = compareDate <= e
        }

        return startMatch && endMatch
    })
})

/** 總筆數 (篩選後) */
const totalRecords = computed(() => filteredHistory.value.length)

/** 前端分頁後的資料 */
const pagedHistory = computed(() => {
    const start = firstRecordOffset.value
    const end = start + rowsPerPage.value
    return filteredHistory.value.slice(start, end)
})

const dialogTitle = computed(() => {
    if (!selectedDetail.value) return ''
    const names = courseCache.getNames(selectedDetail.value.course_seq, selectedDetail.value.video_name)
    return `${(names?.lesson || progressCache.getCourseName(selectedDetail.value.course_seq, selectedDetail.value.video_name) || selectedDetail.value.course_name || selectedDetail.value.video_name).replace(/;/g, ' ')}`
})

// 格式化日期函數 (YYYY-MM-DD) 用於 API 參數
const formatDate = (date: Date): string => {
    const d = new Date(date)
    const month = '' + (d.getMonth() + 1)
    const day = '' + d.getDate()
    const year = d.getFullYear()
    return [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-')
}

/**
 * 取得所有測驗紀錄（初始載入 / 重設時使用）
 * API: GET /exam/students/{student_id}/exam-records
 * 日期篩選由前端 filteredHistory computed 處理
 */
const fetchQuizHistory = async () => {
    if (!authStore.user?.studentpid) return

    loading.value = true
    try {
        const studentId = authStore.user.studentpid
        const response = await api.get(`/exam/students/${studentId}/exam-records`)

        if (Array.isArray(response.data)) {
            quizHistoryList.value = (response.data as ApiQuizRecord[]).filter((item: ApiQuizRecord) => {
                return courseCache.getNames(item.course_seq, item.video_name)
            })
        } else if (response.data.success === false) {
            quizHistoryList.value = []
            console.warn('回傳失敗:', response.data.message)
        }
    } catch (error) {
        console.error('Failed to fetch quiz history:', error)
        quizHistoryList.value = []
    } finally {
        loading.value = false
    }
}

/**
 * 搜尋測驗紀錄（有關鍵字時使用）
 * API: POST /exam/students/exam-records/list
 * 參數: start_date, end_date, student_id, subject_string
 * 若關鍵字匹配出多個 subject_string，使用 Promise.allSettled 並行發送並合併結果
 */
const searchQuizRecords = async (start: Date | null, end: Date | null, keyword: string) => {
    if (!authStore.user?.studentpid) return
    console.log("searchQuizRecords", start, end, keyword)
    loading.value = true
    try {
        const studentId = authStore.user.studentpid

        // 基本 payload
        const basePayload: {
            student_id: string
            start_date?: string
            end_date?: string
        } = {
            student_id: studentId
        }
        if (start) {
            basePayload.start_date = formatDate(start)
        }
        if (end) {
            basePayload.end_date = formatDate(end)
        }

        // 關鍵字模糊匹配科目編碼
        const subjectStrings = courseCache.getSubjectStringsByKeyword(keyword)

        if (subjectStrings.length > 0) {
            // 多個 subject_string，使用 Promise.allSettled 並行發送
            const promises = subjectStrings.map(subjectString =>
                api.post('/exam/students/exam-records/list', {
                    ...basePayload,
                    subjectString: subjectString
                })
            )

            const results = await Promise.allSettled(promises)
            const allRecords: ApiQuizRecord[] = []
            const seenIds = new Set<number>()

            results.forEach(res => {
                if (res.status === 'fulfilled') {
                    const data = res.value.data
                    const records = Array.isArray(data) ? data : (data?.data || [])
                    records.forEach((record: ApiQuizRecord) => {
                        if (!seenIds.has(record.id)) {
                            seenIds.add(record.id)
                            const hasName = courseCache.getNames(record.course_seq, record.video_name)
                            if (hasName) {
                                allRecords.push(record)
                            }
                        }
                    })
                }
            })

            quizHistoryList.value = allRecords
        } else {
            // 關鍵字無匹配結果，清空列表
            quizHistoryList.value = []
        }
    } catch (error) {
        console.error('Failed to search quiz records:', error)
        quizHistoryList.value = []
    } finally {
        loading.value = false
    }
}

/** 獲取測驗詳情 */
const fetchQuizDetail = async (resultId: number) => {
    if (!authStore.user?.studentpid) return

    detailLoading.value = true
    try {
        const studentId = authStore.user.studentpid
        const response = await api.get(`/exam/results/${studentId}/${resultId}`)

        if (response.data) {
            selectedDetail.value = response.data
        }
    } catch (error) {
        console.error('Failed to fetch quiz detail:', error)
        dialogVisible.value = false
    } finally {
        detailLoading.value = false
    }
}

const handleFilter = (start: Date | null, end: Date | null, keyword: string = '') => {
    startDate.value = start
    endDate.value = end
    currentKeyword.value = keyword
    // 篩選條件改變時重置分頁
    currentPage.value = 1
    firstRecordOffset.value = 0

    if (keyword) {
        // 有關鍵字：使用搜尋 API
        searchQuizRecords(start, end, keyword)
    } else {
        // 無關鍵字：重新取得所有紀錄，日期由前端 computed 篩選
        fetchQuizHistory()
    }
}

const onPageChange = (event: PaginatorPageEvent) => {
    firstRecordOffset.value = event.first
    rowsPerPage.value = event.rows
    currentPage.value = event.page + 1
}

const openDialog = (item: ApiQuizRecord) => {
    selectedDetail.value = null // 清空舊資料
    selectedQuizDate.value = item.created_at
    dialogVisible.value = true
    fetchQuizDetail(item.id)
}

const getScoreClass = (score: number) => {
    if (score >= 90) return 'score-excellent'
    if (score >= 60) return 'score-pass'
    return 'score-fail'
}

/** 判斷作答是否正確 */
const isCorrect = (q: ApiQuizQuestion) => {
    const correctOption = q.Options.find(opt => opt.is_answer)
    if (!correctOption) return false
    return q.Student_answer === correctOption.id ||
        (correctOption.option_id != null && String(q.Student_answer) === String(correctOption.option_id))
}

/** 根據作答結果回傳選項的樣式 class */
const getOptionClass = (q: ApiQuizQuestion, opt: ApiQuizOption) => {
    if (opt.is_answer) return 'option-correct'
    const isSelected = q.Student_answer === opt.id ||
        (opt.option_id != null && String(q.Student_answer) === String(opt.option_id))
    if (isSelected && !opt.is_answer) return 'option-wrong'
    return 'option-default'
}

/** 取得該選項的解析（正確或錯誤原因） */
const getSelectedOptionReason = (q: ApiQuizQuestion) => {
    const userOptionId = q.Student_answer
    if (!userOptionId) return undefined
    const selectedOption = q.Options.find(opt =>
        opt.id === userOptionId ||
        (opt.option_id != null && String(userOptionId) === String(opt.option_id))
    )
    if (!selectedOption) return undefined

    return selectedOption.is_answer ? selectedOption.correct_reason : selectedOption.wrong_reason
}

/** 格式化日期顯示 */
const formatDisplayDate = (dateStr: string) => {
    if (!dateStr) return ''
    const date = new Date(dateStr)
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, '0')
    const d = String(date.getDate()).padStart(2, '0')
    const hh = String(date.getHours()).padStart(2, '0')
    const mm = String(date.getMinutes()).padStart(2, '0')
    return `${y}-${m}-${d} ${hh}:${mm}`
}

const goToCourse = (detail: ApiQuizDetailResponse) => {
    // 過期科目不允許跳轉
    if (isItemExpired(detail)) return

    courseStore.setActiveVideoFile(detail.video_name)
    navigateTo(`/courses/${detail.course_seq}/${detail.subject_string}`)
}

// 監聽快取同步完成事件
watch(() => courseCache.isSyncing.value, (syncing: boolean) => {
    if (!syncing && quizHistoryList.value.length === 0) {
        if (currentKeyword.value) {
            searchQuizRecords(startDate.value, endDate.value, currentKeyword.value)
        } else {
            fetchQuizHistory()
        }
    }
})

// ============ 答案疑義回報 ============

const disputeDialogVisible = ref(false)
const disputeQuestionIndex = ref(0)
const disputeQuestion = ref<ApiQuizQuestion | null>(null)
const disputeSelectedAnswer = ref<string | null>(null)
const disputeReason = ref('')
const disputeSubmitting = ref(false)

/** 開啟疑義回報 Modal */
function openDisputeModal(index: number, question: ApiQuizQuestion) {
    disputeQuestionIndex.value = index
    disputeQuestion.value = question
    disputeSelectedAnswer.value = null
    disputeReason.value = ''
    disputeDialogVisible.value = true
}

/** 送出疑義回報 */
async function submitDispute() {
    if (!disputeSelectedAnswer.value || !disputeReason.value.trim() || disputeSubmitting.value) return
    if (!selectedDetail.value) return

    disputeSubmitting.value = true
    try {
        // 找出學生建議的正確選項 index
        const selectedOptIndex = disputeQuestion.value?.Options.findIndex(opt => opt.id === disputeSelectedAnswer.value) ?? -1
        const selectedOpt = selectedOptIndex >= 0 ? disputeQuestion.value?.Options[selectedOptIndex] : null

        // 學生認為的答案 (例如 A/B/C/D)
        const suggestedAnswer = selectedOptIndex >= 0
            ? String.fromCharCode(65 + selectedOptIndex)
            : String(disputeSelectedAnswer.value)

        // 選項 ID (整數) - 學生作答時選取的選項（非疑義建議的答案），優先使用 option_id；若未作答則 fallback 至建議選項
        const studentAnswer = disputeQuestion.value?.Student_answer
        const userOptIndex = disputeQuestion.value?.Options.findIndex(opt =>
            (studentAnswer != null && studentAnswer !== '') && (
                opt.id === studentAnswer ||
                (opt.option_id != null && String(studentAnswer) === String(opt.option_id))
            )
        ) ?? -1
        const targetOpt = userOptIndex >= 0 ? disputeQuestion.value?.Options[userOptIndex] : selectedOpt
        const targetOptIndex = userOptIndex >= 0 ? userOptIndex : selectedOptIndex
        let optionId = Number(targetOpt?.option_id)
        if (isNaN(optionId) || targetOpt?.option_id == null || targetOpt?.option_id === '') {
            optionId = Number(targetOpt?.id ?? studentAnswer)
        }
        if (isNaN(optionId)) {
            optionId = targetOptIndex + 1
        }

        // 題目 ID (整數) - 使用 question_id
        let questionId = Number(disputeQuestion.value?.question_id)
        if (isNaN(questionId) || questionId === 0) {
            questionId = disputeQuestionIndex.value + 1
        }

        // 從 selectedDetail 取得 course 相關資訊
        const detail = selectedDetail.value
        const names = courseCache.getNames(detail.course_seq, detail.video_name)
        const courseName = names?.lesson || ''

        const payload: ExamReportRequest = {
            type: 'exam',
            video_code: detail.video_name,
            course_name: courseName,
            student_id: authStore.user?.studentpid || '',
            course_seq: detail.course_seq,
            question_id: questionId,
            option_id: optionId,
            suggested_answer: suggestedAnswer,
            reason: disputeReason.value.trim()
        }

        const response = await api.post<ReportApiResponse>('/reports', payload)

        if (response.data?.success) {
            toast.add({
                severity: 'success',
                summary: '回報成功',
                detail: response.data.message || '答案疑義已送出，將由老師進行審核。',
                life: 3000
            })
            disputeDialogVisible.value = false
        } else {
            // 後端原始訊息僅輸出至 console，不顯示給使用者
            console.warn('送出答案疑義回報失敗:', response.data)
            toast.add({
                severity: 'error',
                summary: '回報失敗',
                detail: '送出失敗，請稍後再試。',
                life: 3000
            })
        }
    } catch (e: unknown) {
        console.error('送出答案疑義回報失敗:', e)
        toast.add({
            severity: 'error',
            summary: '回報失敗',
            detail: '送出失敗，請稍後再試。',
            life: 3000
        })
    } finally {
        disputeSubmitting.value = false
    }
}

onMounted(() => {
    fetchQuizHistory()
})
</script>

<style scoped lang="scss">
.quiz-history-tab {
    .tab-header {
        margin-bottom: 1.5rem;

        .tab-title {
            font-size: 1.5rem;
            font-weight: 700;
            color: #0f172a;
            margin: 0 0 0.25rem 0;
        }

        .tab-description {
            font-size: 0.875rem;
            color: #64748b;
            margin: 0;
        }
    }
}

.loading-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 3rem;
    gap: 1rem;
    color: #64748b;
}

.score-excellent {
    font-size: 1.125rem;
    font-weight: 700;
    color: #22c55e;
}

.score-pass {
    font-size: 1.125rem;
    font-weight: 700;
    color: #f97316;
}

.score-fail {
    font-size: 1.125rem;
    font-weight: 700;
    color: #ef4444;
}

.desktop-table {
    display: none;

    @media (min-width: 768px) {
        display: block;
    }
}

.history-paginator {
    margin-top: 0.5rem;
    background: transparent;
    padding: 0;
}

.history-table {
    :deep(.p-datatable-thead > tr > th) {
        background: #f8fafc;
        color: #475569;
        font-weight: 600;
        border-bottom: 1px solid #e2e8f0;
    }

    :deep(.p-datatable-tbody > tr) {
        &:hover {
            background: #f8fafc;
        }
    }

    .view-btn {
        color: #f97316;
        border-color: #f97316;

        &:hover {
            background: rgba(249, 115, 22, 0.1);
        }
    }

    .column-cell-text {
        display: -webkit-box;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        font-size: 15px;
    }
}

.mobile-cards {
    display: flex;
    flex-direction: column;
    gap: 1rem;

    @media (min-width: 768px) {
        display: none;
    }
}

.history-card {
    .card-content {
        display: flex;
        flex-direction: column;
        gap: 1rem;
    }

    .card-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;

        .card-info {
            flex: 1;

            .card-title {
                font-size: 1rem;
                font-weight: 600;
                color: #0f172a;
                margin: 0 0 0.25rem 0;
            }

            .card-course {
                font-size: 0.875rem;
                color: #64748b;
                margin: 0 0 0.25rem 0;
            }

            .card-date {
                font-size: 0.75rem;
                color: #94a3b8;
                margin: 0;
            }
        }

        .card-score {
            font-size: 1.5rem;
            font-weight: 700;
        }
    }

    .card-footer {
        display: flex;
        justify-content: space-between;
        align-items: center;

        .view-btn {
            color: #f97316;
            border-color: #f97316;

            &:hover {
                background: rgba(249, 115, 22, 0.1);
            }
        }
    }
}

.empty-state {
    .empty-content {
        text-align: center;
        padding: 3rem;

        .empty-icon {
            font-size: 3rem;
            color: #cbd5e1;
            margin-bottom: 1rem;
        }

        .empty-text {
            color: #64748b;
            margin: 0;
        }
    }
}

/* ============ Dialog 樣式 ============ */

.dialog-header-info {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 0.5rem;
    padding: 1rem 1.25rem;
    margin-bottom: 1.5rem;

    .header-meta {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 1rem;
        flex-wrap: wrap;

        .meta-text {
            font-size: 1.1rem;
            color: #475569;

            strong {
                color: #0f172a;
            }
        }
    }

    .header-subtitle {
        font-size: 1.1rem;
        color: #64748b;
        margin-bottom: 0.75rem;
    }
}

.question-list {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
}

.question-block {
    border: 1px solid #e2e8f0;
    border-radius: 0.5rem;
    padding: 1.25rem;

    &.block-correct {
        border-color: #22c55e;
    }

    &.block-wrong {
        border-color: #ef4444;
    }
}

.question-header {
    font-size: 0.9rem;
    font-weight: 600;
    color: #475569;
    margin-bottom: 0.75rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.question-text {
    font-size: 0.9rem;
    font-weight: 600;
    color: #0f172a;
    line-height: 1.7;
    margin-bottom: 1rem;
}

.options-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}

.option-item {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    border: 2px solid #e2e8f0;
    border-radius: 0.5rem;
    padding: 0.75rem 1rem;
    font-size: 0.875rem;
    color: #334155;
    line-height: 1.5;

    &.option-correct {
        border-color: #22c55e;
        background: #f0fdf4;

        .option-icon i {
            color: #22c55e;
        }
    }

    &.option-wrong {
        border-color: #ef4444;
        background: #fef2f2;

        .option-icon i {
            color: #ef4444;
        }
    }

    &.option-default {
        .option-icon i {
            color: #94a3b8;
        }
    }
}

.option-icon {
    flex-shrink: 0;
    margin-top: 0.1rem;

    i {
        font-size: 1rem;
    }
}

.option-label {
    flex-shrink: 0;
    font-weight: 600;
    color: #475569;
}

.option-content {
    flex: 1;
}

/* 過期科目樣式 */
.is-expired {
    background-color: #f3f4f6 !important;
    filter: grayscale(60%);
    opacity: 0.7;
}

:deep(.is-expired-row) {
    background-color: #f3f4f6 !important;
    filter: grayscale(60%);
    opacity: 0.7;
}

/* ============ 答案解析 ============ */
.reason-container {
    margin-top: 1rem;

    :deep(.p-message) {
        margin: 0;
        border-radius: 0.5rem;
    }

    .reason-content {
        line-height: 1.5;
        font-size: 0.9rem;
    }
}

/* ============ 答案疑義回報按鈕 ============ */

.dispute-btn-container {
    margin-top: 0.75rem;
    display: flex;
    justify-content: flex-end;
}

.dispute-trigger-btn {
    font-size: 0.8rem !important;
    color: #64748b !important;
    border-color: #cbd5e1 !important;

    &:hover {
        color: #f97316 !important;
        border-color: #f97316 !important;
        background: #fff7ed !important;
    }
}

/* ============ 答案疑義回報 Dialog ============ */

:deep(.dispute-dialog) {
    .p-dialog-header {
        padding: 1.25rem 1.5rem;
        border-bottom: 1px solid #e2e8f0;

        .p-dialog-title {
            font-size: 1.1rem;
            font-weight: 700;
            color: #0f172a;
        }
    }

    .p-dialog-content {
        padding: 1.5rem;
    }
}

/* --- 題目預覽 --- */

.dispute-question-preview {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 0.5rem;
    padding: 1.25rem;
}

.dispute-question-header {
    font-size: 0.9rem;
    font-weight: 600;
    color: #475569;
    margin-bottom: 0.75rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.dispute-question-text {
    font-size: 0.9rem;
    font-weight: 600;
    color: #0f172a;
    line-height: 1.7;
    margin-bottom: 1rem;
}

.dispute-options-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}

.dispute-option-item {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    border: 2px solid #e2e8f0;
    border-radius: 0.5rem;
    padding: 0.75rem 1rem;
    font-size: 0.875rem;
    color: #334155;
    line-height: 1.5;

    &.option-correct {
        border-color: #22c55e;
        background: #f0fdf4;

        .option-icon i {
            color: #22c55e;
        }
    }

    &.option-wrong {
        border-color: #ef4444;
        background: #fef2f2;

        .option-icon i {
            color: #ef4444;
        }
    }

    &.option-default {
        .option-icon i {
            color: #94a3b8;
        }
    }
}

/* --- 回報區塊 --- */

.dispute-report-section {
    padding: 0;
}

.dispute-report-title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 1.05rem;
    font-weight: 700;
    color: #0f172a;
    margin-bottom: 0.375rem;

    i {
        color: #3b82f6;
        font-size: 1.15rem;
    }
}

.dispute-report-desc {
    font-size: 0.85rem;
    color: #64748b;
    margin: 0 0 1.25rem 0;
}

.dispute-field {
    margin-bottom: 1.25rem;
}

.dispute-field-label {
    display: block;
    font-size: 0.9rem;
    font-weight: 600;
    color: #0f172a;
    margin-bottom: 0.5rem;

    .required-mark {
        color: #ef4444;
        margin-left: 0.125rem;
    }
}

.dispute-answer-options {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
    gap: 0.5rem;
}

.dispute-answer-option {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.75rem 1rem;
    border: 2px solid #e2e8f0;
    border-radius: 0.5rem;
    cursor: pointer;
    transition: all 0.15s;
    background: white;

    &:hover {
        border-color: #cbd5e1;
        background: #f8fafc;
    }

    &.selected {
        border-color: #3b82f6;
        background: #eff6ff;
    }

    .dispute-answer-label {
        font-size: 0.9rem;
        font-weight: 600;
        color: #334155;
    }
}

.dispute-textarea {
    width: 100%;
    border-color: #e2e8f0;
    border-radius: 0.5rem;
    font-size: 0.875rem;

    &:focus {
        border-color: #3b82f6;
        box-shadow: 0 0 0 1px #3b82f6;
    }
}

.dispute-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 1.5rem;
    padding-top: 1rem;
    border-top: 1px solid #e2e8f0;
}

.dispute-footer-note {
    font-size: 0.8rem;
    color: #f97316;
    font-weight: 500;
}

.dispute-submit-btn {
    background: #1e3a5f !important;
    border-color: #1e3a5f !important;
    color: white !important;
    font-weight: 600;
    padding: 0.625rem 1.5rem;

    &:hover:not(:disabled) {
        background: #15294a !important;
        border-color: #15294a !important;
    }

    &:disabled {
        opacity: 0.5;
    }
}

@media (prefers-color-scheme: dark) {
    .quiz-history-tab {
        background: white !important;
        background-color: white !important;
    }

    .history-card,
    .empty-state {
        background: white !important;
        background-color: white !important;
    }

    .history-table {
        :deep(.p-datatable-tbody > tr) {
            background: white !important;
            color: #475569 !important;

            &:hover {
                background: #f8fafc !important;
            }
        }

        :deep(.p-datatable-tbody > tr.p-datatable-row-striped) {
            background: #f8fafc !important;
            background-color: #f8fafc !important;
        }
    }
}
</style>
