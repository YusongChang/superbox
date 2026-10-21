import { describe, it, expect, beforeEach } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPersistedState } from 'pinia-plugin-persistedstate'
import { setActivePinia, createPinia } from 'pinia'
import { useAiConversationStore, AI_CONVERSATION_MAX_MESSAGES } from '~/stores/aiConversation'
import type { AiSource, StoredAiMessage } from '~/types'

const makeSource = (): AiSource => ({
  videoFile: 'V001',
  lesson: '第一課',
  title: '導論',
  seconds: 90,
  timeText: '01:30',
})

const makeMessages = (n: number): StoredAiMessage[] =>
  Array.from({ length: n }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `訊息 ${i}`,
  }))

describe('AI Conversation Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('上限常數為 100', () => {
    expect(AI_CONVERSATION_MAX_MESSAGES).toBe(100)
  })

  it('初始狀態：subject 為空字串、sessionId 為 null、messages 為空陣列', () => {
    const store = useAiConversationStore()
    expect(store.subject).toBe('')
    expect(store.sessionId).toBeNull()
    expect(store.messages).toEqual([])
  })

  describe('conversationFor', () => {
    it('空字串代碼回傳 null，即使 subject 也是空字串', () => {
      const store = useAiConversationStore()
      expect(store.conversationFor('')).toBeNull()
      store.save('SUB-A', 's1', makeMessages(2))
      expect(store.conversationFor('')).toBeNull()
    })

    it('尚未儲存時任何科目都回傳 null', () => {
      expect(useAiConversationStore().conversationFor('SUB-A')).toBeNull()
    })

    it('科目相符時回傳 sessionId 與訊息', () => {
      const store = useAiConversationStore()
      const messages: StoredAiMessage[] = [
        { role: 'user', content: '問題' },
        { role: 'assistant', content: '答案', sources: [makeSource()] },
      ]
      store.save('SUB-A', 'sess-1', messages)

      expect(store.conversationFor('SUB-A')).toEqual({ sessionId: 'sess-1', messages })
    })

    it('儲存科目 B 後，科目 A 回傳 null', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', 'sess-a', makeMessages(2))
      store.save('SUB-B', 'sess-b', makeMessages(3))

      expect(store.conversationFor('SUB-A')).toBeNull()
      expect(store.conversationFor('SUB-B')?.sessionId).toBe('sess-b')
      expect(store.conversationFor('SUB-B')?.messages).toHaveLength(3)
    })

    it('科目不同時回傳 null 且不改動已存內容', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', 'sess-a', makeMessages(2))

      expect(store.conversationFor('SUB-OTHER')).toBeNull()
      expect(store.subject).toBe('SUB-A')
      expect(store.messages).toHaveLength(2)
    })

    it('回傳的是複本：改動回傳的陣列、訊息與來源不影響 store', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', 's1', [{ role: 'assistant', content: '答案', sources: [makeSource()] }])

      const got = store.conversationFor('SUB-A')!
      got.messages.push({ role: 'user', content: '多出來' })
      got.messages[0]!.content = '被改了'
      got.messages[0]!.sources![0]!.title = '被改了'
      got.messages[0]!.sources!.push(makeSource())

      const again = store.conversationFor('SUB-A')!
      expect(again.messages).toHaveLength(1)
      expect(again.messages[0]!.content).toBe('答案')
      expect(again.messages[0]!.sources).toHaveLength(1)
      expect(again.messages[0]!.sources![0]!.title).toBe('導論')
    })
  })

  describe('save', () => {
    it('一併設定 subject、sessionId 與 messages', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', 'sess-1', makeMessages(2))

      expect(store.subject).toBe('SUB-A')
      expect(store.sessionId).toBe('sess-1')
      expect(store.messages).toEqual(makeMessages(2))
    })

    it('sessionId 可為 null', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', null, makeMessages(1))
      expect(store.sessionId).toBeNull()
      expect(store.conversationFor('SUB-A')?.sessionId).toBeNull()
    })

    it('剛好 100 則時全部保留', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', 's', makeMessages(100))
      expect(store.messages).toHaveLength(100)
      expect(store.messages[0]!.content).toBe('訊息 0')
    })

    it('超過 100 則（105）只保留最後 100 則並維持順序', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', 's', makeMessages(105))

      expect(store.messages).toHaveLength(100)
      expect(store.messages[0]!.content).toBe('訊息 5')
      expect(store.messages[99]!.content).toBe('訊息 104')
      expect(store.messages.map((m) => m.content)).toEqual(
        makeMessages(105)
          .slice(5)
          .map((m) => m.content),
      )
    })

    it('每則訊息只留 role、content，非空 sources 才保留', () => {
      const store = useAiConversationStore()
      const input = [
        { role: 'user', content: '問', id: 'x1', timestamp: 123 },
        { role: 'assistant', content: '答', sources: [makeSource()], id: 'x2', timestamp: 456 },
      ] as StoredAiMessage[]
      store.save('SUB-A', 's', input)

      expect(store.messages[0]).toEqual({ role: 'user', content: '問' })
      expect(store.messages[1]).toEqual({ role: 'assistant', content: '答', sources: [makeSource()] })
      expect(Object.keys(store.messages[0]!).sort()).toEqual(['content', 'role'])
      expect(Object.keys(store.messages[1]!).sort()).toEqual(['content', 'role', 'sources'])
    })

    it('空的 sources 陣列會被丟掉（沒有 sources 屬性）', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', 's', [{ role: 'assistant', content: '答', sources: [] }])

      expect(store.messages[0]).toEqual({ role: 'assistant', content: '答' })
      expect(store.messages[0]).not.toHaveProperty('sources')
    })

    it('儲存的是複本：之後改動傳入的訊息、來源或陣列不影響 store', () => {
      const store = useAiConversationStore()
      const input: StoredAiMessage[] = [
        { role: 'assistant', content: '答', sources: [makeSource()] },
        { role: 'user', content: '問' },
      ]
      store.save('SUB-A', 's', input)

      input[0]!.content = '被改了'
      input[0]!.sources![0]!.title = '被改了'
      input[0]!.sources!.push(makeSource())
      input.push({ role: 'user', content: '多出來' })

      expect(store.messages).toHaveLength(2)
      expect(store.messages[0]!.content).toBe('答')
      expect(store.messages[0]!.sources).toHaveLength(1)
      expect(store.messages[0]!.sources![0]!.title).toBe('導論')
    })

    it('再次儲存會整批取代先前內容', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', 'old', makeMessages(5))
      store.save('SUB-A', 'new', makeMessages(1))

      expect(store.sessionId).toBe('new')
      expect(store.messages).toHaveLength(1)
    })
  })

  describe('clear', () => {
    it('回到初始狀態', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', 'sess-1', makeMessages(3))

      store.clear()

      expect(store.subject).toBe('')
      expect(store.sessionId).toBeNull()
      expect(store.messages).toEqual([])
      expect(store.conversationFor('SUB-A')).toBeNull()
    })
  })

  describe('持久化', () => {
    it('寫入 localStorage 的 aiConversation，只含 subject、sessionId、messages', async () => {
      localStorage.removeItem('aiConversation')
      const pinia = createPinia()
      pinia.use(createPersistedState())
      createApp({ render: () => null }).use(pinia)
      setActivePinia(pinia)
      const store = useAiConversationStore()

      store.save('SUB-A', 'sess-1', [{ role: 'user', content: '你好' }])
      await nextTick()

      const raw = localStorage.getItem('aiConversation')
      expect(raw).not.toBeNull()
      const saved = JSON.parse(raw!)
      expect(Object.keys(saved).sort()).toEqual(['messages', 'sessionId', 'subject'])
      expect(saved.subject).toBe('SUB-A')
      expect(saved.sessionId).toBe('sess-1')
      expect(saved.messages).toEqual([{ role: 'user', content: '你好' }])
      localStorage.removeItem('aiConversation')
    })
  })
})
