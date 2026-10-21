/** AI 助理對話訊息 */
export interface AiAssistantMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
}

/** AI 回答引用的課程段落（/qa/askSubject 的 segments 整理後） */
export interface AiSource {
  videoFile: string
  lesson: string
  title: string
  seconds: number
  timeText: string
}

/** 持久化的一則 AI 對話訊息（不含問候語） */
export interface StoredAiMessage {
  role: 'user' | 'assistant'
  content: string
  sources?: AiSource[]
}
