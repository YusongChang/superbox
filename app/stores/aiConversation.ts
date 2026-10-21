import { defineStore } from 'pinia'
import type { StoredAiMessage } from '~/types'

/** 最多保留的訊息則數（只留最後 N 則） */
export const AI_CONVERSATION_MAX_MESSAGES = 100

/**
 * AI 助教對話紀錄 Store
 *
 * - 只保留最後一個科目的對話；換到別的科目並存檔時會直接覆蓋。
 * - subject 是科目代碼（影片代碼前 21 碼），sessionId 是 /qa/askSubject 的對話 ID。
 * - 還原的值來自 localStorage，伺服端看不到，只能在元件掛載（mounted）之後使用，
 *   否則第一次客戶端渲染會與伺服端 HTML 不一致。
 * - 登出時由 auth store 的 logout 呼叫 clear 清除。
 */
export const useAiConversationStore = defineStore('aiConversation', () => {
    /** 對話所屬科目代碼（21 碼）；空字串表示沒有紀錄 */
    const subject = ref('')

    /** 後端對話 ID */
    const sessionId = ref<string | null>(null)

    /** 對話訊息（不含問候語） */
    const messages = ref<StoredAiMessage[]>([])

    /** 取得指定科目的對話複本；科目不符或沒有紀錄時為 null */
    function conversationFor(subjectCode: string): {
        sessionId: string | null
        messages: StoredAiMessage[]
    } | null {
        if (subjectCode === '' || subjectCode !== subject.value) return null
        return {
            sessionId: sessionId.value,
            messages: messages.value.map((m) => ({
                ...m,
                ...(m.sources ? { sources: m.sources.map((s) => ({ ...s })) } : {}),
            })),
        }
    }

    /** 存下指定科目的對話（覆蓋原有紀錄，只留最後 AI_CONVERSATION_MAX_MESSAGES 則） */
    function save(
        subjectCode: string,
        newSessionId: string | null,
        newMessages: StoredAiMessage[],
    ) {
        subject.value = subjectCode
        sessionId.value = newSessionId
        messages.value = newMessages.slice(-AI_CONVERSATION_MAX_MESSAGES).map((m) => {
            const stored: StoredAiMessage = { role: m.role, content: m.content }
            if (Array.isArray(m.sources) && m.sources.length > 0) {
                stored.sources = m.sources.map((s) => ({ ...s }))
            }
            return stored
        })
    }

    function clear() {
        subject.value = ''
        sessionId.value = null
        messages.value = []
    }

    return {
        subject,
        sessionId,
        messages,
        conversationFor,
        save,
        clear,
    }
}, {
    persist: {
        pick: ['subject', 'sessionId', 'messages'],
        storage: piniaPluginPersistedstate.localStorage(),
    },
})
