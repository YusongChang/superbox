<template>
  <Dialog v-model:visible="visible" modal :draggable="false" :closable="!isSending" :close-on-escape="!isSending"
    :style="{ width: '40rem', maxWidth: '95vw' }" class="opinion-detail-dialog" data-testid="opinion-detail-dialog">
    <template #header>
      <div class="opinion-header-title">
        <i class="pi pi-envelope" aria-hidden="true" />
        <span>問題反應</span>
      </div>
    </template>

    <div v-if="isLoading" class="opinion-state">
      <i class="pi pi-spin pi-spinner" aria-hidden="true" />
      <span>載入中...</span>
    </div>

    <div v-else-if="loadFailed" class="opinion-state">載入失敗，請稍後再試。</div>

    <div v-else-if="record" class="opinion-detail-body">
      <dl class="opinion-meta" data-testid="opinion-detail-meta">
        <div class="opinion-meta-item">
          <dt>問題分類</dt>
          <dd data-testid="opinion-detail-category">{{ categoryText }}</dd>
        </div>
        <div class="opinion-meta-item">
          <dt>處理狀態</dt>
          <dd data-testid="opinion-detail-status">{{ statusLabel }}</dd>
        </div>
      </dl>

      <!-- 對話面板：配色與版面比照 AI 助教視窗 -->
      <div class="chat-panel">
        <!-- 對話區域 -->
        <div ref="chatAreaRef" class="chat-area" data-testid="opinion-chat-area">
          <div v-if="isPaging" class="chat-paging" data-testid="opinion-paging">
            <i class="pi pi-spin pi-spinner" aria-hidden="true" />
          </div>
          <div v-else class="messages-container">
            <div v-for="message in messages" :key="message.id" class="chat-bubble"
              :class="message.role === 'user' ? 'user' : 'service'" :data-role="message.role"
              data-testid="opinion-message">
              <div class="bubble-label">
                <i :class="message.role === 'user' ? 'pi pi-user' : 'pi pi-headphones'" aria-hidden="true" />
                <span class="bubble-name">{{ message.role === 'user' ? '你' : '客服' }}</span>
                <span class="bubble-time" data-testid="opinion-message-time">{{ message.time }}</span>
              </div>
              <div class="bubble-content">{{ message.content }}</div>
            </div>

            <p v-if="showNoReply" class="no-reply" data-testid="opinion-no-reply">客服尚未回覆</p>
          </div>
        </div>

        <Paginator :first="firstOffset" :rows="rowsPerPage" :total-records="totalMessages"
          :rows-per-page-options="[20, 50, 100]" class="chat-paginator" data-testid="opinion-detail-paginator"
          @page="onPageChange" />

        <!-- 輸入區域：留言 -->
        <div class="input-area">
          <div class="input-wrapper">
            <Textarea v-model="draft" rows="1" :maxlength="MAX_LENGTH" :disabled="isSending" auto-resize
              placeholder="留言..." class="message-input" aria-label="留言" data-testid="opinion-detail-input"
              @keydown.enter="onEnter" />
            <span class="char-count">{{ draft.length }} / {{ MAX_LENGTH }}</span>
          </div>
          <div class="input-footer">
            <Button :icon="isSending ? 'pi pi-spin pi-spinner' : 'pi pi-send'" :disabled="!canSend" aria-label="送出留言"
              class="send-btn" data-testid="opinion-detail-send" @click="send" />
          </div>
        </div>
      </div>
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import { useToast } from 'primevue/usetoast'
import { useAuthStore } from '~/stores/auth'
import { categoryPathLabel } from '~/utils/opinionCategories'
import type {
  OpinionMessage,
  OpinionMessageCreateResponse,
  OpinionMessagesResponse,
  OpinionRecord,
  PaginatorPageEvent
} from '~/types'

/**
 * 問題反應詳情
 * 開啟時呼叫 4.6 留言列表（GET /reports/{id}/messages），由後端分頁，先取得最後一頁（最新的留言）；
 * 問題分類與處理狀態直接用列表傳進來的那一筆，不另外呼叫詳情。
 * 學員可在底部輸入區留言（呼叫 4.7，結案後也可以），送出後處理狀態回到處理中，並重新取得最後一頁。
 */
const props = defineProps<{
  /** 要顯示的問題反應（列表那一筆）；null 時不載入 */
  record: OpinionRecord | null
}>()

