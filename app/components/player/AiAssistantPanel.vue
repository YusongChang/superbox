<template>
  <section data-testid="ai-panel" class="ai-panel" aria-label="AI 助教">
    <!-- 標題列 -->
    <header class="ai-panel__header">
      <h2 class="ai-panel__title">AI 助教</h2>
      <span data-testid="ai-subject-tag" class="ai-panel__tag" :title="subjectName">
        {{ subjectName }}
      </span>
      <div class="ai-panel__actions">
        <button
          type="button"
          data-testid="ai-new-chat"
          class="ai-panel__btn"
          @click="resetConversation"
        >
          ＋ 新對話
        </button>
        <button
          type="button"
          data-testid="ai-history-toggle"
          class="ai-panel__btn ai-panel__btn--icon"
          aria-label="歷史問答"
          title="歷史問答"
          :aria-pressed="isHistoryView ? 'true' : 'false'"
          @click="toggleHistory"
        >
          <i class="pi pi-history" aria-hidden="true" />
        </button>
        <button
          type="button"
          data-testid="ai-close"
          class="ai-panel__btn ai-panel__btn--icon"
          aria-label="關閉"
          title="關閉"
          @click="handleClose"
        >
          <i class="pi pi-times" aria-hidden="true" />
        </button>
      </div>
    </header>

    <!-- 對話區：歷史檢視時以 v-show 隱藏，不卸載，對話內容與捲動位置得以保留 -->
    <div
      v-show="!isHistoryView"
      ref="chatAreaRef"
      data-testid="ai-chat"
      class="ai-panel__content"
      role="log"
      aria-label="對話內容"
    >
      <div class="ai-panel__messages">
        <div
          v-for="message in messages"
          :key="message.id"
          data-testid="ai-message"
          class="ai-bubble"
          :class="message.role === 'user' ? 'is-user' : 'is-assistant'"
          role="group"
          :aria-label="message.role === 'user' ? '你' : 'AI 助教'"
        >
          <template v-if="message.role === 'user'">{{ message.content }}</template>
          <template v-else>
            <div v-if="message.lessonFallback" class="ai-fallback-note">
              本科目找不到相關資料，以下依本堂課內容回答
            </div>
            <div class="markdown-body" v-html="renderMarkdown(message.content)" />
            <!-- 出處：點擊後請父層播放該堂課的該秒數 -->
            <div v-if="message.sources && message.sources.length > 0" class="ai-sources">
              <div class="ai-sources__title">出處</div>
              <ul class="ai-sources__list">
                <li v-for="(source, index) in message.sources" :key="index">
                  <button
                    type="button"
                    data-testid="ai-source"
                    class="ai-source"
                    :disabled="!isSourceAvailable(source)"
                    :title="isSourceAvailable(source) ? undefined : '這段不在你的課程中'"
                    @click="handleSourceClick(source)"
                  >
                    {{ sourceLabel(source)
                    }}<template v-if="!isSourceAvailable(source)">&emsp;（不在你的課程中）</template>
                  </button>
                </li>
              </ul>
            </div>
          </template>
        </div>

        <!-- AI 助教思考中 -->
        <div v-if="isSending" data-testid="ai-thinking" class="ai-thinking" role="status">
          <i class="pi pi-spin pi-spinner" aria-hidden="true" />
          <span>AI 助教思考中...</span>
        </div>
      </div>
    </div>

    <!-- 輸入列：歷史檢視時以 v-show 隱藏，不卸載 -->
    <div v-show="!isHistoryView" class="ai-panel__input-row">
      <input
        ref="inputRef"
        v-model="inputValue"
        data-testid="ai-input"
        class="ai-panel__input"
        type="text"
        placeholder="請輸入您的問題..."
        aria-label="向 AI 助教提問"
        autocomplete="off"
        :readonly="isSending || subjectCode === ''"
        @keydown.enter="handleInputEnter"
      >
      <button
        type="button"
        data-testid="ai-send"
        class="ai-panel__send"
        :disabled="isSending || subjectCode === ''"
        @click="sendQuestion"
      >
        發送
      </button>
    </div>

    <!-- 歷史檢視（唯讀）：每次進入都重新讀取 -->
    <div v-if="isHistoryView" data-testid="ai-history" class="ai-panel__history">
      <div class="ai-panel__history-bar">
        <button
          type="button"
          data-testid="ai-history-back"
          class="ai-panel__btn"
          @click="leaveHistory"
        >
          返回對話
        </button>
        <span class="ai-panel__history-title">本科目的科目問答歷史</span>
      </div>

      <div class="ai-panel__content">
        <div
          v-if="historyStatus === 'loading'"
          data-testid="ai-history-loading"
          class="ai-panel__state"
          role="status"
        >
          <ProgressSpinner
            style="width: 2.5rem; height: 2.5rem"
            stroke-width="4"
            aria-label="載入中"
          />
        </div>

        <div v-else-if="historyStatus === 'error'" class="ai-panel__state" role="alert">
          <div data-testid="ai-history-error">讀取失敗，請稍後再試</div>
          <button
            type="button"
            data-testid="ai-history-retry"
            class="ai-panel__btn ai-panel__btn--outline"
            @click="fetchHistory"
          >
            重試
          </button>
        </div>

        <EmptyState
          v-else-if="historyItems.length === 0"
          data-testid="ai-history-empty"
          title="本科目還沒有科目問答紀錄"
          icon="pi pi-comments"
        />

        <div v-else class="ai-panel__messages">
          <div
            v-for="item in historyItems"
            :key="item.id"
            data-testid="ai-history-item"
            class="ai-bubble"
            :class="item.role === 'user' ? 'is-user' : 'is-assistant'"
            role="group"
            :aria-label="item.role === 'user' ? '你' : 'AI 助教'"
          >
            <template v-if="item.role === 'user'">{{ item.content }}</template>
            <div v-else class="markdown-body" v-html="renderMarkdown(item.content)" />
          </div>
        </div>
      </div>
    </div>

    <!-- 切換課堂確認（group 與 NoteTaker 的確認窗區隔） -->
    <ConfirmDialog group="ai-source" />
  </section>
