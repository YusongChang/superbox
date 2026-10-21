import type { AiSource } from '~/types'

/** H:MM:SS 或 MM:SS；前後不可緊接數字 */
const TIME_PATTERN = /(?<!\d)(\d+):(\d{2})(?::(\d{2}))?(?!\d)/g

const toSeconds = (m: RegExpMatchArray): number =>
  m[3] !== undefined
    ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
    : Number(m[1]) * 60 + Number(m[2])

/** 出處的秒數：優先由 timeText 換算，無法換算時用 Math.floor(seconds) */
const sourceSeconds = (source: AiSource): number => {
  const m = typeof source.timeText === 'string' ? [...source.timeText.matchAll(TIME_PATTERN)][0] : undefined
  if (m) return toSeconds(m)
  return Math.floor(source.seconds)
}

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
  if (typeof answer !== 'string' || !Array.isArray(sources) || sources.length === 0) return []

  // 被引用的堂次（數值）與「堂次 → 秒數」；堂次的集合代表整堂都被引用
  const wholeLessons = new Set<number>()
  const timed = new Set<string>()

  const markers = [...answer.matchAll(/第\s*(\d+)\s*堂/g)]
  markers.forEach((marker, i) => {
    const lesson = Number(marker[1])
    const start = (marker.index ?? 0) + marker[0].length
    const nextMarker = markers[i + 1]?.index ?? answer.length
    const rest = answer.slice(start, nextMarker)
    const end = rest.search(/[）)\r\n]/)
    const run = end === -1 ? rest : rest.slice(0, end)
    const times = [...run.matchAll(TIME_PATTERN)].map(toSeconds)
    if (times.length === 0) wholeLessons.add(lesson)
    else times.forEach((t) => timed.add(`${lesson}:${t}`))
  })
  if (wholeLessons.size === 0 && timed.size === 0) return []

  return sources.filter((source) => {
    if (typeof source.lesson !== 'string' || !/^\d+$/.test(source.lesson)) return false
    const lesson = Number(source.lesson)
    if (wholeLessons.has(lesson)) return true
    return timed.has(`${lesson}:${sourceSeconds(source)}`)
  })
}
