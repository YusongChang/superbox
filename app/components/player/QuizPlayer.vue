<template>
  <div class="quiz-player">
    <!-- 載入中 -->
    <div v-if="loading" class="loading-state">
      <i class="pi pi-spin pi-spinner" />
      <p>載入測驗中...</p>
    </div>

    <!-- 無測驗 -->
    <div v-else-if="!quiz" class="error-state">
      <div class="empty-icon">
        <i class="pi pi-question-circle" />
      </div>
      <p>目前沒有可用的測驗</p>
      <Button label="使用 AI 生成測驗" icon="pi pi-sparkles" class="ai-gen-btn" :loading="loading" @click="fetchQuiz" />
    </div>

    <!-- 測驗結果（含訂正） -->
    <div v-else-if="result" class="quiz-result-view">
      <!-- 標題列 -->
      <div class="quiz-title-bar">
        <h3>課程測驗</h3>
        <Button label="利用 AI 生成新測驗" icon="pi pi-sparkles" size="small" outlined class="ai-regen-btn" :loading="loading"
          @click="fetchQuiz" />
      </div>

      <!-- 結果摘要 -->
      <div class="result-summary">
        <div class="result-summary-top">
          <h4>測驗結果</h4>
          <div class="result-score-right">
            <span class="result-score-number">{{ result.score }}/100</span>
            <span class="result-score-label">分數</span>
          </div>
        </div>
        <div class="result-meta-box">
          <div class="meta-row">
            <span class="meta-label">測驗紀錄:</span>
            <span>{{ formatSubmittedAt(result.submittedAt) }}</span>
          </div>
          <div class="meta-row">
            正確答案: {{ computedCorrectAnswers }} / {{ computedTotalQuestions }}
          </div>
        </div>
      </div>

      <!-- 題目訂正列表 -->
      <div class="question-list">
        <div v-for="(question, index) in quiz.questions" :key="index" class="question-block"
          :class="getQuestionBlockClass(index)">
          <!-- 題號 + 題型 + 結果 Tag -->
          <div class="question-header">
            <span>{{ Number(index) + 1 }}. 【 單選題 】</span>
            <Tag v-if="getQuestionDetail(index)" :value="getQuestionDetail(index)!.isCorrect ? '正確' : '錯誤'"
              :severity="getQuestionDetail(index)!.isCorrect ? 'success' : 'danger'"
              :icon="getQuestionDetail(index)!.isCorrect ? 'pi pi-check-circle' : 'pi pi-times-circle'" />
          </div>

          <!-- 題目文字 -->
          <div class="question-text">{{ question.Question }}</div>

          <!-- 選項訂正 -->
          <div class="options-list">
            <div v-for="(option, optIndex) in question.Options" :key="option.id" class="option-item"
              :class="getResultOptionClass(index, option.id)">
              <span class="option-icon">
                <i v-if="isCorrectOption(index, option.id)" class="pi pi-check-circle" />
                <i v-else-if="isWrongSelection(index, option.id)" class="pi pi-times-circle" />
                <i v-else class="pi pi-circle" />
              </span>
              <span class="option-label">{{ optionLabels[optIndex] }}</span>
              <span class="option-content">{{ option.text }}</span>
            </div>
          </div>

          <!-- 答案解析 -->
          <div
            v-if="getQuestionDetail(index) && getSelectedOptionReason(question, getQuestionDetail(index)!.userOptionId)"
            class="reason-container mt-4">
            <Message :severity="getQuestionDetail(index)!.isCorrect ? 'success' : 'error'" :closable="false"
              class="reason-message m-0">
              <div class="reason-content flex items-center gap-2">
                <span class="font-bold">{{ getQuestionDetail(index)!.isCorrect ? '正確原因：' : '錯誤原因：' }}</span>
                <span>{{ getSelectedOptionReason(question, getQuestionDetail(index)!.userOptionId) }}</span>
              </div>
            </Message>
          </div>

          <!-- 答案疑義回報按鈕 -->
          <div class="dispute-btn-container">
            <Button label="答案疑義回報" icon="pi pi-question-circle" severity="secondary" outlined size="small"
              class="dispute-trigger-btn" @click="openDisputeModal(index, question)" />
          </div>
        </div>
      </div>

      <!-- 操作按鈕 -->
      <div class="result-actions">
        <!-- <Button label="重新測驗" icon="pi pi-refresh" @click="resetQuiz" class="retry-btn" /> -->
      </div>

      <!-- 答案疑義回報 Modal -->
      <Dialog v-model:visible="disputeDialogVisible" modal header="答案疑義回報" :style="{ width: '48rem', maxWidth: '95vw' }"
        :draggable="false" class="dispute-dialog">
        <!-- 題目訂正內容 -->
        <div v-if="disputeQuestion" class="dispute-question-preview">
          <div class="dispute-question-header">
            <span>第 {{ disputeQuestionIndex + 1 }} 題</span>
            <Tag v-if="getQuestionDetail(disputeQuestionIndex)"
              :value="getQuestionDetail(disputeQuestionIndex)!.isCorrect ? '正確' : '錯誤'"
              :severity="getQuestionDetail(disputeQuestionIndex)!.isCorrect ? 'success' : 'danger'"
              :icon="getQuestionDetail(disputeQuestionIndex)!.isCorrect ? 'pi pi-check-circle' : 'pi pi-times-circle'" />
          </div>
          <div class="dispute-question-text">{{ disputeQuestion.Question }}</div>
          <div class="dispute-options-list">
            <div v-for="(option, optIndex) in disputeQuestion.Options" :key="option.id" class="dispute-option-item"
              :class="getResultOptionClass(disputeQuestionIndex, option.id)">
              <span class="option-icon">
                <i v-if="isCorrectOption(disputeQuestionIndex, option.id)" class="pi pi-check-circle" />
                <i v-else-if="isWrongSelection(disputeQuestionIndex, option.id)" class="pi pi-times-circle" />
                <i v-else class="pi pi-circle" />
              </span>
              <span class="option-label">{{ optionLabels[optIndex] }}</span>
              <span class="option-content">{{ option.text }}</span>
            </div>
          </div>
          <!-- 解析 -->
          <div
            v-if="getQuestionDetail(disputeQuestionIndex) && getSelectedOptionReason(disputeQuestion, getQuestionDetail(disputeQuestionIndex)!.userOptionId)"
            class="reason-container mt-3">
            <Message :severity="getQuestionDetail(disputeQuestionIndex)!.isCorrect ? 'success' : 'error'"
              :closable="false" class="reason-message m-0">
              <div class="reason-content flex items-center gap-2">
                <span class="font-bold">{{ getQuestionDetail(disputeQuestionIndex)!.isCorrect ? '正確原因：' : '錯誤原因：'
                }}</span>
                <span>{{ getSelectedOptionReason(disputeQuestion, getQuestionDetail(disputeQuestionIndex)!.userOptionId)
                }}</span>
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
              <div v-for="(option, optIndex) in disputeQuestion?.Options ?? []" :key="option.id"
                class="dispute-answer-option" :class="{ 'selected': disputeSelectedAnswer === option.id }"
                @click="disputeSelectedAnswer = option.id">
                <RadioButton :modelValue="disputeSelectedAnswer" :value="option.id" :name="'dispute-answer'"
                  @update:modelValue="disputeSelectedAnswer = $event" />
                <span class="dispute-answer-label">{{ optionLabels[optIndex] }}</span>
              </div>
            </div>
          </div>

          <!-- 原因為何 -->
          <div class="dispute-field">
            <label class="dispute-field-label">
              原因為何？
              <span class="required-mark">*</span>
            </label>
            <Textarea v-model="disputeReason" rows="4" placeholder="請說明你認為答案有誤的原因，或提供你的解題方式。" class="dispute-textarea"
              auto-resize />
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

    <!-- 答題介面 -->
    <div v-else class="quiz-form">
      <!-- 標題列 -->
      <div class="quiz-title-bar">
        <h3>課程測驗</h3>
        <Button label="利用 AI 生成新測驗" icon="pi pi-sparkles" size="small" outlined class="ai-regen-btn" :loading="loading"
          @click="fetchQuiz" />
      </div>

      <!-- 進度指示 -->
      <div class="quiz-progress">
        <span>第 {{ currentQuestionIndex + 1 }} / {{ quiz.questions.length }} 題</span>
      </div>

      <!-- 單題顯示 -->
      <div v-if="currentQuestion" class="question-list">
        <div class="question-block">
          <!-- 題號與題型 -->
          <div class="question-header">
            <span>{{ currentQuestionIndex + 1 }}. 【 單選題 】</span>
          </div>

          <!-- 題目文字 -->
          <div class="question-text">{{ currentQuestion.Question }}</div>

          <!-- 選項列表 -->
          <div class="options-list">
            <div v-for="(option, optIndex) in currentQuestion.Options" :key="option.id" class="option-item"
              :class="['option-interactive', { 'option-selected': answers[currentQuestionIndex] === option.id }]"
              @click="selectOption(currentQuestionIndex, option.id)">
              <span class="option-icon">
                <i class="pi" :class="answers[currentQuestionIndex] === option.id ? 'pi-circle-fill' : 'pi-circle'" />
              </span>
              <span class="option-label">{{ optionLabels[optIndex] }}</span>
              <span class="option-content">{{ option.text }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 導覽按鈕 -->
      <div class="form-actions quiz-nav">
        <Button label="上一題" icon="pi pi-arrow-left" severity="secondary" outlined :disabled="currentQuestionIndex === 0"
          @click="goToPrevQuestion" />
        <Button v-if="!isLastQuestion" label="下一題" icon="pi pi-arrow-right" icon-pos="right" severity="secondary"
          outlined :disabled="answers[currentQuestionIndex] == null" @click="goToNextQuestion" />
        <Button v-else label="提交答案" icon="pi pi-check" :loading="submitting" :disabled="!allAnswered" class="submit-btn"
          @click="submitQuiz" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { QuizQuestion, QuizQuestionOption, QuizApiResponse, QuizResult, QuizResultDetail, ExamReportRequest, ReportApiResponse } from '~/types'
import { useAuthStore } from '~/stores/auth'
import { useCourseCache } from '~/composables/useCourseCache'
import { useToast } from 'primevue/usetoast'
import { API_TIMEOUT } from '~/utils/apiPolicy'

const props = defineProps<{
  videoName: string
  subjectString: string
  courseSeq: string | number
  courName?: string // 課程中文(課堂名稱)
  courseName?: string // 相容傳入之課程名稱
}>()

const authStore = useAuthStore()
const courseCache = useCourseCache()
const toast = useToast()

const resolvedCourseName = computed(() => {
  return props.courName || props.courseName || courseCache.getNames(Number(props.courseSeq), props.videoName)?.lesson || ''
})

const optionLabels = ['(A)', '(B)', '(C)', '(D)', '(E)', '(F)']

/** API 回傳的題目陣列 */
const quiz = ref<{ questions: QuizQuestion[] } | null>(null)
/** 使用題目索引作為 key 來記錄作答 */
const answers = ref<Record<number, string>>({})
const result = ref<QuizResult | null>(null)
const loading = ref(false)
const submitting = ref(false)
const currentQuestionIndex = ref(0)
const backendApi = useBackendApi()

/** 目前顯示的題目 */
const currentQuestion = computed(() => {
  if (!quiz.value) return null
  return quiz.value.questions[currentQuestionIndex.value] ?? null
})

/** 是否為最後一題 */
const isLastQuestion = computed(() => {
  if (!quiz.value) return true
  return currentQuestionIndex.value >= quiz.value.questions.length - 1
})

const allAnswered = computed(() => {
  if (!quiz.value) return false
  return quiz.value.questions.every((_: QuizQuestion, index: number) => answers.value[index] != null)
})

function selectOption(questionIndex: number, optionId: string) {
  answers.value[questionIndex] = optionId
}

function goToNextQuestion() {
  if (!quiz.value) return
  // 未作答則不允許前進
  if (answers.value[currentQuestionIndex.value] == null) return
  if (currentQuestionIndex.value < quiz.value.questions.length - 1) {
    currentQuestionIndex.value++
  }
}

function goToPrevQuestion() {
  if (currentQuestionIndex.value > 0) {
    currentQuestionIndex.value--
  }
}

// ============ API ============

/** 透過後端 API 取得測驗題目（僅在按鈕點擊時呼叫） */
const fetchQuiz = async () => {
  loading.value = true
  // 清除先前的作答與結果
  resetQuiz()
  try {
    const res = await backendApi.post<QuizApiResponse>('/exam/questions', {
      video_name: props.videoName
    }, { timeout: API_TIMEOUT.ai })
    if (res.data.success && res.data.data?.length) {
      quiz.value = { questions: res.data.data }
    } else {
      console.error('取得測驗失敗', res.data.message)
      quiz.value = null
    }
  } catch (e) {
    console.error('取得測驗失敗', e)
    quiz.value = null
  } finally {
    loading.value = false
  }
}

/** 提交答案並計算成績（每題 10 分，共 10 題 100 分） */
const submitQuiz = async () => {
  submitting.value = true
  try {
    if (quiz.value) {
      const details: QuizResultDetail[] = quiz.value.questions.map((q: QuizQuestion, index: number) => {
        const userOptionId = answers.value[index] ?? null
        // 找出 is_answer 為 true 的選項作為正確答案
        const correctOption = q.Options.find((opt: QuizQuestionOption) => opt.is_answer)
        const correctOptionId = correctOption?.id ?? ''
        return {
          questionId: String(index),
          userOptionId,
          correctOptionId,
          isCorrect: userOptionId === correctOptionId
        }
      })
      const correctCount = details.filter((d: QuizResultDetail) => d.isCorrect).length
      const total = quiz.value.questions.length

      // 計算百分比總分
      const calculatedScore = total > 0 ? Math.round((correctCount / total) * 100) : 0

      // 準備提交給 API 的題目與作答資料（包含題目 ID 及選項 ID）
      const submitData = quiz.value.questions.map((q: QuizQuestion, index: number) => ({
        ...q,
        question_id: q.question_id,
        Student_answer: answers.value[index] ?? '',
        Options: q.Options.map((opt: QuizQuestionOption) => ({
          ...opt,
          option_id: opt.option_id
        }))
      }))

      // 發送 API 請求
      try {
        const response = await backendApi.post('/exam/results', {
          subject_string: String(props.subjectString),
          studentpid: authStore.user?.studentpid || '',
          student_name: authStore.user?.name || '',
          course_seq: Number(props.courseSeq),
          video_name: props.videoName,
          score: calculatedScore,
          data: submitData
        })

        if (!response.data || !response.data.success) {
          console.error('API 回傳失敗:', response.data)
        }
      } catch (apiError) {
        console.error('API 提交測驗失敗:', apiError)
      }

      // 無論 API 成功與否，皆在本地端顯示訂正畫面
      result.value = {
        id: `result-${Date.now()}`,
        quizId: '',
        studentId: authStore.user?.studentpid || '',
        score: calculatedScore,
        submittedAt: new Date().toISOString(),
        correctAnswers: correctCount,
        totalQuestions: total,
        details
      }
    }
  } catch (e) {
    console.error('提交測驗發生非預期錯誤:', e)
  } finally {
    submitting.value = false
  }
}

const resetQuiz = () => {
  answers.value = {}
  result.value = null
  currentQuestionIndex.value = 0
}

// 當影片切換時，清除測驗資料並回到「生成測驗」狀態
watch(() => props.videoName, () => {
  resetQuiz()
  quiz.value = null
})

// ============ 結果訂正輔助方法 ============

/** 計算答對題數（從 details 推導） */
const computedCorrectAnswers = computed(() => {
  if (result.value?.correctAnswers != null) return result.value.correctAnswers
  return result.value?.details?.filter((d: QuizResultDetail) => d.isCorrect).length ?? 0
})

/** 計算總題數 */
const computedTotalQuestions = computed(() => {
  if (result.value?.totalQuestions != null) return result.value.totalQuestions
  return quiz.value?.questions?.length ?? 0
})

/** 取得某題的作答對照（使用題目索引） */
function getQuestionDetail(questionIndex: number): QuizResultDetail | undefined {
  return result.value?.details?.find((d: QuizResultDetail) => d.questionId === String(questionIndex))
}

/** 題目卡片的邊框 class（結果模式） */
function getQuestionBlockClass(questionIndex: number) {
  const detail = getQuestionDetail(questionIndex)
  if (!detail) return ''
  return detail.isCorrect ? 'block-correct' : 'block-wrong'
}

/** 選項的訂正 class */
function getResultOptionClass(questionIndex: number, optionId: string) {
  const detail = getQuestionDetail(questionIndex)
  if (!detail) return 'option-default'
  if (optionId === detail.correctOptionId) return 'option-correct'
  if (optionId === detail.userOptionId && optionId !== detail.correctOptionId) return 'option-wrong'
  return 'option-default'
}

/** 是否為正確答案選項 */
function isCorrectOption(questionIndex: number, optionId: string): boolean {
  const detail = getQuestionDetail(questionIndex)
  return detail?.correctOptionId === optionId
}

/** 是否為使用者選錯的選項 */
function isWrongSelection(questionIndex: number, optionId: string): boolean {
  const detail = getQuestionDetail(questionIndex)
  if (!detail) return false
  return detail.userOptionId === optionId && optionId !== detail.correctOptionId
}

/** 取得該選項的解析（正確或錯誤原因） */
function getSelectedOptionReason(question: QuizQuestion, userOptionId: string | null): string | undefined {
  if (!userOptionId) return undefined
  const selectedOption = question.Options.find((opt: QuizQuestionOption) => opt.id === userOptionId)
  if (!selectedOption) return undefined

  if (selectedOption.is_answer) {
    return selectedOption.correct_reason
  } else {
    return selectedOption.wrong_reason
  }
}

/** 格式化提交時間 */
function formatSubmittedAt(dateStr: string): string {
  try {
    const d = new Date(dateStr)
    return d.toLocaleString('zh-TW')
  } catch {
    return dateStr
  }
}

// ============ 答案疑義回報 ============

const disputeDialogVisible = ref(false)
const disputeQuestionIndex = ref(0)
const disputeQuestion = ref<QuizQuestion | null>(null)
const disputeSelectedAnswer = ref<string | null>(null)
const disputeReason = ref('')
const disputeSubmitting = ref(false)

/** 開啟疑義回報 Modal */
function openDisputeModal(index: number, question: QuizQuestion) {
  disputeQuestionIndex.value = index
  disputeQuestion.value = question
  disputeSelectedAnswer.value = null
  disputeReason.value = ''
  disputeDialogVisible.value = true
}

/** 送出疑義回報 */
async function submitDispute() {
  if (!disputeSelectedAnswer.value || !disputeReason.value.trim() || disputeSubmitting.value) return

  disputeSubmitting.value = true
  try {
    // 找出學生建議的正確選項 index
    const selectedOptIndex = disputeQuestion.value?.Options.findIndex(opt => opt.id === disputeSelectedAnswer.value) ?? -1

    // 學生認為正確答案 (例如 A/B/C/D)
    const suggestedAnswer = selectedOptIndex >= 0
      ? String.fromCharCode(65 + selectedOptIndex)
      : String(disputeSelectedAnswer.value)

    // 選項 ID (整數) - 學生作答時選擇的選項（非疑義建議的答案），優先使用 option_id
    const userOptionId = getQuestionDetail(disputeQuestionIndex.value)?.userOptionId ?? null
    const userOptIndex = disputeQuestion.value?.Options.findIndex(opt => opt.id === userOptionId) ?? -1
    const userOpt = userOptIndex >= 0 ? disputeQuestion.value?.Options[userOptIndex] : null
    let optionId = Number(userOpt?.option_id)
    if (isNaN(optionId) || userOpt?.option_id == null || userOpt?.option_id === 0) {
      optionId = Number(userOpt?.id ?? userOptionId)
    }
    if (isNaN(optionId)) {
      optionId = userOptIndex + 1
    }

    // 題目 ID (整數) - 使用 question_id
    let questionId = Number(disputeQuestion.value?.question_id)
    if (isNaN(questionId) || questionId === 0) {
      questionId = disputeQuestionIndex.value + 1
    }

    const payload: ExamReportRequest = {
      type: 'exam',
      video_code: props.videoName,
      course_name: resolvedCourseName.value,
      student_id: authStore.user?.studentpid || '',
      course_seq: Number(props.courseSeq),
      question_id: questionId,
      option_id: optionId, // 作答選擇的選項ID
      suggested_answer: suggestedAnswer,
      reason: disputeReason.value.trim()
    }

    const response = await backendApi.post<ReportApiResponse>('/reports', payload)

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
  } catch (e: any) {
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
</script>

<style scoped lang="scss">
.quiz-player {
  padding: 1.5rem;
  background: var(--c-surface);
  border-radius: 8px;
  min-height: 400px;
  border: 1px solid var(--c-border-light);
}

/* ============ 載入 / 空狀態 ============ */

.loading-state,
.error-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 300px;
  gap: 1rem;
  color: var(--c-text-2);
}

.empty-icon {
  font-size: 3rem;
  color: var(--c-text-muted);
}

.ai-gen-btn,
.ai-regen-btn {
  background: var(--c-primary);
  border-color: var(--c-primary);
  color: var(--c-text-inverse);

  &:hover {
    background: var(--c-primary-mid);
    border-color: var(--c-primary-mid);
    color: var(--c-text-inverse);
  }
}

/* ============ 標題列 ============ */

.quiz-title-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.5rem;
  border-bottom: 1px solid var(--c-border);
  padding-bottom: 1rem;

  h3 {
    margin: 0;
    font-size: 1.1rem;
    font-weight: 700;
    color: var(--c-text);
  }
}

/* ============ 題目列表（答題 + 訂正共用） ============ */

.question-list {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.question-block {
  border: 1px solid var(--c-border);
  border-radius: 0.5rem;
  padding: 1.25rem;

  &.block-correct {
    border-color: var(--c-success-mid);
  }

  &.block-wrong {
    border-color: var(--c-danger-mid);
  }
}

.question-header {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--c-text-2);
  margin-bottom: 0.75rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.question-text {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--c-text);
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
  border: 2px solid var(--c-border);
  border-radius: 0.5rem;
  padding: 0.75rem 1rem;
  font-size: 0.875rem;
  color: var(--c-text);
  line-height: 1.5;

  /* 答題模式 — 可互動 */
  &.option-interactive {
    cursor: pointer;
    transition: all 0.15s;

    &:hover {
      border-color: var(--c-border-strong);
      background: var(--c-bg);
    }
  }

  /* 答題模式 — 已選取 */
  &.option-selected {
    border-color: var(--c-primary);
    background: var(--c-primary-light);

    .option-icon i {
      color: var(--c-primary);
    }
  }

  /* 訂正模式 — 正確 */
  &.option-correct {
    border-color: var(--c-success-mid);
    background: var(--c-success-xl);

    .option-icon i {
      color: var(--c-success);
    }
  }

  /* 訂正模式 — 選錯 */
  &.option-wrong {
    border-color: var(--c-danger-mid);
    background: var(--c-danger-xl);

    .option-icon i {
      color: var(--c-danger);
    }
  }

  /* 訂正模式 — 預設 */
  &.option-default {
    .option-icon i {
      color: var(--c-text-muted);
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
  color: var(--c-text-2);
}

.option-content {
  flex: 1;
}

/* ============ 進度指示 ============ */

.quiz-progress {
  text-align: center;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--c-text-2);
  margin-bottom: 1.25rem;
}

/* ============ 提交 / 導覽按鈕（答題模式） ============ */

.form-actions {
  margin-top: 2rem;
  padding-top: 1.5rem;
  border-top: 1px solid var(--c-border);
  text-align: right;

  &.quiz-nav {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .submit-btn {
    background: var(--c-primary);
    border-color: var(--c-primary);
    padding: 0.75rem 2rem;
    font-size: 1rem;

    &:hover:not(:disabled) {
      background: var(--c-primary-mid);
      border-color: var(--c-primary-mid);
    }
  }
}

/* ============ 結果摘要 ============ */

.result-summary {
  background: var(--c-success-xl);
  border: 2px solid var(--c-success-mid);
  border-radius: 0.5rem;
  padding: 1.5rem;
  margin-bottom: 1.5rem;
}

.result-summary-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1rem;

  h4 {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--c-text);
  }
}

.result-score-right {
  text-align: right;
  flex-shrink: 0;

  .result-score-number {
    display: block;
    font-size: 1.75rem;
    font-weight: 800;
    color: var(--c-success);
  }

  .result-score-label {
    font-size: 0.85rem;
    color: var(--c-text-2);
  }
}

.result-meta-box {
  font-size: 0.875rem;
  color: var(--c-text-2);
  background: var(--c-surface);
  border-radius: 0.5rem;
  padding: 1rem;
  line-height: 1.6;

  .meta-row {
    display: flex;
    align-items: center;
    gap: 0.375rem;
  }

  .meta-label {
    font-weight: 600;
  }
}

/* ============ 結果操作按鈕 ============ */

.result-actions {
  display: flex;
  justify-content: center;
  gap: 1rem;
  margin-top: 2rem;
  padding-top: 1.5rem;
  border-top: 1px solid var(--c-border);

  .retry-btn {
    background: var(--c-primary);
    border-color: var(--c-primary);

    &:hover {
      background: var(--c-primary-mid);
      border-color: var(--c-primary-mid);
    }
  }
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
  color: var(--c-text-2) !important;
  border-color: var(--c-border-strong) !important;

  &:hover {
    color: var(--c-primary) !important;
    border-color: var(--c-primary) !important;
    background: var(--c-primary-light) !important;
  }
}

/* ============ 答案疑義回報 Dialog ============ */

:deep(.dispute-dialog) {
  .p-dialog-header {
    padding: 1.25rem 1.5rem;
    border-bottom: 1px solid var(--c-border);

    .p-dialog-title {
      font-size: 1.1rem;
      font-weight: 700;
      color: var(--c-text);
    }
  }

  .p-dialog-content {
    padding: 1.5rem;
  }
}

/* --- 題目預覽 --- */

.dispute-question-preview {
  background: var(--c-bg);
  border: 1px solid var(--c-border);
  border-radius: 0.5rem;
  padding: 1.25rem;
}

.dispute-question-header {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--c-text-2);
  margin-bottom: 0.75rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.dispute-question-text {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--c-text);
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
  border: 2px solid var(--c-border);
  border-radius: 0.5rem;
  padding: 0.75rem 1rem;
  font-size: 0.875rem;
  color: var(--c-text);
  line-height: 1.5;

  &.option-correct {
    border-color: var(--c-success-mid);
    background: var(--c-success-xl);

    .option-icon i {
      color: var(--c-success);
    }
  }

  &.option-wrong {
    border-color: var(--c-danger-mid);
    background: var(--c-danger-xl);

    .option-icon i {
      color: var(--c-danger);
    }
  }

  &.option-default {
    .option-icon i {
      color: var(--c-text-muted);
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
  color: var(--c-text);
  margin-bottom: 0.375rem;

  i {
    color: var(--c-info);
    font-size: 1.15rem;
  }
}

.dispute-report-desc {
  font-size: 0.85rem;
  color: var(--c-text-2);
  margin: 0 0 1.25rem 0;
}

.dispute-field {
  margin-bottom: 1.25rem;
}

.dispute-field-label {
  display: block;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--c-text);
  margin-bottom: 0.5rem;

  .required-mark {
    color: var(--c-danger);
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
  border: 2px solid var(--c-border);
  border-radius: 0.5rem;
  cursor: pointer;
  transition: all 0.15s;
  background: var(--c-surface);

  &:hover {
    border-color: var(--c-border-strong);
    background: var(--c-bg);
  }

  &.selected {
    border-color: var(--c-primary);
    background: var(--c-primary-light);
  }

  .dispute-answer-label {
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--c-text);
  }
}

.dispute-textarea {
  width: 100%;
  border-color: var(--c-border);
  border-radius: 0.5rem;
  font-size: 0.875rem;

  &:focus {
    border-color: var(--c-primary);
    box-shadow: 0 0 0 1px var(--c-primary);
  }
}

.dispute-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 1.5rem;
  padding-top: 1rem;
  border-top: 1px solid var(--c-border);
}

.dispute-footer-note {
  font-size: 0.8rem;
  color: var(--c-warning-dark);
  font-weight: 500;
}

.dispute-submit-btn {
  background: var(--c-primary) !important;
  border-color: var(--c-primary) !important;
  color: var(--c-text-inverse) !important;
  font-weight: 600;
  padding: 0.625rem 1.5rem;

  &:hover:not(:disabled) {
    background: var(--c-primary-mid) !important;
    border-color: var(--c-primary-mid) !important;
  }

  &:disabled {
    opacity: 0.5;
  }
}
</style>