</template>

<script setup lang="ts">
import { renderSafeMarkdown } from '~/utils/safeMarkdown'
import { filterCitedSources } from '~/utils/aiCitations'
import { useConfirm } from 'primevue/useconfirm'
import EmptyState from '~/components/ui/EmptyState.vue'
import { useBackendApi } from '~/composables/useBackendApi'
import { useUiStore } from '~/stores/ui'
import { useAuthStore } from '~/stores/auth'
import { API_TIMEOUT } from '~/utils/apiPolicy'
import { useAiConversationStore } from '~/stores/aiConversation'
import type {
  AiAssistantMessage,
  AiSource,
  ApiAiHistoryMessageItem,
  ApiAiHistoryResponse,
  StoredAiMessage,
} from '~/types'

/**
 * 看課頁右側的 AI 助教面板（取代舊的 AI 助教彈窗）
 *
 * - 發問打 /qa/askSubject（請求欄位 SessionId）；歷史檢視用 /ai-talk/history（source: 1）讀取本科目的科目問答紀錄。
 * - 面板的開關由父層用 v-show 控制；被隱藏時對話與 session 原樣保留，
 *   只有「新對話」與科目改變（videoName 前 21 碼）會重設；
 * - 對話與 SessionId 以科目為單位，透過 useAiConversationStore 在元件重新掛載、重新整理後保留：
 *   掛載時若儲存的是同一科目、同一位學生（studentpid）且未滿 24 小時就還原，否則開新對話（新 SessionId）。
 *   同科目換課堂保留對話，只關閉歷史檢視（歷史是每堂課各自的）與切換課堂確認窗。
 * - 存檔綁定學生：只有目前登入者就是對話所屬者時才存，晚到的回覆不會存到後來登入的學生名下；
 *   提問與每則回答加入後立即存檔（不靠 watch），面板卸載後才回來的回覆也會存到。
 *   掛載時影片名稱尚未確定（科目為空）則等科目出現再還原，期間不存檔、不能發問，不會覆蓋已儲存的對話；
 *   科目變回空字串時只暫停（不重設、不存檔），同一科目再出現就還原，不會清掉對話。
 * - 寫入者代號：每次還原時向儲存區領一個代號（claimWriter），只有最後領取者才能存檔；
 *   被較新的面板（重新掛載、其他科目頁）取代後，舊面板晚到的回覆不會蓋掉已儲存的對話。
 * - 還原不會更新存檔時間，24 小時從最後一則訊息算起；掛載到另一個科目且沒有該科目的紀錄時，
 *   會以空對話取代儲存區裡舊科目的紀錄（A→B 不提問→A 是全新對話）。
 * - 科目問答的答案含「找不到相關資料」，或回應沒有 segments（缺少或空陣列）時，同一次發問內改打 /ai-talk/ask 問目前這堂課，
 *   顯示該答案並附小提示（lessonFallback，會存檔還原）；單堂問答失敗或沒答案就維持科目問答原本的答案。
 *   單堂問答的 session_id 另存於記憶體並綁定課堂，與科目 SessionId 同時清空。
 * - 關閉由本元件呼叫 uiStore.closeAiPanel()，不使用 emit。
 * - 發問與歷史各有一組序號計數器：重設、離開歷史檢視、重試時遞增，
 *   較舊的回應回來時序號已不相符，直接丟棄，不得蓋掉較新的畫面。
 */
const props = defineProps<{
  /** 目前影片編碼（檔名） */
  videoName: string
  /** 班級選課序 */
  courseSeq: string
  /** 標題旁的科目標籤 */
  subjectName: string
  /** 目前科目內各堂課的 VideoFile 編碼（頁面可播放的課堂） */
  videoFiles: string[]
}>()

const emit = defineEmits<{
  /** 使用者點選出處：請頁面播放該堂課的該秒數 */
  'play-source': [videoFile: string, seconds: number]
}>()

