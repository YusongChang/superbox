/**
 * 使用者稱呼：取姓名最後兩個字加「您好」，例如「王小明」→「小明 您好」。
 * 沒有姓名時回傳空字串，呼叫端自行決定替代文字。
 */
export function formatGreeting(name: string | null | undefined): string {
  const trimmed = (name ?? '').trim()
  if (!trimmed) return ''
  return `${trimmed.slice(-2)} 您好`
}
