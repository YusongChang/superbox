/**
 * 登入帳號工具：登入帳號可以是身分證、手機號碼或 Email。
 *
 * 類型由輸入內容自動判斷（含 @ → Email；全部數字 → 手機；其他 → 身分證），
 * 三種類型都送到 /login 的 studentpid 欄位，格式驗證只在前端做。
 */

export type LoginAccountType = 'pid' | 'phone' | 'email'

/** Email 長度上限 */
export const EMAIL_MAX_LENGTH = 254

/** 通用 Email 格式（寬鬆規則，非 RFC 5322） */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** 手機號碼：09 開頭的 10 碼純數字 */
const PHONE_PATTERN = /^09\d{8}$/

// eslint-disable-next-line no-control-regex
const NON_ASCII_PATTERN = /[^\x00-\x7F]/

/** 依輸入內容判斷帳號類型（空字串歸為身分證，由驗證回報空白） */
export const detectAccountType = (account: string): LoginAccountType => {
  if (account.includes('@')) return 'email'
  if (/^\d+$/.test(account)) return 'phone'
  return 'pid'
}

/** 去除前後空白；只有身分證轉大寫，Email 與手機保持原樣 */
export const normalizeLoginAccount = (account: string): string => {
  const trimmed = account.trim()
  return detectAccountType(trimmed) === 'pid' ? trimmed.toUpperCase() : trimmed
}

/** 驗證登入帳號，合法回傳 null，否則回傳錯誤訊息 */
export const validateLoginAccount = (account: string): string | null => {
  const value = account.trim()

  if (!value) return '請輸入帳號'
  if (NON_ASCII_PATTERN.test(value)) return '帳號禁止輸入全型字元'

  switch (detectAccountType(value)) {
    case 'email':
      return value.length <= EMAIL_MAX_LENGTH && EMAIL_PATTERN.test(value)
        ? null
        : 'Email 格式不正確'
    case 'phone':
      return PHONE_PATTERN.test(value) ? null : '手機號碼須為 09 開頭的 10 碼數字'
    default:
      // 與原規則相同的優先順序：開頭字母的錯誤優先於長度
      if (!/^[a-zA-Z]/.test(value)) return '帳號開頭必須為英文字母'
      if (value.length !== 10) return '帳號必須為 10 碼'
      return null
  }
}