/** /qa/askSubject 回應中的一筆出處片段 */
interface AskSubjectSegment {
  course_id?: string
  lesson?: string
  title?: string
  start_seconds?: number
  start_hms?: string
}

/** /qa/askSubject 的回應（後端原樣轉回科目問答服務的結果；後端轉送失敗時才有 error_code） */
interface AskSubjectResponse {
  session_id?: string
  answer?: string
  segments?: AskSubjectSegment[]
  error_code?: number
  message?: string
}

/** 對話訊息；只有助教的回答可能帶出處；isGreeting 標記問候語（不存入儲存區） */
type PanelMessage = AiAssistantMessage & {
  sources?: AiSource[]
  isGreeting?: boolean
  /** 科目問答找不到資料，答案改由單堂問答提供 */
  lessonFallback?: true
}

/** 歷史檢視中的一則訊息 */
interface HistoryItem {
  id: string
  role: 'user' | 'assistant'
  content: string
}

/** /ai-talk/ask（單堂問答）的回應 */
interface AiTalkAskResponse {
  error_code: number
  message?: string
  data?: { answer?: string; session_id?: string }
}

type HistoryStatus = 'idle' | 'loading' | 'ready' | 'error'

const GREETING = '你好！我是你的 AI 助教。有任何關於課程內容的問題都可以問我喔！'
const EMPTY_ANSWER = '抱歉，我無法回答這個問題。'
const ASK_FAILED = '抱歉，請稍後再嘗試發問。'
/** 科目問答的答案含此字串，表示在課程中找不到相關資料 */
const NO_ANSWER_MARKER = '找不到相關資料'

/**
 * 科目問答是否要改問目前這堂課（僅在答案為非空字串時呼叫）：
 * 1. 答案含「找不到相關資料」；
 * 2. 回應的 segments 不是非空陣列（缺少、null、非陣列或 []），表示沒有任何出處可佐證。
 * 以原始 segments 長度判斷，不看解析、過濾後的出處。
 */
const needsLessonFallback = (data: AskSubjectResponse): boolean =>
  (data.answer as string).includes(NO_ANSWER_MARKER) ||
  !Array.isArray(data.segments) ||
  data.segments.length === 0

const uiStore = useUiStore()
const conversationStore = useAiConversationStore()
const authStore = useAuthStore()
const api = useBackendApi()

// AI 回答一律經 renderSafeMarkdown 轉換並消毒後才可進 v-html
const renderMarkdown = (content: string): string => {
  return renderSafeMarkdown(content)
}

// --- 對話狀態 ---
const chatAreaRef = ref<HTMLDivElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
const inputValue = ref('')
const isSending = ref(false)
const sessionId = ref<string | null>(null)
/** 單堂問答的 session_id 與它所屬的課堂（不存檔）；只在同一堂課沿用，與科目 SessionId 同時清空 */
let lessonSession: { videoName: string; id: string } | null = null

// 訊息編號用遞增計數器：Date.now() 在同一毫秒內會重複，造成 v-for 的 key 衝突
let messageCounter = 0
const createMessage = (role: AiAssistantMessage['role'], content: string): AiAssistantMessage => ({
  id: `msg-${++messageCounter}`,
  role,
  content,
  timestamp: new Date(),
})
const createGreeting = (): PanelMessage => ({
  ...createMessage('assistant', GREETING),
  isGreeting: true,
})

const messages = ref<PanelMessage[]>([createGreeting()])

// --- 出處 ---
const { require: requireConfirm, close: closeConfirm } = useConfirm()

/** 科目編碼：影片編碼前 21 碼；發問的 subject 與對話重設都以它為準 */
const subjectCode = computed(() => props.videoName.slice(0, 21))

