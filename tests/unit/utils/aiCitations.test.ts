import { describe, it, expect } from 'vitest'
import { filterCitedSources } from '~/utils/aiCitations'
import type { AiSource } from '~/types'

const src = (
  lesson: string,
  timeText: string,
  seconds: number,
  extra: Partial<AiSource> = {},
): AiSource => ({
  videoFile: `V-${lesson}-${timeText}`,
  lesson,
  title: `標題 ${lesson} ${timeText}`,
  seconds,
  timeText,
  ...extra,
})

describe('filterCitedSources', () => {
  describe('基本情境', () => {
    it('截圖情境：只回傳回答引用的那一筆（第01堂 09:43）', () => {
      const answer = '行政法是討論人民與國家之間所產生的法律關係。\n\n（出處：行政法-第01堂，約 09:43 起）'
      const a = src('01', '09:43', 583.2)
      const b = src('01', '26:53', 1613)
      const c = src('21', '2:01:21', 7281)

      expect(filterCitedSources(answer, [a, b, c])).toEqual([a])
    })

    it('回答沒有任何引用：回傳空陣列', () => {
      const sources = [src('01', '09:43', 583)]
      expect(filterCitedSources('只是一般的說明，沒有引用。', sources)).toEqual([])
    })

    it('空回答、空出處：回傳空陣列', () => {
      expect(filterCitedSources('', [src('01', '09:43', 583)])).toEqual([])
      expect(filterCitedSources('（出處：第01堂 09:43）', [])).toEqual([])
    })

    it('有引用但都對不上任何出處：回傳空陣列', () => {
      const sources = [src('01', '09:43', 583), src('02', '10:00', 600)]
      expect(filterCitedSources('（出處：第05堂，約 09:43 起）', sources)).toEqual([])
      expect(filterCitedSources('（出處：第01堂，約 09:44 起）', sources)).toEqual([])
    })

    it('回傳的是原本的出處物件（不改寫內容）', () => {
      const a = src('01', '09:43', 583.2)
      const result = filterCitedSources('（出處：第01堂 09:43）', [a])
      expect(result).toHaveLength(1)
      expect(result[0]).toBe(a)
    })
  })

  describe('堂次比較', () => {
    it("堂次以數值比較：回答的 '1' 與出處的 '01' 相同", () => {
      const a = src('01', '09:43', 583)
      expect(filterCitedSources('（出處：第1堂 09:43）', [a])).toEqual([a])
    })

    it("堂次以數值比較：回答的 '01' 與出處的 '1' 相同", () => {
      const a = src('1', '09:43', 583)
      expect(filterCitedSources('（出處：第01堂 09:43）', [a])).toEqual([a])
    })

    it('不同堂次不會互相命中（1 不等於 11）', () => {
      const a = src('11', '09:43', 583)
      expect(filterCitedSources('（出處：第1堂 09:43）', [a])).toEqual([])
    })

    it('「第」與「堂」之間允許空白', () => {
      const a = src('12', '09:43', 583)
      expect(filterCitedSources('（出處：第 12 堂，09:43）', [a])).toEqual([a])
      expect(filterCitedSources('（出處：第12 堂 09:43）', [a])).toEqual([a])
    })

    it('出處的 lesson 不是純數字：永遠不算被引用', () => {
      const a = src('補充', '09:43', 583)
      const b = src('12a', '09:43', 583)
      const c = src('', '09:43', 583)
      expect(filterCitedSources('（出處：第12堂 09:43）', [a, b, c])).toEqual([])
      expect(filterCitedSources('（出處：補充 09:43）', [a])).toEqual([])
      expect(filterCitedSources('（出處：第12堂）', [a, b, c])).toEqual([])
    })

    it('回答的堂次不是阿拉伯數字（如「第一堂」）：不構成引用', () => {
      const a = src('1', '09:43', 583)
      expect(filterCitedSources('（出處：第一堂 09:43）', [a])).toEqual([])
    })
  })

  describe('時間比較', () => {
    it('MM:SS 與 H:MM:SS 換成秒數後相等：回答 09:43 命中出處 0:09:43', () => {
      const a = src('01', '0:09:43', 583)
      expect(filterCitedSources('（出處：第01堂，約 09:43 起）', [a])).toEqual([a])
    })

    it('回答 0:09:43 命中出處 09:43', () => {
      const a = src('01', '09:43', 583)
      expect(filterCitedSources('（出處：第01堂，0:09:43）', [a])).toEqual([a])
    })

    it('H:MM:SS 的大時間：2:01:21 = 7281 秒', () => {
      const a = src('21', '2:01:21', 7281)
      const b = src('21', '2:01:22', 7282)
      expect(filterCitedSources('（出處：第21堂 2:01:21）', [a, b])).toEqual([a])
    })

    it('0:00:10 與 00:10 相同（秒數邊界）', () => {
      const a = src('03', '0:00:10', 10)
      expect(filterCitedSources('（出處：第3堂 00:10）', [a])).toEqual([a])
    })

    it('時間差一秒不算命中', () => {
      const a = src('01', '09:43', 583)
      expect(filterCitedSources('（出處：第01堂 09:42）', [a])).toEqual([])
      expect(filterCitedSources('（出處：第01堂 09:44）', [a])).toEqual([])
    })

    it('出處的 timeText 優先於 seconds：timeText 可解析時不看 seconds', () => {
      // seconds 與 timeText 不一致時，以 timeText 為準
      const a = src('01', '09:43', 9999)
      expect(filterCitedSources('（出處：第01堂 09:43）', [a])).toEqual([a])
      expect(filterCitedSources('（出處：第01堂 02:46:39）', [a])).toEqual([])
    })

    it('timeText 無法解析：改用 Math.floor(seconds) 比較', () => {
      const a = src('01', '', 583.9)
      const b = src('01', '不明', 600.2)
      expect(filterCitedSources('（出處：第01堂 09:43）', [a, b])).toEqual([a])
      expect(filterCitedSources('（出處：第01堂 10:00）', [a, b])).toEqual([b])
      // 583.9 的下取整是 583，不是四捨五入的 584
      expect(filterCitedSources('（出處：第01堂 09:44）', [a, b])).toEqual([])
    })
  })

  describe('引用段落的範圍', () => {
    it('同一段有多個時間：每個時間都是一筆引用', () => {
      const a = src('01', '09:43', 583)
      const b = src('01', '26:53', 1613)
      const c = src('01', '30:00', 1800)
      expect(filterCitedSources('（出處：第01堂，09:43、26:53）', [a, b, c])).toEqual([a, b])
    })

    it('多段引用：各自的堂次配各自的時間', () => {
      const a = src('01', '09:43', 583)
      const b = src('02', '05:00', 300)
      const c = src('01', '05:00', 300)
      const d = src('02', '09:43', 583)
      const answer = '（出處：第01堂 09:43；第02堂 05:00）'
      expect(filterCitedSources(answer, [a, b, c, d])).toEqual([a, b])
    })

    it('下一個「第N堂」標記結束上一段：時間只屬於最近的堂次', () => {
      const a = src('01', '09:43', 583)
      const b = src('02', '09:43', 583)
      const result = filterCitedSources('參考第01堂與第02堂 09:43', [a, b])
      // 第01堂 這段沒有時間（被第02堂截斷）→ 整堂；第02堂 09:43 → 命中 b
      expect(result).toEqual([a, b])
    })

    it('段落在全形「）」結束：括號後的時間不歸屬於該堂', () => {
      const a = src('01', '09:43', 583)
      const b = src('01', '20:00', 1200)
      // 括號內只有第01堂 09:43；括號外的 20:00 沒有堂次，不算引用
      expect(filterCitedSources('（出處：第01堂 09:43）另外在 20:00 有提到', [a, b])).toEqual([a])
    })

    it('段落在半形「)」結束：括號後的時間不歸屬於該堂', () => {
      const a = src('01', '09:43', 583)
      const b = src('01', '20:00', 1200)
      expect(filterCitedSources('(出處：第01堂 09:43) 另外在 20:00 有提到', [a, b])).toEqual([a])
    })

    it('段落在換行結束：下一行的時間不歸屬於該堂', () => {
      const a = src('01', '09:43', 583)
      const b = src('01', '20:00', 1200)
      expect(filterCitedSources('出處：第01堂 09:43\n接著 20:00 說明', [a, b])).toEqual([a])
    })

    it('括號結束後的時間不會讓只有堂次的引用變成「有時間」', () => {
      const a = src('01', '09:43', 583)
      const b = src('01', '20:00', 1200)
      // 段落「第01堂」沒有時間 → 該堂全部出處；括號後的 20:00 不影響
      expect(filterCitedSources('（出處：第01堂）20:00', [a, b])).toEqual([a, b])
    })

    it('沒有堂次的時間不構成引用', () => {
      const a = src('01', '09:43', 583)
      expect(filterCitedSources('影片約 09:43 處有說明', [a])).toEqual([])
    })
  })

  describe('只有堂次、沒有時間', () => {
    it('引用整堂：該堂的所有出處都算被引用，其他堂不算', () => {
      const a = src('12', '0:00:10', 10)
      const b = src('12', '1:13:22', 4402)
      const c = src('13', '0:00:10', 10)
      expect(filterCitedSources('（出處：第12堂）', [a, b, c])).toEqual([a, b])
    })

    it('同時有帶時間與只有堂次的段落：兩者的聯集', () => {
      const a = src('01', '09:43', 583)
      const b = src('01', '26:53', 1613)
      const c = src('02', '01:00', 60)
      const d = src('02', '02:00', 120)
      expect(filterCitedSources('（出處：第01堂 09:43；第02堂）', [a, b, c, d])).toEqual([a, c, d])
    })
  })

  describe('順序與不重複', () => {
    it('保持出處原本的順序，與回答中引用的順序無關', () => {
      const a = src('01', '09:43', 583)
      const b = src('02', '05:00', 300)
      const c = src('03', '01:00', 60)
      const answer = '（出處：第03堂 01:00；第01堂 09:43；第02堂 05:00）'
      expect(filterCitedSources(answer, [a, b, c])).toEqual([a, b, c])
    })

    it('同一個出處被引用多次：只回傳一次', () => {
      const a = src('01', '09:43', 583)
      const answer = '（出處：第01堂 09:43）…再說一次（出處：第01堂，約 09:43 起；第1堂 9:43）'
      expect(filterCitedSources(answer, [a])).toEqual([a])
    })

    it('整堂引用與精確時間同時命中同一個出處：只回傳一次', () => {
      const a = src('01', '09:43', 583)
      const b = src('01', '10:00', 600)
      expect(filterCitedSources('（出處：第01堂 09:43；第01堂）', [a, b])).toEqual([a, b])
    })

    it('輸入的出處陣列不被修改', () => {
      const a = src('01', '09:43', 583)
      const b = src('02', '05:00', 300)
      const input = [a, b]
      filterCitedSources('（出處：第02堂 05:00）', input)
      expect(input).toEqual([a, b])
      expect(input).toHaveLength(2)
    })
  })
})