const emit = defineEmits<{
  /** 這次開啟期間送出過留言，視窗關閉時通知列表重新取得 */
  messaged: []
}>()

const visible = defineModel<boolean>('visible', { default: false })

/** 對話紀錄中的一則留言（畫面用） */
interface ChatMessage {
  id: number
  /** user：學員（你）；service：客服 */
  role: 'user' | 'service'
  content: string
  time: string
}

const api = useBackendApi()
const authStore = useAuthStore()
const toast = useToast()

const MAX_LENGTH = 500
const DEFAULT_ROWS = 20

const chatAreaRef = ref<HTMLDivElement | null>(null)
const isLoading = ref(false)
const loadFailed = ref(false)
/** 換頁中：只有對話區顯示轉圈圖示，其他保留 */
const isPaging = ref(false)

/** 目前這一頁的留言（由舊到新） */
const items = ref<OpinionMessage[]>([])
const totalMessages = ref(0)
const currentPage = ref(1)
const lastPage = ref(1)
const rowsPerPage = ref(DEFAULT_ROWS)

/** 本次開啟期間送出留言後，後端回傳的處理狀態；null 表示沿用列表的資料 */
const statusOverride = ref<{ status: number, status_label: string } | null>(null)
/** 本次開啟期間是否送出過留言，關閉時決定要不要通知列表 */
let hasSent = false
/** 每次開啟、換頁、重新取得都會遞增，舊請求的結果不會覆蓋新的 */
let requestSeq = 0
/** 每次開啟、關閉都會遞增；送出中視窗被關閉或重新開啟時，用來忽略舊請求的結果 */
let openSeq = 0

/** 輸入框裡尚未送出的留言；關閉視窗時直接丟掉 */
const draft = ref('')
const isSending = ref(false)

/** 「大類 › 細項」；分類功能上線前的舊資料顯示「未分類」 */
const categoryText = computed(() => categoryPathLabel(props.record ?? {}))
const statusLabel = computed(() => statusOverride.value?.status_label ?? props.record?.status_label ?? '')