const formatSeconds = (total: number): string => {
  const s = Math.floor(total)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

/** 把回應的 segments 轉成出處；course_id 不是非空字串、或 start_seconds 不是 >= 0 的有限數字者略過 */
const parseSources = (segments: unknown): AiSource[] => {
  if (!Array.isArray(segments)) return []
  const sources: AiSource[] = []
  for (const raw of segments as AskSubjectSegment[]) {
    if (!raw || typeof raw !== 'object') continue
    const { course_id, start_seconds } = raw
    if (typeof course_id !== 'string' || !course_id) continue
    if (typeof start_seconds !== 'number' || !Number.isFinite(start_seconds) || start_seconds < 0) {
      continue
    }
    sources.push({
      videoFile: course_id,
      lesson: typeof raw.lesson === 'string' ? raw.lesson : '',
      title: typeof raw.title === 'string' ? raw.title : '',
      seconds: start_seconds,
      timeText:
        typeof raw.start_hms === 'string' && raw.start_hms
          ? raw.start_hms
          : formatSeconds(start_seconds),
    })
  }
  return sources
}

const lessonText = (source: AiSource): string =>
  /^\d+$/.test(source.lesson) ? `第 ${source.lesson} 堂` : source.lesson

const sourceLabel = (source: AiSource): string =>
  [lessonText(source), source.timeText, source.title].filter(Boolean).join('　')

const isSourceAvailable = (source: AiSource): boolean => props.videoFiles.includes(source.videoFile)

const handleSourceClick = (source: AiSource) => {
  if (!isSourceAvailable(source)) return
  // 正在播放的就是這一堂：直接跳秒數，不需確認
  if (source.videoFile === props.videoName) {
    emit('play-source', source.videoFile, source.seconds)
    return
  }
  requireConfirm({
    group: 'ai-source',
    header: '切換課堂',
    message: `要切換到「${lessonText(source) || source.title}」並從 ${source.timeText} 開始播放嗎？`,
    icon: 'pi pi-play-circle',
    acceptLabel: '切換',
    rejectLabel: '取消',
    accept: () => emit('play-source', source.videoFile, source.seconds),
  })
}

// --- 歷史檢視狀態 ---
const isHistoryView = ref(false)
const historyStatus = ref<HistoryStatus>('idle')
const historyItems = ref<HistoryItem[]>([])

/**
 * 發問序號：「新對話」與科目改變時遞增（同科目換課堂不遞增）。
 * 發問時記下當時的序號，回應回來時序號不同就代表對話已被重設，整筆丟棄。
 */
let askSeq = 0

/**
 * 歷史序號：離開歷史檢視（含換課堂時關閉歷史）、重試（以及重新進入）時遞增。
 */
let historySeq = 0

// --- 捲動 ---
const scrollToBottom = () => {
  nextTick(() => {
    if (chatAreaRef.value) {
      chatAreaRef.value.scrollTop = chatAreaRef.value.scrollHeight
    }
  })
}

// --- 對話保存 ---
/** 還原完成前不得存檔，否則初始只有問候語的狀態會蓋掉已儲存的對話 */
let restored = false

/** 目前登入學生的身分證字號（去空白、轉大寫）；未登入為空字串 */
const currentOwner = computed(() =>
  String(authStore.user?.studentpid ?? '')
    .trim()
    .toUpperCase(),
)

/** 目前這段對話所屬的學生；嘗試還原與重設時才更新，晚到的回覆據此判斷是否還屬於目前登入者 */
let conversationOwner = ''

/** 本面板的寫入者代號；還原時領取，之後被別的面板領走就不再有存檔權 */
let writerId = 0

/** 把目前的對話（不含問候語）存到儲存區；未還原、科目或學生為空、登入者已換人、或已不是寫入者時不存 */
const persistConversation = () => {
  if (!restored) return
  if (!conversationStore.isWriter(writerId)) return
  if (subjectCode.value === '' || currentOwner.value === '') return
  if (currentOwner.value !== conversationOwner) return
  const stored: StoredAiMessage[] = messages.value
    .filter((message) => !message.isGreeting)
    .map((message) => {
      const item: StoredAiMessage = { role: message.role, content: message.content }
      if (message.sources && message.sources.length > 0) item.sources = message.sources
      if (message.lessonFallback === true) item.lessonFallback = true
      return item
    })
  conversationStore.save(subjectCode.value, conversationOwner, sessionId.value, stored)
}

/** 還原儲存的對話（同科目、同學生、未過期才有內容）；無論結果如何，之後即可存檔 */
const tryRestore = () => {
  writerId = conversationStore.claimWriter()
  conversationOwner = currentOwner.value
  try {
    const saved = conversationStore.conversationFor(subjectCode.value, currentOwner.value)
    if (!saved) {
      // 儲存區裡是另一個科目的紀錄：以空對話取代，免得離開再回到那一科時還原出舊對話
      if (
        subjectCode.value !== '' &&
        conversationOwner !== '' &&
        conversationStore.subject !== '' &&
        conversationStore.subject !== subjectCode.value
      ) {
        conversationStore.save(subjectCode.value, conversationOwner, null, [])
      }
    } else if (saved.messages.length > 0) {
      messages.value = [
        createGreeting(),
        ...saved.messages.map((item): PanelMessage => {
          const message: PanelMessage = createMessage(item.role, item.content)
          if (item.sources && item.sources.length > 0) message.sources = item.sources
          if (item.lessonFallback === true) message.lessonFallback = true
          return message
        }),
      ]
      sessionId.value = saved.sessionId
      scrollToBottom()
    }
  } finally {
    restored = true
  }
}

// localStorage 在 SSR 時看不到，所以掛載後才還原；科目還沒確定（影片名稱未到）時等科目出現再還原
onMounted(() => {
  if (subjectCode.value !== '') tryRestore()
})

// 登入者較晚才有值（掛載時 user 還沒載入）：對話還只有問候語就補做還原，否則改記到目前的學生，
// 避免整段對話都不存檔
watch(currentOwner, (owner, oldOwner) => {
  if (oldOwner !== '' || owner === '' || conversationOwner !== '') return
  if (!restored) return
  if (messages.value.length === 1 && messages.value[0]?.isGreeting) {
    tryRestore()
  } else {
    conversationOwner = owner
  }
})

// --- 發問 ---
/**
 * 問目前這堂課的單堂問答（/ai-talk/ask）；回傳可用的答案，任何失敗或無答案回傳 null（只記錄，不通知使用者）。
 * 單堂問答的 session_id 與科目問答各自獨立，並記下它屬於哪一堂課，換課堂後不沿用。
 */
const askCurrentLesson = async (question: string, seq: number): Promise<string | null> => {
  const videoName = props.videoName
  const reuseId = lessonSession?.videoName === videoName ? lessonSession.id : null
  try {
    const response = await api.post<AiTalkAskResponse>(
      '/ai-talk/ask',
      {
        video_name: videoName,
        course_seq: props.courseSeq,
        question,
        session_id: reuseId,
      },
      { timeout: API_TIMEOUT.ai },
    )
    const body = response.data
    if (body?.error_code !== 0) {
      throw new Error(body?.message || '單堂問答回應異常')
    }
    const answer = body.data?.answer
    if (typeof answer !== 'string' || answer.trim() === '') return null
    if (answer.includes(NO_ANSWER_MARKER)) return null
    // 只有拿到可用答案的回應才記下 session_id（失敗的回應不沿用）
    const newId = body.data?.session_id
    if (seq === askSeq && typeof newId === 'string' && newId) {
      lessonSession = { videoName, id: newId }
    }
    return answer
  } catch (error: unknown) {
    console.error('AI 助教單堂問答失敗:', error)
    return null
  }
}

const sendQuestion = async () => {
  const question = inputValue.value.trim()
  if (!question || isSending.value || subjectCode.value === '') return

  const seq = askSeq
  messages.value.push(createMessage('user', question))
  // 存檔只在明確的時間點進行（不靠 watch），面板之後卸載也不會漏掉
  persistConversation()
  inputValue.value = ''
  isSending.value = true

  // 點「發送」（或以 Tab 移到「發送」按 Enter）時焦點在按鈕上，按鈕停用後焦點會掉到 body，
  // 等待回覆時空白鍵與方向鍵會觸發播放器快捷鍵，回覆後也要再點一次輸入框，
  // 所以送出時把焦點交回輸入框。必須在點擊的事件中同步呼叫（iOS 只接受使用者手勢內的 focus），
  // 也不以視窗寬度或裝置分支；按 Enter 送出時焦點本來就在輸入框，這個呼叫不改變任何事
  inputRef.value?.focus()

  try {
    // 科目問答：subject 取影片編碼前 21 碼；請求欄位為 SessionId，首次發問與「新對話」後為 null
    const response = await api.post<AskSubjectResponse>(
      '/qa/askSubject',
      {
        subject: subjectCode.value,
        question,
        SessionId: sessionId.value,
      },
      { timeout: API_TIMEOUT.ai },
    )
    // 發問期間對話已被重設：回應屬於舊對話，丟棄
    if (seq !== askSeq) return

    const data = response.data
    // 成功時沒有 error_code；後端轉送失敗才會帶非 0 的 error_code
    if (typeof data.error_code === 'number' && data.error_code !== 0) {
      throw new Error(data.message || 'AI 回應異常')
    }

    // 儲存 session_id 用於下次發問（請求時以 SessionId 帶回）
    if (typeof data.session_id === 'string' && data.session_id) {
      sessionId.value = data.session_id
    }
    const hasAnswer = typeof data.answer === 'string' && data.answer.trim() !== ''

    // 科目問答找不到資料或沒有出處片段：改問目前這堂課的單堂問答；失敗時回到科目問答原本的答案
    if (hasAnswer && needsLessonFallback(data)) {
      const askedVideoName = props.videoName
      const lessonAnswer = await askCurrentLesson(question, seq)
      // 單堂問答期間對話已被重設：丟棄
      if (seq !== askSeq) return
      // 等待期間已換到別堂課：這份答案是針對舊課堂，不能當成目前課堂的答案顯示，
      // 改用科目問答原本的答案（session_id 仍記在它所屬的課堂上）
      if (lessonAnswer !== null && props.videoName === askedVideoName) {
        const fallbackMessage: PanelMessage = createMessage('assistant', lessonAnswer)
        fallbackMessage.lessonFallback = true
        messages.value.push(fallbackMessage)
        persistConversation()
        return
      }
    }

    const answerMessage: PanelMessage = createMessage('assistant', data.answer || EMPTY_ANSWER)
    // 答案為空（改用 EMPTY_ANSWER）時不附出處；其餘只附答案內文有引用到的出處
    const sources = hasAnswer
      ? filterCitedSources(data.answer as string, parseSources(data.segments))
      : []
    if (sources.length > 0) answerMessage.sources = sources
    messages.value.push(answerMessage)
    // 立即存檔：面板已卸載（watch 已停止）時回來的回覆也要存到
    persistConversation()
  } catch (error: unknown) {
    if (seq !== askSeq) return
    console.error('AI 助教發問失敗:', error)
    messages.value.push(createMessage('assistant', ASK_FAILED))
    persistConversation()
  } finally {
    // 只解除自己這一次發問的狀態；重設時已經解除過，舊回應不能動到新發問的狀態
    if (seq === askSeq) {
      isSending.value = false
    }
  }
}

const handleInputEnter = (event: KeyboardEvent) => {
  // 輸入法選字中的 Enter 是確認選字，不是送出。
  // macOS Safari 確認選字時 isComposing 可能已為 false，但 keyCode 仍是 229。
  if (event.isComposing || event.keyCode === 229) return
  sendQuestion()
}

// --- 歷史 ---
// 科目問答歷史：以科目編碼（videoName 前 21 碼）查詢，course_seq 固定 0
const buildHistoryPayload = () => ({
  video_name: subjectCode.value,
  course_seq: 0,
  source: 1,
  page: 1,
  per_page: 100,
})

const fetchHistory = async () => {
  const seq = ++historySeq
  historyItems.value = []
  // 沒有科目編碼時不送請求，直接顯示空狀態
  if (subjectCode.value === '') {
    historyStatus.value = 'ready'
    return
  }
  historyStatus.value = 'loading'

  try {
    const response = await api.post<ApiAiHistoryResponse>(
      '/ai-talk/history',
      buildHistoryPayload(),
    )
    // 已離開歷史檢視、切換課堂或重試過：這筆回應過期，丟棄
    if (seq !== historySeq) return

    const body = response.data
    if (body?.error_code !== 0) {
      throw new Error(body?.message || '歷史問答讀取異常')
    }

    // data 可能是陣列，也可能是 { list, pagination }（與 AiHistoryTab 相同）
    const raw = body.data
    const list: ApiAiHistoryMessageItem[] = !raw ? [] : Array.isArray(raw) ? raw : (raw.list ?? [])
    historyItems.value = list.map((item, index) => ({
      id: `history-${index}`,
      // API 定義：role 0 為學生、1 為 AI
      role: item.role_text === 'student' || item.role === 0 ? 'user' : 'assistant',
      content: item.context ?? '',
    }))
    historyStatus.value = 'ready'
  } catch (error: unknown) {
    if (seq !== historySeq) return
    console.error('AI 助教歷史問答讀取失敗:', error)
    historyItems.value = []
    historyStatus.value = 'error'
  }
}

const enterHistory = () => {
  isHistoryView.value = true
  fetchHistory()
}

const leaveHistory = () => {
  // 讓還沒回來的歷史回應失效
  historySeq++
  isHistoryView.value = false
  historyStatus.value = 'idle'
  historyItems.value = []
  // 對話區剛從隱藏恢復顯示，回到最新的訊息
  scrollToBottom()
}

const toggleHistory = () => {
  if (isHistoryView.value) {
    leaveHistory()
  } else {
    enterHistory()
  }
}

// --- 重設與關閉 ---
/** 新對話：回到只有問候語，session_id 清空，並丟棄重設前送出的請求回應 */
const resetConversation = () => {
  askSeq++
  messages.value = [createGreeting()]
  sessionId.value = null
  lessonSession = null
  inputValue.value = ''
  isSending.value = false
  leaveHistory()
  // 清掉儲存的對話；科目改變時此處的 subjectCode 已是新科目，等於以空對話取代舊科目的紀錄
  conversationOwner = currentOwner.value
  if (
    restored &&
    conversationStore.isWriter(writerId) &&
    subjectCode.value !== '' &&
    conversationOwner !== ''
  ) {
    conversationStore.save(subjectCode.value, conversationOwner, null, [])
  }
}

// 關閉後把焦點還給頂部列開啟面板的 AI助教 按鈕（面板被隱藏時，× 上的焦點會掉到 body）；
// 按鈕不存在或被隱藏時不處理。用 preventScroll 是因為看課頁的頂部列不固定，窄螢幕開啟面板時
// 頁面已捲到面板、按鈕在畫面外，預設的 focus 會把頁面瞬間捲回頂端
const handleClose = async () => {
  // 面板關閉後不能留著切換課堂的確認窗
  closeConfirm()
  uiStore.closeAiPanel()
  await nextTick()
  const aiButton = document.querySelector<HTMLElement>('[data-testid="topbar-ai"]')
  if (!aiButton || getComputedStyle(aiButton).display === 'none') return
  aiButton.focus({ preventScroll: true })
}

// 科目改變：上一科的對話與歷史都不能留在新科目裡
// 例外：掛載時科目還是空的，第一次出現科目是還原，不是重設（也不得用空對話蓋掉已儲存的對話）
watch(subjectCode, (code, oldCode) => {
  closeConfirm()
  // 科目暫時變空：只暫停（不重設、不存檔），同一科目再出現時還原
  if (code === '') {
    restored = false
    return
  }
  if (oldCode === '' && !restored) {
    // 空科目期間畫面上可能還留著前一科的對話與進行中的發問，先清乾淨再還原
    askSeq++
    messages.value = [createGreeting()]
    sessionId.value = null
    lessonSession = null
    isSending.value = false
    tryRestore()
    return
  }
  resetConversation()
})

// 同科目換課堂：保留訊息、SessionId、輸入與進行中的發問；
// 歷史是每堂課各自的，開著就關掉；切換課堂確認窗也一併關閉
watch(
  () => props.videoName,
  () => {
    closeConfirm()
    if (isHistoryView.value) leaveHistory()
  },
)

// 新訊息加入、或「思考中」出現／消失時，捲到對話區底部
watch([() => messages.value.length, isSending], scrollToBottom)

// 面板由關閉變為開啟時（父層的 v-show 從 display: none 恢復），回到最新的訊息，
// 涵蓋面板隱藏期間收到的回覆；只捲動，不改動訊息、session_id 或其他狀態
watch(
  () => uiStore.isAiPanelOpen,
  (open: boolean) => {
    if (open) scrollToBottom()
  },
)
</script>

<style scoped lang="scss">
.ai-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  min-height: 0;
  background: var(--c-surface);
  color: var(--c-text);
}

