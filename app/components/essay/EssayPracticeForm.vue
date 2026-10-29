<template>
  <div data-testid="essay-practice-form" class="essay-practice-form">
    <div v-if="loading" data-testid="essay-form-loading" class="essay-state">
      <ProgressSpinner style="width: 36px; height: 36px" stroke-width="4" />
      <p>載入中...</p>
    </div>

    <div v-else-if="loadError" data-testid="essay-load-error" class="essay-state">
      <p>無法取得可練習的科目，請稍後再試</p>
      <Button
        data-testid="essay-reload"
        label="重新載入"
        icon="pi pi-refresh"
        severity="secondary"
        @click="loadSubjects"
      />
    </div>

    <p v-else-if="!available" data-testid="essay-unavailable" class="essay-state">
      此功能尚未開放
    </p>

    <p v-else-if="subjects.length === 0" data-testid="essay-empty" class="essay-state">
      目前沒有可練習的申論題
    </p>

    <template v-else>
      <div class="essay-selects">
        <div class="essay-field">
          <label for="essay-subject">科目</label>
          <Select
            v-model="subjectCode"
            input-id="essay-subject"
            data-testid="essay-subject-select"
            :options="subjectOptions"
            option-label="label"
            option-value="value"
            placeholder="選擇科目"
            @update:model-value="onSubjectChange"
          />
        </div>
        <div class="essay-field">
          <label for="essay-exam">試卷</label>
          <Select
            v-model="examId"
            input-id="essay-exam"
            data-testid="essay-exam-select"
            :options="examOptions"
            option-label="label"
            option-value="value"
            placeholder="選擇試卷"
            :disabled="!subjectCode"
            @update:model-value="onExamChange"
          />
        </div>
        <div class="essay-field">
          <label for="essay-question">題目</label>
          <Select
            v-model="questionId"
            input-id="essay-question"
            data-testid="essay-question-select"
            :options="questionOptions"
            option-label="label"
            option-value="value"
            placeholder="選擇題目"
            :loading="loadingQuestions"
            :disabled="!examId || loadingQuestions"
          />
        </div>
      </div>

      <!-- 題目全文：Markdown 一律經 renderSafeMarkdown，且只在 client 渲染 -->
      <ClientOnly>
        <div
          v-if="selectedQuestion"
          data-testid="essay-question-text"
          class="essay-question markdown-body"
          v-html="renderSafeMarkdown(selectedQuestion.question_text)"
        />
      </ClientOnly>

      <div class="essay-answer">
        <label for="essay-answer-input">我的作答</label>
        <Textarea
          id="essay-answer-input"
          v-model="answer"
          data-testid="essay-answer-input"
          rows="10"
          auto-resize
          placeholder="請輸入作答內容（純文字）"
          :disabled="submitting"
        />
        <div class="essay-answer-foot">
          <span
            data-testid="essay-char-count"
            class="essay-char-count"
            :class="{ 'is-over': overLimit }"
          >{{ charCount }} / {{ ESSAY_MAX_CHARS }}</span>
          <Button
            data-testid="essay-submit"
            label="送出批改"
            icon="pi pi-send"
            :loading="submitting"
            :disabled="!canSubmit"
            @click="onSubmit"
          />
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { useToast } from 'primevue/usetoast'
import { EssayApiError, useEssayApi } from '~/composables/useEssayApi'
import { ESSAY_MAX_CHARS, countChars } from '~/utils/essay'
import { renderSafeMarkdown } from '~/utils/safeMarkdown'
import type { EssayQuestion, EssaySubjectOption } from '~/types/essay'

/**
 * AI 申論批改的作答表單
 * 依序選科目、試卷、題目，輸入作答後送出；送出成功只通知父層，批改結果由作答紀錄顯示。
 */
const emit = defineEmits<{
  /** 送出成功，帶出新作答紀錄的 id */
  submitted: [submissionId: number]
  /** 送出逾時或斷線，不確定伺服器是否已收到；父層應重新載入作答紀錄 */
  'submit-uncertain': []
}>()

const FALLBACK_MESSAGE = '系統忙碌中請稍後再試'
const UNCERTAIN_MESSAGE = '送出結果未確定，請查看下方作答紀錄確認是否已送出'
const QUESTION_LABEL_CHARS = 30

const toast = useToast()
const { fetchSubjects, fetchQuestions, submit } = useEssayApi()

const loading = ref(true)
const available = ref(true)
// 取得科目失敗（不同於「沒有可練習的題目」），顯示錯誤狀態與重新載入按鈕
const loadError = ref(false)
const subjects = ref<EssaySubjectOption[]>([])
const questions = ref<EssayQuestion[]>([])
const loadingQuestions = ref(false)
const submitting = ref(false)