/** 後端時間 YYYY-MM-DD HH:mm:ss 轉成 YYYY-MM-DD HH:mm；格式不認得時原樣顯示 */
function formatTime(value: string): string {
  const date = new Date(value.replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return value
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 學員的留言在右邊、顯示「你」；其餘（客服與不認得的身分）一律當成客服 */
const messages = computed<ChatMessage[]>(() => items.value.map(item => ({
  id: item.id,
  role: item.sender_type === 'student' ? 'user' : 'service',
  content: item.content,
  time: formatTime(item.created_at)
})))

const firstOffset = computed(() => (currentPage.value - 1) * rowsPerPage.value)

/** 在最後一頁、而且最新一則是學員留言時，提示客服還沒回覆 */
const showNoReply = computed(() =>
  currentPage.value >= lastPage.value && messages.value.at(-1)?.role === 'user'
)

const canSend = computed(() => draft.value.trim().length > 0 && !isSending.value)

function scrollToBottom() {
  nextTick(() => {
    if (chatAreaRef.value) chatAreaRef.value.scrollTop = chatAreaRef.value.scrollHeight
  })
}

function scrollToTop() {
  nextTick(() => {
    if (chatAreaRef.value) chatAreaRef.value.scrollTop = 0
  })
}

/** 取得 4.6 的某一頁 */
async function fetchMessagesPage(page: number, perPage: number) {
  const response = await api.get<OpinionMessagesResponse>(`/reports/${props.record!.id}/messages`, {
    params: { student_id: authStore.user?.studentpid || '', page, per_page: perPage }
  })
  if (!response.data?.success) throw new Error('取得留言失敗')
  return response.data.data
}

/** 取得最後一頁：先用第 1 頁得知 last_page，不只一頁時再取最後一頁 */
async function fetchLastMessagesPage(perPage: number) {
  const first = await fetchMessagesPage(1, perPage)
  return first.last_page > 1 ? fetchMessagesPage(first.last_page, perPage) : first
}

function applyMessagesPage(data: OpinionMessagesResponse['data']) {
  items.value = data.items
  totalMessages.value = data.total
  currentPage.value = data.page
  lastPage.value = data.last_page
}

/** 開啟時第一次載入：失敗會顯示整個「載入失敗」畫面 */
async function loadInitial() {
  const seq = ++requestSeq
  isLoading.value = true
  loadFailed.value = false
  isPaging.value = false
  items.value = []
  totalMessages.value = 0
  currentPage.value = 1
  lastPage.value = 1
  rowsPerPage.value = DEFAULT_ROWS
  statusOverride.value = null
  draft.value = ''
  hasSent = false
  try {
    const data = await fetchLastMessagesPage(DEFAULT_ROWS)
    if (seq !== requestSeq) return
    applyMessagesPage(data)
    scrollToBottom()
  } catch (e) {
    if (seq !== requestSeq) return
    console.warn('取得留言列表失敗:', e)
    loadFailed.value = true
    toast.add({
      severity: 'error',
      summary: '載入失敗',
      detail: '無法取得問題詳情，請稍後再試。',
      life: 3000
    })
  } finally {
    if (seq === requestSeq) isLoading.value = false
  }
}

/** 換頁或改每頁筆數：失敗時跳提示，停在原本那一頁 */
async function goToPage(page: number, perPage: number) {
  const seq = ++requestSeq
  isPaging.value = true
  try {
    const data = await fetchMessagesPage(page, perPage)
    if (seq !== requestSeq) return
    rowsPerPage.value = perPage
    applyMessagesPage(data)
    scrollToTop()
  } catch (e) {
    if (seq !== requestSeq) return
    console.warn('換頁取得留言失敗:', e)
    toast.add({ severity: 'error', summary: '載入失敗', detail: '無法取得留言，請稍後再試。', life: 3000 })
  } finally {
    if (seq === requestSeq) isPaging.value = false
  }
}

function onPageChange(event: PaginatorPageEvent) {
  if (event.rows !== rowsPerPage.value) {
    // 切換每頁筆數：停在原本第一則留言所在的那一頁
    goToPage(Math.floor(firstOffset.value / event.rows) + 1, event.rows)
    return
  }
  goToPage(Math.floor(event.first / event.rows) + 1, event.rows)
}

/** Enter 送出、Shift+Enter 換行；中文選字中的 Enter 只用來確認選字 */
function onEnter(event: KeyboardEvent) {
  if (event.shiftKey || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  send()
}

/** 4.7 回 422 時，後端會把原因放在 errors.content；其他錯誤不顯示後端訊息 */
function validationMessage(e: unknown): string | null {
  const error = e as { response?: { status?: number, data?: { errors?: { content?: unknown } } } }
  if (error.response?.status !== 422) return null
  const first = Array.isArray(error.response.data?.errors?.content) ? error.response.data.errors.content[0] : null
  return typeof first === 'string' && first ? first : null
}

async function send() {
  if (!canSend.value || !props.record) return
  const content = draft.value.trim()
  const session = openSeq
  isSending.value = true
  let created: OpinionMessageCreateResponse['data']
  try {
    const response = await api.post<OpinionMessageCreateResponse>(`/reports/${props.record.id}/messages`, {
      student_id: authStore.user?.studentpid || '',
      content
    })
    if (!response.data?.success) throw new Error('送出失敗')
    created = response.data.data
  } catch (e) {
    console.warn('送出留言失敗:', e)
    // 送出中視窗被關閉或重新開啟：舊請求的結果不碰新的畫面
    if (session !== openSeq) return
    toast.add({
      severity: 'error',
      summary: '送出失敗',
      detail: validationMessage(e) ?? '送出失敗，請稍後再試。',
      life: 3000
    })
    isSending.value = false
    return
  }

  // 送出中視窗被關閉或重新開啟：留言已存到後端，只通知列表，不碰新的畫面
  if (session !== openSeq) {
    emit('messaged')
    return
  }

  // 留言已送出：後端會把處理狀態改回處理中
  hasSent = true
  draft.value = ''
  if (created) statusOverride.value = { status: created.status, status_label: created.status_label }

  // 重新取得最後一頁（含這則新留言），不在前端自己拼
  const seq = ++requestSeq
  isPaging.value = true
  try {
    const data = await fetchLastMessagesPage(rowsPerPage.value)
    if (seq !== requestSeq) return
    applyMessagesPage(data)
    scrollToBottom()
  } catch (e) {
    if (seq !== requestSeq) return
    console.warn('留言送出後重新取得失敗:', e)
    toast.add({
      severity: 'warn',
      summary: '留言已送出',
      detail: '但無法更新對話紀錄，請關閉視窗後重新開啟。',
      life: 3000
    })
  } finally {
    isSending.value = false
    if (seq === requestSeq) isPaging.value = false
  }
}

// 每次開啟都重新取得最新對話；關閉時，若送出過留言就通知列表重新取得
watch(visible, (open) => {
  openSeq++
  if (open) {
    if (props.record) loadInitial()
    return
  }
  requestSeq++
  isSending.value = false
  if (hasSent) emit('messaged')
  hasSent = false
})
</script>

<style scoped lang="scss">
:deep(.opinion-detail-dialog) {
  .p-dialog-header {
    padding: 1.25rem 1.5rem 0;
    border-bottom: 1px solid #e2e8f0;
  }

  .p-dialog-content {
    padding: 1rem 1.5rem 1.5rem;
  }
}

.opinion-header-title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 1.15rem;
  font-weight: 700;
  color: #0f172a;

  i {
    color: #94a3b8;
    font-size: 1.25rem;
  }
}

.opinion-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 2rem 0;
  color: #64748b;
}

.opinion-detail-body {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.opinion-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  margin: 0;
  padding: 0.75rem 1rem;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 0.5rem;

  @media (max-width: 575px) {
    grid-template-columns: minmax(0, 1fr);
  }

  dt {
    font-size: 0.75rem;
    color: #64748b;
    margin-bottom: 0.125rem;
  }

  dd {
    margin: 0;
    font-size: 0.9rem;
    font-weight: 600;
    color: #0f172a;
    word-break: break-word;
  }
}

// 對話面板：樣式比照 AI 助教視窗（AiAssistantModal）
.chat-panel {
  display: flex;
  flex-direction: column;
  background: rgba(255, 255, 255, 0.95);
  border: 1px solid #e5e7eb;
  border-radius: 0.75rem;
  overflow: hidden;
}

.chat-area {
  height: 22rem;
  max-height: 45vh;
  overflow-y: auto;
  padding: 1rem;
}

.chat-paging {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: #94a3b8;
}

.messages-container {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.chat-bubble {
  max-width: 85%;
  padding: 0.75rem 1rem;
  border-radius: 0.75rem;
  line-height: 1.6;

  .bubble-label {
    font-size: 0.75rem;
    font-weight: 600;
    margin-bottom: 0.35rem;
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }

  .bubble-time {
    margin-left: 0.35rem;
    font-weight: 400;
    color: #94a3b8;
  }

  .bubble-content {
    font-size: 0.9rem;
    white-space: pre-wrap;
    word-break: break-word;
  }

  &.user {
    align-self: flex-end;
    background: #fff7ed;
    border: 1px solid #fed7aa;

    .bubble-label {
      color: #ea580c;
    }

    .bubble-content {
      color: #9a3412;
    }
  }

  &.service {
    align-self: flex-start;
    background: #f0f9ff;
    border: 1px solid #bae6fd;

    .bubble-label {
      color: #0284c7;
    }

    .bubble-content {
      color: #0c4a6e;
    }
  }
}

.no-reply {
  margin: 0;
  text-align: center;
  font-size: 0.85rem;
  color: #94a3b8;
}

.chat-paginator {
  padding: 0;
  background: transparent;
  border-top: 1px solid #e5e7eb;
}

.input-area {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 1rem;
  border-top: 1px solid #e5e7eb;
  background: rgba(249, 250, 251, 0.5);
}

.input-wrapper {
  position: relative;
}

.message-input {
  width: 100%;
  padding-bottom: 1.75rem; // 留位置給右下角的字數
  max-height: 7.5rem; // 約 5 行，超過後在輸入框內捲動
  overflow-y: auto;
}

.input-footer {
  display: flex;
  justify-content: flex-end;
}

.char-count {
  position: absolute;
  right: 0.75rem;
  bottom: 0.5rem;
  font-size: 0.72rem;
  color: #94a3b8;
  pointer-events: none;
}

.send-btn {
  flex-shrink: 0;
  background: #f97316;
  border-color: #f97316;
  color: white;

  &:hover {
    background: #ea580c;
    border-color: #ea580c;
  }
}

@media (prefers-color-scheme: dark) {
  :deep(.opinion-detail-dialog) {

    .p-dialog-header,
    .p-dialog-content {
      background: white !important;
      color: #0f172a !important;
    }
  }

  .chat-panel {
    background: rgba(255, 255, 255, 0.95) !important;
    color: #334155 !important;
  }

  .chat-area {
    background: #f8fafc !important;
  }

  .input-area {
    background: white !important;
  }

  .message-input {
    background: white !important;
    color: #0f172a !important;
  }
}
</style>