/* 標題列 */
.ai-panel__header {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  flex: none;
  align-items: center;
  column-gap: 0.5rem;
  row-gap: 0.375rem;
  min-width: 0;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--c-border);
}

.ai-panel__title {
  grid-row: 1;
  grid-column: 1;
  flex: none;
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.4;
  color: var(--c-text);
  white-space: nowrap;
}

.ai-panel__tag {
  grid-row: 2;
  grid-column: 1 / -1;
  justify-self: start;
  min-width: 0;
  max-width: 100%;
  padding: 0.125rem 0.625rem;
  overflow: hidden;
  border-radius: var(--r-pill);
  background: var(--c-ai-light);
  color: var(--c-ai);
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;

  &:empty {
    display: none;
  }
}

.ai-panel__actions {
  display: flex;
  grid-row: 1;
  grid-column: 3;
  flex: none;
  align-items: center;
  gap: 0.25rem;
}

/* 標題列與歷史列共用的按鈕 */
.ai-panel__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  min-height: 2rem;
  padding: 0 0.625rem;
  border: 1px solid transparent;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--c-text-2);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition: var(--tr-fast);

  &:hover {
    background: var(--c-bg-deep);
    color: var(--c-text);
  }

  &:focus-visible {
    outline: 2px solid var(--c-primary);
    outline-offset: 2px;
  }

  &[aria-pressed='true'] {
    background: var(--c-ai-light);
    color: var(--c-ai);
  }
}

