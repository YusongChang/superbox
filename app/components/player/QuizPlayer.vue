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
        </div>
      </div>

      <!-- 操作按鈕 -->
      <div class="result-actions">
        <!-- <Button label="重新測驗" icon="pi pi-refresh" @click="resetQuiz" class="retry-btn" /> -->
      </div>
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
import type { QuizQuestion, QuizQuestionOption, QuizApiResponse, QuizResult, QuizResultDetail } from '~/types'
import { useAuthStore } from '~/stores/auth'

const props = defineProps<{
  videoName: string
  subjectString: string
  courseSeq: string | number
}>()

const authStore = useAuthStore()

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
    })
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

      // 準備提交給 API 的題目與作答資料
      const submitData = quiz.value.questions.map((q: QuizQuestion, index: number) => ({
        ...q,
        Student_answer: answers.value[index] ?? ''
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
</script>

<style scoped lang="scss">
.quiz-player {
  padding: 1.5rem;
  background: white;
  border-radius: 8px;
  min-height: 400px;
  border: 1px solid #f1f5f9;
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
  color: #64748b;
}

.empty-icon {
  font-size: 3rem;
  color: #e2e8f0;
}

.ai-gen-btn,
.ai-regen-btn {
  background: #f97316;
  border-color: #f97316;
  color: white;

  &:hover {
    background: #ea580c;
    border-color: #ea580c;
    color: white;
  }
}

/* ============ 標題列 ============ */

.quiz-title-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.5rem;
  border-bottom: 1px solid #e2e8f0;
  padding-bottom: 1rem;

  h3 {
    margin: 0;
    font-size: 1.1rem;
    font-weight: 700;
    color: #0f172a;
  }
}

/* ============ 題目列表（答題 + 訂正共用） ============ */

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

  /* 答題模式 — 可互動 */
  &.option-interactive {
    cursor: pointer;
    transition: all 0.15s;

    &:hover {
      border-color: #cbd5e1;
      background: #f8fafc;
    }
  }

  /* 答題模式 — 已選取 */
  &.option-selected {
    border-color: #f97316;
    background: #fff7ed;

    .option-icon i {
      color: #f97316;
    }
  }

  /* 訂正模式 — 正確 */
  &.option-correct {
    border-color: #22c55e;
    background: #f0fdf4;

    .option-icon i {
      color: #22c55e;
    }
  }

  /* 訂正模式 — 選錯 */
  &.option-wrong {
    border-color: #ef4444;
    background: #fef2f2;

    .option-icon i {
      color: #ef4444;
    }
  }

  /* 訂正模式 — 預設 */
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

/* ============ 進度指示 ============ */

.quiz-progress {
  text-align: center;
  font-size: 0.9rem;
  font-weight: 600;
  color: #475569;
  margin-bottom: 1.25rem;
}

/* ============ 提交 / 導覽按鈕（答題模式） ============ */

.form-actions {
  margin-top: 2rem;
  padding-top: 1.5rem;
  border-top: 1px solid #e2e8f0;
  text-align: right;

  &.quiz-nav {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .submit-btn {
    background: #f97316;
    border-color: #f97316;
    padding: 0.75rem 2rem;
    font-size: 1rem;

    &:hover:not(:disabled) {
      background: #ea580c;
      border-color: #ea580c;
    }
  }
}

/* ============ 結果摘要 ============ */

.result-summary {
  background: #f0fdf4;
  border: 2px solid #22c55e;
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
    color: #0f172a;
  }
}

.result-score-right {
  text-align: right;
  flex-shrink: 0;

  .result-score-number {
    display: block;
    font-size: 1.75rem;
    font-weight: 800;
    color: #16a34a;
  }

  .result-score-label {
    font-size: 0.85rem;
    color: #475569;
  }
}

.result-meta-box {
  font-size: 0.875rem;
  color: #475569;
  background: white;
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
  border-top: 1px solid #e2e8f0;

  .retry-btn {
    background: #f97316;
    border-color: #f97316;

    &:hover {
      background: #ea580c;
      border-color: #ea580c;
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
</style>