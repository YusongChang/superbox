import type {
  AnswerMarkup,
  AnswerMarkupItem,
  AnswerSegment,
  EssayAnswerEdit,
  EssayAnswerEditType,
} from '~/types/essay'

export type { AnswerMarkup, AnswerMarkupItem, AnswerSegment }

const EDIT_TYPES: readonly EssayAnswerEditType[] = ['delete', 'add', 'rewrite']

/** 單一項目是否合法：欄位型別、長度、不超界、切出來等於 quote、text 與種類相符 */
function toValidEdit(raw: unknown, chars: string[]): EssayAnswerEdit | null {
  if (typeof raw !== 'object' || raw === null) return null
  const e = raw as Record<string, unknown>
  const { type, start, length, quote, text, reason } = e
  if (typeof type !== 'string' || !EDIT_TYPES.includes(type as EssayAnswerEditType)) return null
  if (typeof start !== 'number' || !Number.isInteger(start) || start < 0) return null
  if (typeof length !== 'number' || !Number.isInteger(length) || length < 1) return null
  if (typeof quote !== 'string' || typeof text !== 'string' || typeof reason !== 'string') {
    return null
  }
  if (start + length > chars.length) return null
  if (chars.slice(start, start + length).join('') !== quote) return null
  if (type === 'delete' ? text !== '' : text === '') return null
  return { type: type as EssayAnswerEditType, start, length, quote, text, reason }
}

/**
 * 依後端回傳的 answer_edits 把作答切成段落。
 * start / length 以 Unicode code point 計，所以用 Array.from 切，不用 UTF-16 索引。
 * 位移與 quote 不符、超界、重疊的項目會被丟掉；沒有任何有效項目時回傳 null。
 */
export function buildAnswerSegments(answer: string, edits: unknown): AnswerMarkup | null {
  if (typeof answer !== 'string' || !Array.isArray(edits)) return null
  const chars = Array.from(answer)

  const valid: EssayAnswerEdit[] = []
  for (const raw of edits) {
    const edit = toValidEdit(raw, chars)
    if (edit) valid.push(edit)
  }
  // Array.prototype.sort 為穩定排序，同 start 時先出現者排前面
  valid.sort((a, b) => a.start - b.start)

  const accepted: EssayAnswerEdit[] = []
  let prevEnd = 0
  for (const edit of valid) {
    if (edit.start < prevEnd) continue
    accepted.push(edit)
    prevEnd = edit.start + edit.length
  }
  if (accepted.length === 0) return null

  const segments: AnswerSegment[] = []
  const items: AnswerMarkupItem[] = []
  const pushText = (text: string) => {
    if (text === '') return
    const last = segments[segments.length - 1]
    if (last && last.kind === 'text') last.text += text
    else segments.push({ kind: 'text', text })
  }

  let cursor = 0
  accepted.forEach((edit, index) => {
    const n = index + 1
    const end = edit.start + edit.length
    pushText(chars.slice(cursor, edit.start).join(''))
    if (edit.type === 'delete') {
      segments.push({ kind: 'delete', n, quote: edit.quote })
    } else if (edit.type === 'rewrite') {
      segments.push({ kind: 'rewrite', n, quote: edit.quote, text: edit.text })
    } else {
      // add：錨點原文留在 text 段，補充文字接在後面
      pushText(edit.quote)
      segments.push({ kind: 'add', n, text: edit.text })
    }
    items.push({ n, type: edit.type, reason: edit.reason })
    cursor = end
  })
  pushText(chars.slice(cursor).join(''))

  return { segments, items }
}