.ai-panel__btn--icon {
  width: 2rem;
  padding: 0;

  i {
    font-size: 0.875rem;
  }
}

.ai-panel__btn--outline {
  border-color: var(--c-border-strong);
  background: var(--c-surface);
}

/* 內容區：對話與歷史清單共用，自行捲動 */
.ai-panel__content {
  flex: 1;
  min-height: 0; // 關鍵：避免 flex 子元素撐破父層高度
  overflow-y: auto;
  padding: 1rem;
}

.ai-panel__messages {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

/* 對話泡泡（對話與歷史共用） */
.ai-bubble {
  max-width: 92%;
  padding: 0.625rem 0.875rem;
  border-radius: var(--r-md);
  font-size: 0.875rem;
  line-height: 1.6;
  overflow-wrap: anywhere;

  &.is-user {
    align-self: flex-end;
    background: var(--c-primary);
    color: var(--c-text-inverse);
    border-bottom-right-radius: var(--r-xs);
    white-space: pre-wrap;
  }

  &.is-assistant {
    align-self: flex-start;
    background: var(--c-bg);
    color: var(--c-text);
    border: 1px solid var(--c-border);
    border-bottom-left-radius: var(--r-xs);
  }
}

.ai-thinking {
  display: flex;
  align-self: flex-start;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.875rem;
  border: 1px dashed var(--c-border-strong);
  border-radius: var(--r-md);
  background: var(--c-bg);
  color: var(--c-text-2);
  font-size: 0.8125rem;

  i {
    font-size: 1rem;
    color: var(--c-ai);
  }
}

/* Markdown 渲染樣式（v-html 的內容沒有 scoped 屬性，所以用 :deep） */
.markdown-body {
  :deep(p) {
    margin: 0 0 0.5em;

    &:last-child {
      margin-bottom: 0;
    }
  }

  :deep(h1),
  :deep(h2),
  :deep(h3),
  :deep(h4),
  :deep(h5),
  :deep(h6) {
    margin: 0.75em 0 0.5em;
    font-weight: 600;
    line-height: 1.3;

    &:first-child {
      margin-top: 0;
    }
  }

  :deep(h1) {
    font-size: 1.15em;
  }

  :deep(h2) {
    font-size: 1.1em;
  }

  :deep(h3) {
    font-size: 1.05em;
  }

  :deep(ul),
  :deep(ol) {
    margin: 0.5em 0;
    padding-left: 1.5em;
  }

  :deep(li) {
    margin-bottom: 0.25em;
  }

  :deep(code) {
    padding: 0.15em 0.4em;
    border-radius: var(--r-xs);
    background: rgba(var(--c-primary-rgb), 0.06);
    font-family: 'Fira Code', 'Consolas', monospace;
    font-size: 0.85em;
  }

  :deep(pre) {
    margin: 0.5em 0;
    padding: 0.75em 1em;
    overflow-x: auto;
    border-radius: var(--r-sm);
    background: var(--c-code-bg);
    color: var(--c-code-text);

    code {
      padding: 0;
      background: none;
      color: inherit;
    }
  }

  :deep(blockquote) {
    margin: 0.5em 0;
    padding: 0.25em 0.75em;
    border-left: 3px solid var(--c-ai);
    border-radius: 0 var(--r-xs) var(--r-xs) 0;
    background: rgba(var(--c-ai-rgb), 0.05);
    color: var(--c-text-2);
  }

  :deep(table) {
    display: block;
    max-width: 100%;
    margin: 0.5em 0;
    overflow-x: auto;
    border-collapse: collapse;
    font-size: 0.85em;

    th,
    td {
      padding: 0.4em 0.6em;
      border: 1px solid var(--c-border);
      text-align: left;
    }

    th {
      background: var(--c-bg-deep);
      font-weight: 600;
    }
  }

  :deep(a) {
    color: var(--c-ai);
    text-decoration: underline;
  }

  :deep(img) {
    max-width: 100%;
    height: auto;
  }

  :deep(hr) {
    margin: 0.75em 0;
    border: none;
    border-top: 1px solid var(--c-border);
  }
}

/* 單堂問答備援的提示：位於答案上方 */
.ai-fallback-note {
  margin-bottom: 0.5rem;
  color: var(--c-text-2);
  font-size: 0.75rem;
  line-height: 1.5;
}

/* 出處清單：位於助教泡泡內、答案下方 */
.ai-sources {
  margin-top: 0.5rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--c-border);
}

