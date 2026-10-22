import { defineStore } from 'pinia'
import type { StoredAiMessage } from '~/types'

/** 最多保留的訊息則數（只留最後 N 則） */
export const AI_CONVERSATION_MAX_MESSAGES = 100

/** 對話保存時間：存檔後超過 24 小時即視為過期 */
export const AI_CONVERSATION_TTL_MS = 24 * 60 * 60 * 1000

/**
 * AI 助教對話紀錄 Store
 *
 * - 只保留最後一個科目的對話；換到別的科目並存檔時會直接覆蓋。
 * - subject 是科目代碼（影片代碼前 21 碼），sessionId 是 /qa/askSubject 的對話 ID。
 * - owner 綁定學員（studentpid，由呼叫端轉大寫並去空白）；讀取時學員不符就清除，
 *   避免同一台電腦換人登入後看到前一位學員的對話。
 * - savedAt 是存檔時間（毫秒）；超過 24 小時（AI_CONVERSATION_TTL_MS）讀取時會清除。
 * - 讀取時會驗證 localStorage 還原的內容（角色、文字、來源），格式不對的項目直接丟棄，
 *   整份狀態異常時清除並回傳 null，不會拋出例外。
 * - 同一科目開多個分頁時，以最後存檔的分頁為準（last-writer-wins）。
 * - 只有最近一次掛載的面板可以寫入（claimWriter / isWriter），已卸載面板遲到的回覆
 *   不會覆蓋較新的對話；權杖不存檔。
 * - 還原的值來自 localStorage，伺服端看不到，只能在元件掛載（mounted）之後使用，
 *   否則第一次客戶端渲染會與伺服端 HTML 不一致。
 * - 登出時由 auth store 的 logout 呼叫 clear 清除。
 */
export const useAiConversationStore = defineStore('aiConversation', () => {
    /** 對話所屬科目代碼（21 碼）；空字串表示沒有紀錄 */
    const subject = ref('')

    /** 對話所屬學員（studentpid）；空字串表示沒有紀錄 */
    const owner = ref('')

    /** 存檔時間（毫秒時間戳）；0 表示沒有紀錄 */
    const savedAt = ref(0)

    /** 後端對話 ID */
    const sessionId = ref<string | null>(null)

    /** 對話訊息（不含問候語） */
    const messages = ref<StoredAiMessage[]>([])

    /** 寫入權杖（不存檔）：0 表示尚未有人認領 */
    const writerId = ref(0)
    let writerCounter = 0

    /** 認領寫入權，回傳新的權杖；先前的權杖隨即失效 */
    function claimWriter(): number {
        writerCounter += 1
        writerId.value = writerCounter
        return writerCounter
    }

    /** 該權杖是否仍是最後掛載的面板 */
    function isWriter(id: number): boolean {
        return id !== 0 && id === writerId.value
    }

    function isObject(value: unknown): value is Record<string, unknown> {
        return typeof value === 'object' && value !== null
    }

    /** 驗證並複製單則訊息；格式不對回傳 null */
    function sanitizeMessage(raw: unknown): StoredAiMessage | null {
        if (!isObject(raw)) return null
        if (raw.role !== 'user' && raw.role !== 'assistant') return null
        if (typeof raw.content !== 'string') return null
        const message: StoredAiMessage = { role: raw.role, content: raw.content }
        if (raw.lessonFallback === true) message.lessonFallback = true
        if (raw.sources !== undefined && Array.isArray(raw.sources)) {
            const sources = raw.sources
                .filter(
                    (s): s is Record<string, unknown> =>
                        isObject(s) &&
                        typeof s.videoFile === 'string' &&
                        s.videoFile !== '' &&
                        typeof s.seconds === 'number' &&
                        Number.isFinite(s.seconds) &&
                        s.seconds >= 0,
                )
                .map((s) => ({
                    videoFile: s.videoFile as string,
                    lesson: typeof s.lesson === 'string' ? s.lesson : '',
                    title: typeof s.title === 'string' ? s.title : '',
                    seconds: s.seconds as number,
                    timeText: typeof s.timeText === 'string' ? s.timeText : '',
                }))
            if (sources.length > 0) message.sources = sources
        }
        return message
    }

    /**
     * 取得指定科目、指定學員的對話複本；科目不符或沒有紀錄時為 null。
     * 學員不符、存檔時間異常或超過 24 小時時，會先清除再回傳 null。
     */
    function conversationFor(
        subjectCode: string,
        ownerId: string,
        now: number = Date.now(),
    ): {
        sessionId: string | null
        messages: StoredAiMessage[]
    } | null {
        if (subjectCode === '' || ownerId === '') return null
        try {
            const holdsData = subject.value !== '' || messages.value.length > 0
            const saved = savedAt.value
            if (
                holdsData &&
                (ownerId !== owner.value ||
                    typeof saved !== 'number' ||
                    !Number.isFinite(saved) ||
                    saved <= 0 ||
                    now - saved > AI_CONVERSATION_TTL_MS)
            ) {
                clear()
                return null
            }
            if (subjectCode !== subject.value) return null
            const raw: unknown = messages.value
            const list = Array.isArray(raw) ? raw : []
            const valid: StoredAiMessage[] = []
            for (const item of list) {
                const message = sanitizeMessage(item)
                if (message) valid.push(message)
            }
            const id: unknown = sessionId.value
            return {
                sessionId: typeof id === 'string' && id !== '' ? id : null,
                messages: valid,
            }
        } catch {
            clear()
            return null
        }
    }

    /** 存下指定科目、學員的對話（覆蓋原有紀錄，只留最後 AI_CONVERSATION_MAX_MESSAGES 則） */
    function save(
        subjectCode: string,
        ownerId: string,
        newSessionId: string | null,
        newMessages: StoredAiMessage[],
        now: number = Date.now(),
    ) {
        subject.value = subjectCode
        owner.value = ownerId
        savedAt.value = now
        sessionId.value = newSessionId
        messages.value = newMessages.slice(-AI_CONVERSATION_MAX_MESSAGES).map((m) => {
            const stored: StoredAiMessage = { role: m.role, content: m.content }
            if (m.lessonFallback === true) stored.lessonFallback = true
            if (Array.isArray(m.sources) && m.sources.length > 0) {
                stored.sources = m.sources.map((s) => ({
                    videoFile: s.videoFile,
                    lesson: s.lesson,
                    title: s.title,
                    seconds: s.seconds,
                    timeText: s.timeText,
                }))
            }
            return stored
        })
    }

    function clear() {
        subject.value = ''
        owner.value = ''
        savedAt.value = 0
        sessionId.value = null
        messages.value = []
    }

    return {
        subject,
        owner,
        savedAt,
        sessionId,
        messages,
        writerId,
        claimWriter,
        isWriter,
        conversationFor,
        save,
        clear,
    }
}, {
    persist: {
        pick: ['subject', 'owner', 'savedAt', 'sessionId', 'messages'],
        storage: piniaPluginPersistedstate.localStorage(),
    },
})
