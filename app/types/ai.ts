/** AI 助理對話訊息 */
export interface AiAssistantMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
}