const subjectCode = ref<string | null>(null)
const examId = ref<number | null>(null)
const questionId = ref<number | null>(null)
const answer = ref('')

// 換試卷時，舊試卷的題目請求若較晚回來要丟棄
let questionSeq = 0

const showError = (error: unknown, summary: string) => {
  const detail = error instanceof Error && error.message ? error.message : FALLBACK_MESSAGE
  toast.add({ severity: 'error', summary, detail, life: 5000 })
}

const subjectOptions = computed(() =>
  subjects.value.map((s) => ({ label: s.subject_name, value: s.subject_code })),
)

const examOptions = computed(() => {
  const subject = subjects.value.find((s) => s.subject_code === subjectCode.value)
  return (subject?.exams ?? []).map((e) => ({ label: e.title, value: e.exam_id }))
})

// 題目選單：題號加上題目前 30 字（換行與連續空白壓成一個空白）
const questionLabel = (q: EssayQuestion): string => {
  const text = [...q.question_text.replace(/\s+/g, ' ').trim()]
  const head = text.slice(0, QUESTION_LABEL_CHARS).join('')
  return `${q.question_no} ${head}${text.length > QUESTION_LABEL_CHARS ? '…' : ''}`
}

const questionOptions = computed(() =>
  questions.value.map((q) => ({ label: questionLabel(q), value: q.question_id })),
)

const selectedQuestion = computed(
  () => questions.value.find((q) => q.question_id === questionId.value) ?? null,
)

const charCount = computed(() => countChars(answer.value))
const overLimit = computed(() => charCount.value > ESSAY_MAX_CHARS)
const canSubmit = computed(
  () =>
    !submitting.value &&
    questionId.value !== null &&
    charCount.value > 0 &&
    charCount.value <= ESSAY_MAX_CHARS,
)

const resetQuestions = () => {
  questionSeq++
  questions.value = []
  questionId.value = null
  loadingQuestions.value = false
}

const onSubjectChange = () => {
  examId.value = null
  resetQuestions()
}

const onExamChange = async (value: number | null) => {
  resetQuestions()
  if (value === null) return
  const seq = questionSeq
  loadingQuestions.value = true
  try {
    const list = await fetchQuestions(value)
    if (seq !== questionSeq) return
    questions.value = list
    // 只有一題時直接選好
    if (list.length === 1) questionId.value = list[0]!.question_id
  } catch (error) {
    if (seq !== questionSeq) return
    showError(error, '無法取得題目')
  } finally {
    if (seq === questionSeq) loadingQuestions.value = false
  }
}

const onSubmit = async () => {
  if (!canSubmit.value || questionId.value === null) return
  submitting.value = true
  try {
    const submissionId = await submit(questionId.value, answer.value)
    answer.value = ''
    toast.add({ severity: 'success', summary: '已送出，批改中', life: 3000 })
    emit('submitted', submissionId)
  } catch (error) {
    if (error instanceof EssayApiError && error.status === 0) {
      // 逾時或斷線：作答保留，伺服器可能已收到，請使用者看紀錄確認
      toast.add({ severity: 'warn', summary: UNCERTAIN_MESSAGE, life: 8000 })
      emit('submit-uncertain')
    } else {
      showError(error, '送出失敗')
    }
  } finally {
    submitting.value = false
  }
}

const loadSubjects = async () => {
  loading.value = true
  loadError.value = false
  try {
    const result = await fetchSubjects()
    available.value = result.available
    subjects.value = result.subjects
  } catch {
    loadError.value = true
    subjects.value = []
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void loadSubjects()
})
</script>

<style scoped lang="scss">
.essay-practice-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.essay-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  padding: 1.5rem 0;
  color: var(--c-text-muted);
  text-align: center;
}

.essay-selects {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;

  @media (max-width: 768px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.essay-field,
.essay-answer {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  min-width: 0;

  label {
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--c-text-2);
  }
}

.essay-question {
  padding: 1rem;
  border: 1px solid var(--c-border);
  border-radius: var(--r-md);
  background: var(--c-surface-2);
  color: var(--c-text);
  line-height: 1.7;
  overflow-x: auto;

  :deep(table) {
    border-collapse: collapse;
    margin: 0.5rem 0;
  }

  :deep(th),
  :deep(td) {
    border: 1px solid var(--c-border);
    padding: 0.375rem 0.625rem;
  }

  :deep(p) {
    margin: 0 0 0.5rem;
  }

  :deep(p:last-child) {
    margin-bottom: 0;
  }
}

.essay-answer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.essay-char-count {
  font-size: 0.875rem;
  color: var(--c-text-muted);

  &.is-over {
    color: var(--c-danger);
    font-weight: 600;
  }
}
</style>
