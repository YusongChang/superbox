import { describe, it, expect, beforeEach } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPersistedState } from 'pinia-plugin-persistedstate'
import { setActivePinia, createPinia } from 'pinia'
import {
  useAiConversationStore,
  AI_CONVERSATION_MAX_MESSAGES,
  AI_CONVERSATION_TTL_MS,
} from '~/stores/aiConversation'
import type { AiSource, StoredAiMessage } from '~/types'

const T0 = 1_000_000
const OWNER = 'user-1'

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

/** 直接寫入 store 狀態，模擬損毀或被竄改的 localStorage 內容 */
const corrupt = (store: ReturnType<typeof useAiConversationStore>, messages: unknown) => {
  store.save('SUB-A', OWNER, 's', [], T0)
  ;(store as any).messages = messages
}

describe('AI Conversation Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('常數：上限 100 則、有效期 24 小時', () => {
    expect(AI_CONVERSATION_MAX_MESSAGES).toBe(100)
    expect(AI_CONVERSATION_TTL_MS).toBe(86_400_000)
  })

  it('初始狀態', () => {
    const store = useAiConversationStore()
    expect(store.subject).toBe('')
    expect(store.owner).toBe('')
    expect(store.savedAt).toBe(0)
    expect(store.sessionId).toBeNull()
    expect(store.messages).toEqual([])
  })

  describe('conversationFor：基本比對', () => {
    it('空字串科目代碼回傳 null 且不清除已存內容', () => {
      const store = useAiConversationStore()
      expect(store.conversationFor('', OWNER, T0)).toBeNull()
      store.save('SUB-A', OWNER, 's1', makeMessages(2), T0)
      expect(store.conversationFor('', OWNER, T0)).toBeNull()
      expect(store.subject).toBe('SUB-A')
      expect(store.messages).toHaveLength(2)
    })

    it('空字串 owner 回傳 null 且不清除已存內容', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 's1', makeMessages(2), T0)
      expect(store.conversationFor('SUB-A', '', T0)).toBeNull()
      expect(store.subject).toBe('SUB-A')
      expect(store.owner).toBe(OWNER)
      expect(store.savedAt).toBe(T0)
      expect(store.messages).toHaveLength(2)
    })

    it('尚未儲存時回傳 null', () => {
      expect(useAiConversationStore().conversationFor('SUB-A', OWNER, T0)).toBeNull()
    })

    it('科目與 owner 相符時回傳 sessionId 與訊息', () => {
      const store = useAiConversationStore()
      const messages: StoredAiMessage[] = [
        { role: 'user', content: '問題' },
        { role: 'assistant', content: '答案', sources: [makeSource()] },
      ]
      store.save('SUB-A', OWNER, 'sess-1', messages, T0)

      expect(store.conversationFor('SUB-A', OWNER, T0 + 1)).toEqual({
        sessionId: 'sess-1',
        messages,
      })
    })

    it('儲存科目 B 後，科目 A 回傳 null', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 'sess-a', makeMessages(2), T0)
      store.save('SUB-B', OWNER, 'sess-b', makeMessages(3), T0)

      expect(store.conversationFor('SUB-A', OWNER, T0)).toBeNull()
      expect(store.conversationFor('SUB-B', OWNER, T0)?.sessionId).toBe('sess-b')
      expect(store.conversationFor('SUB-B', OWNER, T0)?.messages).toHaveLength(3)
    })

    it('科目不同時回傳 null 且不清除已存內容', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 'sess-a', makeMessages(2), T0)

      expect(store.conversationFor('SUB-OTHER', OWNER, T0)).toBeNull()
      expect(store.subject).toBe('SUB-A')
      expect(store.owner).toBe(OWNER)
      expect(store.savedAt).toBe(T0)
      expect(store.sessionId).toBe('sess-a')
      expect(store.messages).toHaveLength(2)
    })

    it('回傳的是複本：改動回傳的陣列、訊息與來源不影響 store', () => {
      const store = useAiConversationStore()
      store.save(
        'SUB-A',
        OWNER,
        's1',
        [{ role: 'assistant', content: '答案', sources: [makeSource()] }],
        T0,
      )

      const got = store.conversationFor('SUB-A', OWNER, T0)!
      got.messages.push({ role: 'user', content: '多出來' })
      got.messages[0]!.content = '被改了'
      got.messages[0]!.sources![0]!.title = '被改了'
      got.messages[0]!.sources!.push(makeSource())

      const again = store.conversationFor('SUB-A', OWNER, T0)!
      expect(again.messages).toHaveLength(1)
      expect(again.messages[0]!.content).toBe('答案')
      expect(again.messages[0]!.sources).toHaveLength(1)
      expect(again.messages[0]!.sources![0]!.title).toBe('導論')
    })
  })

  describe('conversationFor：判斷順序（v4）', () => {
    it('科目與 owner 都不同時，仍因 owner 不符而清空', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 'sess-a', makeMessages(2), T0)

      expect(store.conversationFor('SUB-OTHER', 'user-2', T0)).toBeNull()

      expect(store.subject).toBe('')
      expect(store.owner).toBe('')
      expect(store.savedAt).toBe(0)
      expect(store.sessionId).toBeNull()
      expect(store.messages).toEqual([])
    })

    it('科目不同且已過期時，仍因過期而清空', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 'sess-a', makeMessages(2), T0)

      expect(
        store.conversationFor('SUB-OTHER', OWNER, T0 + AI_CONVERSATION_TTL_MS + 1),
      ).toBeNull()

      expect(store.subject).toBe('')
      expect(store.owner).toBe('')
      expect(store.savedAt).toBe(0)
      expect(store.messages).toEqual([])
    })

    it('科目不同且 savedAt 無效時，仍清空', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 'sess-a', makeMessages(2), T0)
      store.savedAt = NaN

      expect(store.conversationFor('SUB-OTHER', OWNER, T0)).toBeNull()

      expect(store.subject).toBe('')
      expect(store.savedAt).toBe(0)
      expect(store.messages).toEqual([])
    })

    it('科目不同、owner 相同且未過期（剛好 TTL）時，回傳 null 且不清空', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 'sess-a', makeMessages(2), T0)

      expect(store.conversationFor('SUB-OTHER', OWNER, T0 + AI_CONVERSATION_TTL_MS)).toBeNull()

      expect(store.subject).toBe('SUB-A')
      expect(store.owner).toBe(OWNER)
      expect(store.savedAt).toBe(T0)
      expect(store.sessionId).toBe('sess-a')
      expect(store.messages).toHaveLength(2)
    })

    it('空代碼或空 owner 即使 owner 不符、已過期也不清空', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 'sess-a', makeMessages(2), T0)
      const late = T0 + AI_CONVERSATION_TTL_MS + 1

      expect(store.conversationFor('', 'user-2', late)).toBeNull()
      expect(store.conversationFor('SUB-A', '', late)).toBeNull()
      expect(store.conversationFor('', '', late)).toBeNull()

      expect(store.subject).toBe('SUB-A')
      expect(store.owner).toBe(OWNER)
      expect(store.savedAt).toBe(T0)
      expect(store.messages).toHaveLength(2)
    })

    it('store 為空時，任何參數都回傳 null 且狀態不變', () => {
      const store = useAiConversationStore()

      expect(store.conversationFor('SUB-A', OWNER, T0)).toBeNull()
      expect(store.conversationFor('', '', T0)).toBeNull()
      expect(store.conversationFor('SUB-A', '', T0)).toBeNull()
      expect(store.conversationFor('', OWNER, T0)).toBeNull()

      expect(store.subject).toBe('')
      expect(store.owner).toBe('')
      expect(store.savedAt).toBe(0)
      expect(store.sessionId).toBeNull()
      expect(store.messages).toEqual([])
    })
  })

  describe('欄位逐一複製（v4）', () => {
    it('conversationFor 結果不含儲存訊息與來源上多餘的欄位', () => {
      const store = useAiConversationStore()
      corrupt(store, [
        {
          role: 'assistant',
          content: 'a',
          extra: 'x',
          id: 7,
          sources: [
            {
              videoFile: 'V1',
              lesson: 'L',
              title: 'T',
              seconds: 3,
              timeText: '00:03',
              junk: true,
              nested: { a: 1 },
            },
          ],
        },
        { role: 'user', content: 'u', __proto_like: 1 },
      ])

      const msgs = store.conversationFor('SUB-A', OWNER, T0)!.messages
      expect(Object.keys(msgs[0]!).sort()).toEqual(['content', 'role', 'sources'])
      expect(Object.keys(msgs[0]!.sources![0]!).sort()).toEqual([
        'lesson',
        'seconds',
        'timeText',
        'title',
        'videoFile',
      ])
      expect(Object.keys(msgs[1]!).sort()).toEqual(['content', 'role'])
    })

    it('save 的輸入帶多餘欄位時，store.messages 與 sources 都不含這些欄位', () => {
      const store = useAiConversationStore()
      const input = [
        {
          role: 'assistant',
          content: '答',
          extra: 1,
          sources: [{ ...makeSource(), junk: 'x', nested: { a: 1 } }],
        },
      ] as unknown as StoredAiMessage[]
      store.save('SUB-A', OWNER, 's', input, T0)

      expect(Object.keys(store.messages[0]!).sort()).toEqual(['content', 'role', 'sources'])
      expect(Object.keys(store.messages[0]!.sources![0]!).sort()).toEqual([
        'lesson',
        'seconds',
        'timeText',
        'title',
        'videoFile',
      ])
      expect(store.messages[0]!.sources![0]).toEqual(makeSource())
    })
  })

  describe('lessonFallback 旗標', () => {
    const BAD_VALUES: Array<[string, unknown]> = [
      ['false', false],
      ['字串 "true"', 'true'],
      ['數字 1', 1],
      ['數字 0', 0],
      ['null', null],
      ['物件', {}],
    ]

    it('save：只有嚴格等於 true 的 lessonFallback 會保留', () => {
      const store = useAiConversationStore()
      store.save(
        'SUB-A',
        OWNER,
        's',
        [
          { role: 'user', content: '問' },
          { role: 'assistant', content: '答', lessonFallback: true },
        ],
        T0,
      )

      expect(store.messages[1]).toEqual({ role: 'assistant', content: '答', lessonFallback: true })
      expect(store.messages[1]!.lessonFallback).toBe(true)
    })

    it.each(BAD_VALUES)('save：lessonFallback 為 %s 時丟掉，不帶這個鍵', (_name, value) => {
      const store = useAiConversationStore()
      store.save(
        'SUB-A',
        OWNER,
        's',
        [
          { role: 'assistant', content: '答', lessonFallback: value },
        ] as unknown as StoredAiMessage[],
        T0,
      )

      expect(store.messages[0]).toEqual({ role: 'assistant', content: '答' })
      expect(store.messages[0]).not.toHaveProperty('lessonFallback')
    })

    it('save：沒有 lessonFallback 的訊息沒有這個鍵（包含帶 sources 的）', () => {
      const store = useAiConversationStore()
      store.save(
        'SUB-A',
        OWNER,
        's',
        [
          { role: 'user', content: '問' },
          { role: 'assistant', content: '答', sources: [makeSource()] },
        ],
        T0,
      )

      for (const m of store.messages) expect(m).not.toHaveProperty('lessonFallback')
      expect(Object.keys(store.messages[1]!).sort()).toEqual(['content', 'role', 'sources'])
    })

    it('save：lessonFallback 與 sources 可以並存，鍵恰好是 content、lessonFallback、role、sources', () => {
      const store = useAiConversationStore()
      store.save(
        'SUB-A',
        OWNER,
        's',
        [{ role: 'assistant', content: '答', sources: [makeSource()], lessonFallback: true }],
        T0,
      )

      expect(Object.keys(store.messages[0]!).sort()).toEqual([
        'content',
        'lessonFallback',
        'role',
        'sources',
      ])
    })

    it('conversationFor：儲存的 lessonFallback 為 true 時還原', () => {
      const store = useAiConversationStore()
      store.save(
        'SUB-A',
        OWNER,
        's',
        [
          { role: 'user', content: '問' },
          { role: 'assistant', content: '答', lessonFallback: true },
        ],
        T0,
      )

      const got = store.conversationFor('SUB-A', OWNER, T0)!
      expect(got.messages).toEqual([
        { role: 'user', content: '問' },
        { role: 'assistant', content: '答', lessonFallback: true },
      ])
    })

    it.each(BAD_VALUES)(
      'conversationFor：被竄改成 %s 的 lessonFallback 丟掉，其餘內容保留',
      (_name, value) => {
        const store = useAiConversationStore()
        corrupt(store, [{ role: 'assistant', content: '答', lessonFallback: value }])

        const msgs = store.conversationFor('SUB-A', OWNER, T0)!.messages
        expect(msgs).toEqual([{ role: 'assistant', content: '答' }])
        expect(msgs[0]).not.toHaveProperty('lessonFallback')
      },
    )

    it('conversationFor：沒有 lessonFallback 的訊息沒有這個鍵；混合清單逐則判斷', () => {
      const store = useAiConversationStore()
      corrupt(store, [
        { role: 'user', content: '問' },
        { role: 'assistant', content: 'a', lessonFallback: true },
        { role: 'assistant', content: 'b', lessonFallback: 'true' },
        { role: 'assistant', content: 'c' },
      ])

      const msgs = store.conversationFor('SUB-A', OWNER, T0)!.messages
      expect(msgs.map((m) => m.lessonFallback)).toEqual([undefined, true, undefined, undefined])
      expect(msgs[0]).not.toHaveProperty('lessonFallback')
      expect(msgs[2]).not.toHaveProperty('lessonFallback')
      expect(msgs[3]).not.toHaveProperty('lessonFallback')
    })

    it('conversationFor 回傳的是複本：改動回傳的訊息不影響 store 內的 lessonFallback', () => {
      const store = useAiConversationStore()
      store.save(
        'SUB-A',
        OWNER,
        's',
        [{ role: 'assistant', content: '答', lessonFallback: true }],
        T0,
      )

      const got = store.conversationFor('SUB-A', OWNER, T0)!
      delete got.messages[0]!.lessonFallback

      expect(store.conversationFor('SUB-A', OWNER, T0)!.messages[0]!.lessonFallback).toBe(true)
    })

    it('寫入 localStorage 的 messages 含 lessonFallback: true', async () => {
      localStorage.removeItem('aiConversation')
      const pinia = createPinia()
      pinia.use(createPersistedState())
      createApp({ render: () => null }).use(pinia)
      setActivePinia(pinia)
      const store = useAiConversationStore()

      store.save(
        'SUB-A',
        OWNER,
        's',
        [
          { role: 'user', content: '問' },
          { role: 'assistant', content: '答', lessonFallback: true },
        ],
        T0,
      )
      await nextTick()

      const saved = JSON.parse(localStorage.getItem('aiConversation')!)
      expect(saved.messages).toEqual([
        { role: 'user', content: '問' },
        { role: 'assistant', content: '答', lessonFallback: true },
      ])
      localStorage.removeItem('aiConversation')
    })
  })

  describe('寫入者代號（v4）', () => {
    it('claimWriter 回傳遞增的正數', () => {
      const store = useAiConversationStore()
      const a = store.claimWriter()
      const b = store.claimWriter()
      const c = store.claimWriter()

      expect(a).toBeGreaterThan(0)
      expect(b).toBeGreaterThan(a)
      expect(c).toBeGreaterThan(b)
    })

    it('只有最新領取的代號 isWriter 為 true', () => {
      const store = useAiConversationStore()
      const a = store.claimWriter()
      expect(store.isWriter(a)).toBe(true)

      const b = store.claimWriter()
      expect(store.isWriter(b)).toBe(true)
      expect(store.isWriter(a)).toBe(false)
    })

    it('0、從未領取的數字與負數都不是寫入者', () => {
      const store = useAiConversationStore()
      expect(store.isWriter(0)).toBe(false)
      const a = store.claimWriter()
      expect(store.isWriter(0)).toBe(false)
      expect(store.isWriter(a + 1)).toBe(false)
      expect(store.isWriter(a + 100)).toBe(false)
      expect(store.isWriter(-1)).toBe(false)
    })

    it('尚未領取過任何代號時，isWriter(0) 為 false', () => {
      expect(useAiConversationStore().isWriter(0)).toBe(false)
    })

    it('寫入者代號不會寫入 localStorage', async () => {
      localStorage.removeItem('aiConversation')
      const pinia = createPinia()
      pinia.use(createPersistedState())
      createApp({ render: () => null }).use(pinia)
      setActivePinia(pinia)
      const store = useAiConversationStore()

      store.claimWriter()
      store.save('SUB-A', OWNER, 'sess-1', [{ role: 'user', content: '你好' }], T0)
      await nextTick()

      const saved = JSON.parse(localStorage.getItem('aiConversation')!)
      expect(saved).not.toHaveProperty('writerId')
      expect(Object.keys(saved).sort()).toEqual([
        'messages',
        'owner',
        'savedAt',
        'sessionId',
        'subject',
      ])
      localStorage.removeItem('aiConversation')
    })
  })

  describe('conversationFor：owner 不同', () => {
    it('回傳 null 並清空 store', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 'sess-a', makeMessages(2), T0)

      expect(store.conversationFor('SUB-A', 'user-2', T0)).toBeNull()

      expect(store.subject).toBe('')
      expect(store.owner).toBe('')
      expect(store.savedAt).toBe(0)
      expect(store.messages).toEqual([])
    })

    it('清空後原 owner 也拿不回對話', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 'sess-a', makeMessages(2), T0)
      store.conversationFor('SUB-A', 'user-2', T0)

      expect(store.conversationFor('SUB-A', OWNER, T0)).toBeNull()
    })
  })

  describe('conversationFor：有效期限', () => {
    it('剛好 TTL 仍回傳', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 's', makeMessages(2), T0)

      const got = store.conversationFor('SUB-A', OWNER, T0 + AI_CONVERSATION_TTL_MS)
      expect(got).not.toBeNull()
      expect(got!.messages).toHaveLength(2)
    })

    it('超過 TTL 1ms 回傳 null 並清空', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 's', makeMessages(2), T0)

      expect(store.conversationFor('SUB-A', OWNER, T0 + AI_CONVERSATION_TTL_MS + 1)).toBeNull()

      expect(store.subject).toBe('')
      expect(store.owner).toBe('')
      expect(store.savedAt).toBe(0)
      expect(store.sessionId).toBeNull()
      expect(store.messages).toEqual([])
    })

    it('now 早於 savedAt（時鐘倒退）仍回傳', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 's', makeMessages(1), T0)

      expect(store.conversationFor('SUB-A', OWNER, T0 - 5_000)).not.toBeNull()
    })

    it('savedAt 為 0 時回傳 null 並清空', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 's', makeMessages(1), T0)
      store.savedAt = 0

      expect(store.conversationFor('SUB-A', OWNER, T0)).toBeNull()
      expect(store.subject).toBe('')
      expect(store.messages).toEqual([])
    })

    it('savedAt 為 NaN 時回傳 null 並清空', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 's', makeMessages(1), T0)
      store.savedAt = NaN

      expect(store.conversationFor('SUB-A', OWNER, T0)).toBeNull()
      expect(store.subject).toBe('')
      expect(store.savedAt).toBe(0)
    })

    it('savedAt 不是數字時回傳 null 並清空', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 's', makeMessages(1), T0)
      ;(store as any).savedAt = '123456'

      expect(store.conversationFor('SUB-A', OWNER, T0)).toBeNull()
      expect(store.subject).toBe('')
      expect(store.savedAt).toBe(0)
    })

    it('不傳 now 時以目前時間判斷（剛存的對話可取回）', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 's', makeMessages(1))

      expect(store.savedAt).toBeGreaterThan(0)
      expect(store.conversationFor('SUB-A', OWNER)).not.toBeNull()
    })
  })

  describe('conversationFor：驗證回傳內容', () => {
    it('messages 不是陣列時回傳空陣列，不拋錯', () => {
      const store = useAiConversationStore()
      corrupt(store, 'x')

      const got = store.conversationFor('SUB-A', OWNER, T0)
      expect(got).not.toBeNull()
      expect(got!.messages).toEqual([])
    })

    it('messages 為 null 時回傳空陣列', () => {
      const store = useAiConversationStore()
      corrupt(store, null)
      expect(store.conversationFor('SUB-A', OWNER, T0)?.messages).toEqual([])
    })

    it('丟掉 null、非物件、role 不合法、content 不是字串的項目', () => {
      const store = useAiConversationStore()
      corrupt(store, [
        null,
        undefined,
        'str',
        42,
        { role: 'system', content: '系統' },
        { role: 'user' },
        { role: 'user', content: 123 },
        { role: 'assistant', content: null },
        { content: '沒有 role' },
        { role: 'user', content: '好的' },
        { role: 'assistant', content: '' },
      ])

      expect(store.conversationFor('SUB-A', OWNER, T0)!.messages).toEqual([
        { role: 'user', content: '好的' },
        { role: 'assistant', content: '' },
      ])
    })

    it('sources 不是陣列時丟掉', () => {
      const store = useAiConversationStore()
      corrupt(store, [
        { role: 'assistant', content: 'a', sources: 'x' },
        { role: 'assistant', content: 'b', sources: { videoFile: 'V1', seconds: 1 } },
        { role: 'assistant', content: 'c', sources: null },
      ])

      const msgs = store.conversationFor('SUB-A', OWNER, T0)!.messages
      expect(msgs).toHaveLength(3)
      for (const m of msgs) expect(m).not.toHaveProperty('sources')
    })

    it('sources 只留 videoFile 為非空字串且 seconds 為有限數字 >= 0 的項目', () => {
      const store = useAiConversationStore()
      corrupt(store, [
        {
          role: 'assistant',
          content: 'a',
          sources: [
            { videoFile: 'V1', lesson: 'L', title: 'T', seconds: 0, timeText: '00:00' },
            { videoFile: 'V2', lesson: 'L', title: 'T', seconds: 12.5, timeText: '00:12' },
            { videoFile: '', lesson: 'L', title: 'T', seconds: 5, timeText: '' },
            { videoFile: 123, lesson: 'L', title: 'T', seconds: 5, timeText: '' },
            { lesson: 'L', title: 'T', seconds: 5, timeText: '' },
            { videoFile: 'V3', seconds: -1 },
            { videoFile: 'V4', seconds: NaN },
            { videoFile: 'V5', seconds: Infinity },
            { videoFile: 'V6', seconds: '10' },
            { videoFile: 'V7' },
            null,
            'x',
            7,
          ],
        },
      ])

      const sources = store.conversationFor('SUB-A', OWNER, T0)!.messages[0]!.sources!
      expect(sources.map((s) => s.videoFile)).toEqual(['V1', 'V2'])
      expect(sources[0]!.seconds).toBe(0)
      expect(sources[1]!.seconds).toBe(12.5)
    })

    it('lesson、title、timeText 不是字串時改為空字串', () => {
      const store = useAiConversationStore()
      corrupt(store, [
        {
          role: 'assistant',
          content: 'a',
          sources: [{ videoFile: 'V1', seconds: 3, lesson: 1, title: null, timeText: {} }],
        },
      ])

      expect(store.conversationFor('SUB-A', OWNER, T0)!.messages[0]!.sources).toEqual([
        { videoFile: 'V1', seconds: 3, lesson: '', title: '', timeText: '' },
      ])
    })

    it('篩選後 sources 為空時不帶 sources 屬性', () => {
      const store = useAiConversationStore()
      corrupt(store, [
        { role: 'assistant', content: 'a', sources: [{ videoFile: '', seconds: 1 }, null] },
        { role: 'assistant', content: 'b', sources: [] },
      ])

      const msgs = store.conversationFor('SUB-A', OWNER, T0)!.messages
      expect(msgs).toEqual([
        { role: 'assistant', content: 'a' },
        { role: 'assistant', content: 'b' },
      ])
      for (const m of msgs) expect(m).not.toHaveProperty('sources')
    })

    it('sessionId 不是字串或為空字串時回傳 null，合法字串則保留', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 'good', makeMessages(1), T0)
      expect(store.conversationFor('SUB-A', OWNER, T0)!.sessionId).toBe('good')
      ;(store as any).sessionId = 123
      expect(store.conversationFor('SUB-A', OWNER, T0)!.sessionId).toBeNull()
      ;(store as any).sessionId = {}
      expect(store.conversationFor('SUB-A', OWNER, T0)!.sessionId).toBeNull()
      store.sessionId = ''
      expect(store.conversationFor('SUB-A', OWNER, T0)!.sessionId).toBeNull()
    })

    it('狀態嚴重損毀時不拋錯', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 's', [], T0)
      store.$state = {
        subject: 'SUB-A',
        owner: OWNER,
        savedAt: T0,
        sessionId: 5,
        messages: { length: 3 },
      } as any

      expect(() => store.conversationFor('SUB-A', OWNER, T0)).not.toThrow()
      expect(store.conversationFor('SUB-A', OWNER, T0)).toEqual({ sessionId: null, messages: [] })
    })
  })

  describe('save', () => {
    it('一併設定 subject、owner、savedAt、sessionId 與 messages', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 'sess-1', makeMessages(2), T0)

      expect(store.subject).toBe('SUB-A')
      expect(store.owner).toBe(OWNER)
      expect(store.savedAt).toBe(T0)
      expect(store.sessionId).toBe('sess-1')
      expect(store.messages).toEqual(makeMessages(2))
    })

    it('不傳 now 時 savedAt 為呼叫當下的時間', () => {
      const store = useAiConversationStore()
      const before = Date.now()
      store.save('SUB-A', OWNER, 's', makeMessages(1))
      const after = Date.now()

      expect(store.savedAt).toBeGreaterThanOrEqual(before)
      expect(store.savedAt).toBeLessThanOrEqual(after)
    })

    it('再次儲存會更新 savedAt', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 's', makeMessages(1), T0)
      store.save('SUB-A', OWNER, 's', makeMessages(2), T0 + 500)
      expect(store.savedAt).toBe(T0 + 500)
    })

    it('sessionId 可為 null', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, null, makeMessages(1), T0)
      expect(store.sessionId).toBeNull()
      expect(store.conversationFor('SUB-A', OWNER, T0)?.sessionId).toBeNull()
    })

    it('剛好 100 則時全部保留', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 's', makeMessages(100), T0)
      expect(store.messages).toHaveLength(100)
      expect(store.messages[0]!.content).toBe('訊息 0')
    })

    it('超過 100 則（105）只保留最後 100 則並維持順序', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 's', makeMessages(105), T0)

      expect(store.messages).toHaveLength(100)
      expect(store.messages[0]!.content).toBe('訊息 5')
      expect(store.messages[99]!.content).toBe('訊息 104')
    })

    it('每則訊息只留 role、content，非空 sources 才保留', () => {
      const store = useAiConversationStore()
      const input = [
        { role: 'user', content: '問', id: 'x1', timestamp: 123 },
        { role: 'assistant', content: '答', sources: [makeSource()], id: 'x2', timestamp: 456 },
      ] as StoredAiMessage[]
      store.save('SUB-A', OWNER, 's', input, T0)

      expect(store.messages[0]).toEqual({ role: 'user', content: '問' })
      expect(store.messages[1]).toEqual({
        role: 'assistant',
        content: '答',
        sources: [makeSource()],
      })
      expect(Object.keys(store.messages[0]!).sort()).toEqual(['content', 'role'])
      expect(Object.keys(store.messages[1]!).sort()).toEqual(['content', 'role', 'sources'])
    })

    it('空的 sources 陣列會被丟掉（沒有 sources 屬性）', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 's', [{ role: 'assistant', content: '答', sources: [] }], T0)

      expect(store.messages[0]).toEqual({ role: 'assistant', content: '答' })
      expect(store.messages[0]).not.toHaveProperty('sources')
    })

    it('儲存的是複本：之後改動傳入的訊息、來源或陣列不影響 store', () => {
      const store = useAiConversationStore()
      const input: StoredAiMessage[] = [
        { role: 'assistant', content: '答', sources: [makeSource()] },
        { role: 'user', content: '問' },
      ]
      store.save('SUB-A', OWNER, 's', input, T0)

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
      store.save('SUB-A', OWNER, 'old', makeMessages(5), T0)
      store.save('SUB-A', 'user-2', 'new', makeMessages(1), T0)

      expect(store.owner).toBe('user-2')
      expect(store.sessionId).toBe('new')
      expect(store.messages).toHaveLength(1)
    })
  })

  describe('clear', () => {
    it('五個欄位都回到初始狀態', () => {
      const store = useAiConversationStore()
      store.save('SUB-A', OWNER, 'sess-1', makeMessages(3), T0)

      store.clear()

      expect(store.subject).toBe('')
      expect(store.owner).toBe('')
      expect(store.savedAt).toBe(0)
      expect(store.sessionId).toBeNull()
      expect(store.messages).toEqual([])
      expect(store.conversationFor('SUB-A', OWNER, T0)).toBeNull()
    })
  })

  describe('持久化', () => {
    it('寫入 localStorage 的 aiConversation，只含五個欄位', async () => {
      localStorage.removeItem('aiConversation')
      const pinia = createPinia()
      pinia.use(createPersistedState())
      createApp({ render: () => null }).use(pinia)
      setActivePinia(pinia)
      const store = useAiConversationStore()

      store.save('SUB-A', OWNER, 'sess-1', [{ role: 'user', content: '你好' }], T0)
      await nextTick()

      const raw = localStorage.getItem('aiConversation')
      expect(raw).not.toBeNull()
      const saved = JSON.parse(raw!)
      expect(Object.keys(saved).sort()).toEqual([
        'messages',
        'owner',
        'savedAt',
        'sessionId',
        'subject',
      ])
      expect(saved.subject).toBe('SUB-A')
      expect(saved.owner).toBe(OWNER)
      expect(saved.savedAt).toBe(T0)
      expect(saved.sessionId).toBe('sess-1')
      expect(saved.messages).toEqual([{ role: 'user', content: '你好' }])
      localStorage.removeItem('aiConversation')
    })
  })
})
