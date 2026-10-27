<template>
    <Teleport to="body">
        <!-- 背景遮罩 -->
        <div v-if="visible" class="ai-modal-overlay" @click="$emit('close')" />

        <!-- 彈窗主體 -->
        <Transition name="slide-up">
            <div v-if="visible" class="ai-modal-container" @click.stop>
                <div class="ai-modal">
                    <!-- 標題列 -->
                    <div class="modal-header">
                        <h2 class="modal-title">AI 助教</h2>
                        <Button icon="pi pi-times" severity="secondary" text rounded aria-label="關閉"
                            @click="$emit('close')" />
                    </div>

                    <!-- 對話區域 -->
                    <div ref="chatAreaRef" class="chat-area">
                        <div class="messages-container">
                            <div v-for="message in messages" :key="message.id" class="chat-bubble"
                                :class="message.role === 'user' ? 'user' : 'ai'">
                                <div class="bubble-label">
                                    <i :class="message.role === 'user' ? 'pi pi-user' : 'pi pi-sparkles'" />
                                    {{ message.role === 'user' ? '你' : 'AI 助教' }}
                                </div>
                                <div v-if="message.role === 'user'" class="bubble-content">{{ message.content }}</div>
                                <div v-else class="bubble-content markdown-body"
                                    v-html="renderMarkdown(message.content)" />
                            </div>

                            <!-- AI 助教思考中載入提示 -->
                            <div v-if="isSending" class="chat-bubble ai">
                                <div class="bubble-label">
                                    <i class="pi pi-sparkles" />
                                    AI 助教
                                </div>
                                <div class="bubble-content">
                                    <div class="loading-indicator">
                                        <i class="pi pi-spin pi-spinner" />
                                        <span>AI 助教思考中...</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- 輸入區域 -->
                    <div class="input-area">
                        <InputText v-model="inputValue" placeholder="向 AI 助教提問..." class="message-input"
                            @keypress.enter="sendMessage" />
                        <Button :icon="isSending ? 'pi pi-spin pi-spinner' : 'pi pi-send'" :disabled="isSending"
                            aria-label="傳送" class="send-btn" @click="sendMessage" />
                    </div>
                </div>
            </div>
        </Transition>
    </Teleport>
</template>

<script setup lang="ts">
import { useToast } from 'primevue/usetoast'
import { marked } from 'marked'
import { API_TIMEOUT } from '~/utils/apiPolicy'
import type { AiAssistantMessage } from '~/types'

type Message = AiAssistantMessage

// --- Props & Emits ---
const props = defineProps<{
    visible: boolean
    videoName: string | null // 影片編碼(檔名)
    courseSeq: string | number
}>()

const emit = defineEmits<{
    close: []
}>()

// --- 狀態 ---
const toast = useToast()
const backendApi = useBackendApi()
const chatAreaRef = ref<HTMLDivElement | null>(null)
const inputValue = ref('')
const isSending = ref(false)
const sessionId = ref<string | null>(null)
const messages = ref<Message[]>([
    {
        id: '1',
        role: 'assistant',
        content: '你好！我是你的 AI 助教。有任何關於課程內容的問題都可以問我喔！',
        timestamp: new Date()
    }
])

// --- marked 設定 ---
marked.setOptions({
    breaks: true,
    gfm: true
})

const renderMarkdown = (content: string): string => {
    return marked.parse(content) as string
}

// --- 方法 ---
const scrollToBottom = () => {
    nextTick(() => {
        if (chatAreaRef.value) {
            chatAreaRef.value.scrollTop = chatAreaRef.value.scrollHeight
        }
    })
}

const sendMessage = async () => {
    if (!inputValue.value.trim() || isSending.value) return

    const userQuestion = inputValue.value.trim()
    const userMessage: Message = {
        id: Date.now().toString(),
        role: 'user',
        content: userQuestion,
        timestamp: new Date()
    }

    messages.value.push(userMessage)
    inputValue.value = ''
    scrollToBottom()

    isSending.value = true
    try {
        const response = await backendApi.post('/ai-talk/ask', {
            video_name: props.videoName, // 改傳影片編碼
            course_seq: props.courseSeq,
            question: userQuestion,
            session_id: sessionId.value
        }, { timeout: API_TIMEOUT.ai })

        const data = response.data
        if (data.error_code === 0) {
            // 儲存 session_id 用於下次對話
            if (data.data && data.data.session_id) {
                sessionId.value = data.data.session_id
            }

            const aiResponse: Message = {
                id: (Date.now() + 1).toString(),
                role: 'assistant',
                content: data.data.answer || '抱歉，我無法回答這個問題。',
                timestamp: new Date()
            }
            messages.value.push(aiResponse)
        } else {
            throw new Error(data.message || 'AI 回應異常')
        }
    } catch (error: any) {
        console.error('AI 助教發問失敗:', error)
        // 可選：在對話中顯示錯誤推播
        messages.value.push({
            id: (Date.now() + 2).toString(),
            role: 'assistant',
            content: '抱歉，請稍後再嘗試發問。',
            timestamp: new Date()
        })
    } finally {
        isSending.value = false
        scrollToBottom()
    }
}


