import type { AiSource } from '~/types'

/**
 * 只留下 AI 回答內文有引用到的出處
 *
 * 回答內文以「第N堂」加時間引用片段，例如「（出處：行政法-第01堂，約 09:43 起）」。
 * - 引用：每個「第\s*N\s*堂」（N 為阿拉伯數字）開始一段，到下一個「第N堂」、全形或半形右括號、或換行為止；
 *   這一段裡的每個時間（H:MM:SS 或 MM:SS，例如 09:43、2:01:21）都是一筆引用。
 * - 堂次以數值比較（"01" 與 "1" 相同）；出處的 lesson 不是純數字者不會被引用。
 * - 時間換成秒數比較（09:43 = 583、0:00:10 = 10）；出處以 timeText 換算，無法換算時用 Math.floor(seconds)。
 * - 某段只寫了堂次、沒有時間：該堂的所有出處都算被引用。
 * - 回答沒有任何引用、或引用都對不上：回傳空陣列。
 * 回傳的出處保持原本順序，不重複。
 */
export const filterCitedSources = (answer: string, sources: AiSource[]): AiSource[] => {
  throw new Error('not implemented')
}