.ai-sources__title {
  margin-bottom: 0.25rem;
  color: var(--c-text-2);
  font-size: 0.75rem;
  font-weight: 700;
}

.ai-sources__list {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ai-source {
  display: block;
  width: 100%;
  min-height: 2rem;
  padding: 0.25rem 0.625rem;
  border: 1px solid transparent;
  border-radius: var(--r-sm);
  background: var(--c-ai-light);
  color: var(--c-ai);
  font: inherit;
  font-size: 0.8125rem;
  line-height: 1.5;
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
  transition: var(--tr-fast);

  &:hover:not(:disabled) {
    border-color: var(--c-ai);
  }

  &:focus-visible {
    outline: 2px solid var(--c-primary);
    outline-offset: 2px;
  }

  &:disabled {
    background: transparent;
    color: var(--c-text-muted);
    cursor: not-allowed;
  }
}

/* 輸入列 */
.ai-panel__input-row {
  display: flex;
  flex: none;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  border-top: 1px solid var(--c-border);
  background: var(--c-bg);
}

.ai-panel__input {
  flex: 1;
  min-width: 0;
  height: 2.5rem;
  padding: 0 0.75rem;
  border: 1px solid var(--c-border-strong);
  border-radius: var(--r-sm);
  background: var(--c-surface);
  color: var(--c-text);
  font: inherit;
  font-size: 0.875rem;

  &::placeholder {
    color: var(--c-text-muted);
  }

  &:focus-visible {
    border-color: var(--c-primary);
    outline: 2px solid var(--c-primary);
    outline-offset: 1px;
  }

  // 發問中（唯讀）：焦點留在輸入框，只以底色與游標提示正在等待回覆
  &[readonly] {
    background: var(--c-bg);
    cursor: progress;
  }
}

.ai-panel__send {
  flex: none;
  height: 2.5rem;
  padding: 0 1rem;
  border: none;
  border-radius: var(--r-sm);
  background: var(--c-accent);
  color: var(--c-text-inverse);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 700;
  cursor: pointer;
  transition: var(--tr-fast);

  &:hover:not(:disabled) {
    background: var(--c-accent-dark);
  }

  &:focus-visible {
    outline: 2px solid var(--c-primary);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

/* 歷史檢視 */
.ai-panel__history {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.ai-panel__history-bar {
  display: flex;
  flex: none;
  align-items: center;
  gap: 0.75rem;
  padding: 0.5rem 1rem;
  border-bottom: 1px solid var(--c-border-light);
  background: var(--c-bg);
}

.ai-panel__history-title {
  min-width: 0;
  overflow: hidden;
  color: var(--c-text-2);
  font-size: 0.8125rem;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-panel__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 2.5rem 1rem;
  color: var(--c-text-2);
  font-size: 0.875rem;
  text-align: center;
}

/* 手機：點擊區至少 40px */
@media (max-width: 768px) {
  .ai-panel__btn {
    min-height: 2.5rem;
  }

  .ai-panel__btn--icon {
    width: 2.5rem;
  }

  .ai-source {
    min-height: 2.5rem;
  }
}
</style>