// 監聽可見性，每次開啟時重置對話
watch(() => props.visible, (isVisible: boolean) => {
    if (isVisible) {
        messages.value = [
            {
                id: '1',
                role: 'assistant',
                content: '你好！我是你的 AI 助教。有任何關於課程內容的問題都可以問我喔！',
                timestamp: new Date()
            }
        ]
        inputValue.value = ''
        sessionId.value = null
    }
})

// 監聽 messages 變化，自動捲動
watch(messages, () => {
    scrollToBottom()
}, { deep: true })
</script>

<style scoped lang="scss">
.ai-modal-overlay {
    position: fixed;
    inset: 0;
    z-index: 1000;
    background: rgba(0, 0, 0, 0.4);
    backdrop-filter: blur(4px);
}

.ai-modal-container {
    position: fixed;
    inset: 0;
    z-index: 1001;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
}

.ai-modal {
    width: 100%;
    max-width: 640px;
    height: 70vh;
    max-height: 600px;
    display: flex;
    flex-direction: column;
    background: rgba(255, 255, 255, 0.95);
    backdrop-filter: blur(20px);
    border-radius: 0.75rem;
    border: 1px solid #e5e7eb;
    box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
    overflow: hidden;
}

.modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 1rem 1.25rem;
    background: rgba(255, 237, 213, 0.5);
    border-bottom: 1px solid #e5e7eb;

    .modal-title {
        font-size: 1.25rem;
        font-weight: 600;
        color: #0f172a;
        margin: 0;
    }
}

.chat-area {
    flex: 1;
    min-height: 0; // 關鍵！修正 flex 子元素溢出問題
    overflow-y: auto;
    padding: 1rem;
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

    .bubble-content {
        font-size: 0.9rem;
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

    &.ai {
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

// Markdown 渲染樣式
.markdown-body {
    :deep(p) {
        margin: 0 0 0.5em 0;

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
        margin: 0.75em 0 0.5em 0;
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
        background: rgba(0, 0, 0, 0.06);
        padding: 0.15em 0.4em;
        border-radius: 4px;
        font-size: 0.85em;
        font-family: 'Fira Code', 'Consolas', monospace;
    }

    :deep(pre) {
        background: #1e293b;
        color: #e2e8f0;
        padding: 0.75em 1em;
        border-radius: 6px;
        overflow-x: auto;
        margin: 0.5em 0;

        code {
            background: none;
            padding: 0;
            color: inherit;
        }
    }

    :deep(blockquote) {
        border-left: 3px solid #0284c7;
        margin: 0.5em 0;
        padding: 0.25em 0.75em;
        color: #475569;
        background: rgba(2, 132, 199, 0.05);
        border-radius: 0 4px 4px 0;
    }

    :deep(table) {
        border-collapse: collapse;
        width: 100%;
        margin: 0.5em 0;
        font-size: 0.85em;

        th,
        td {
            border: 1px solid #e2e8f0;
            padding: 0.4em 0.6em;
            text-align: left;
        }

        th {
            background: #f8fafc;
            font-weight: 600;
        }
    }

    :deep(a) {
        color: #0284c7;
        text-decoration: underline;
    }

    :deep(hr) {
        border: none;
        border-top: 1px solid #e2e8f0;
        margin: 0.75em 0;
    }
}

.input-area {
    display: flex;
    gap: 0.5rem;
    padding: 1rem;
    border-top: 1px solid #e5e7eb;
    background: rgba(249, 250, 251, 0.5);
}

.message-input {
    flex: 1;
}

.send-btn {
    background: #f97316;
    border-color: #f97316;
    color: white;

    &:hover {
        background: #ea580c;
        border-color: #ea580c;
    }
}

.loading-indicator {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: #64748b;
    font-size: 0.875rem;

    i {
        font-size: 1rem;
        color: #0284c7;
    }
}

// 動畫
.slide-up-enter-active,
.slide-up-leave-active {
    transition: all 0.3s ease;
}

.slide-up-enter-from,
.slide-up-leave-to {
    opacity: 0;
    transform: translateY(20px);
}

@media (prefers-color-scheme: dark) {
    .ai-modal {
        background: rgba(255, 255, 255, 0.95) !important;
        background-color: #ffffff !important;
        color: #334155 !important;
    }

    .modal-header {
        background: white !important;
    }

    .chat-area {
        background: #f8fafc !important;
    }

    .input-area {
        background: white !important;
    }
}
</style>