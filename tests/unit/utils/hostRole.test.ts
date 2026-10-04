import { describe, it, expect } from 'vitest'
import { isShardHostname } from '~~/server/utils/hostRole'

// 第 1~10 站（含不存在的第 7 站，其主機名同樣必須被拒絕服務）
const SITE_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
const BRANDS = ['superbox', 'easylearn']

describe('isShardHostname 分站網域判斷', () => {
  describe('分站網域回傳 true', () => {
    const hosts = BRANDS.flatMap(brand =>
      SITE_IDS.map(id => `${brand}${id}.aivod.com.tw`)
    )

    it.each(hosts)('%s 為分站', (host) => {
      expect(isShardHostname(host)).toBe(true)
    })

    it('第 7 站主機名雖不存在，仍須判定為分站', () => {
      expect(isShardHostname('superbox7.aivod.com.tw')).toBe(true)
      expect(isShardHostname('easylearn7.aivod.com.tw')).toBe(true)
    })

    it.each(['superbox3.example.com', 'superbox3.aivod.com.tw.'])(
      '任意網域尾綴或結尾帶點的完整網域 %s 為分站',
      (host) => {
        expect(isShardHostname(host)).toBe(true)
      }
    )

    it.each(['superbox3.localhost', 'easylearn10.localhost'])(
      '本機開發用分站網域 %s 為分站',
      (host) => {
        expect(isShardHostname(host)).toBe(true)
      }
    )
  })

  describe('非分站網域回傳 false', () => {
    const entryAndLocal = [
      'superbox.aivod.com.tw',
      'easylearn.aivod.com.tw',
      'superpoc.aivod.com.tw',
      'easypoc.aivod.com.tw',
      'superbox.localhost',
      'localhost',
      '127.0.0.1',
      '192.168.28.91'
    ]

    it.each(entryAndLocal)('入口站 / POC / 本機 / IP：%s 不是分站', (host) => {
      expect(isShardHostname(host)).toBe(false)
    })

    // 輔助函式區分大小寫；大小寫正規化是呼叫端的責任（URL.hostname 已轉為小寫）
    it.each(['SUPERBOX3.aivod.com.tw', 'Superbox3.aivod.com.tw'])(
      '含大寫的 %s 不視為分站（需由呼叫端先正規化）',
      (host) => {
        expect(isShardHostname(host)).toBe(false)
      }
    )

    it.each(['[::1]', 'superbox3:3000'])('IPv6 或帶埠號且無點的 %s 不是分站', (host) => {
      expect(isShardHostname(host)).toBe(false)
    })

    const malformed = [
      'superbox0.aivod.com.tw',
      'superbox11.aivod.com.tw',
      'superbox100.aivod.com.tw',
      'superbox3',
      'xsuperbox3.aivod.com.tw',
      ''
    ]

    it.each(malformed)('不符合分站格式：「%s」不是分站', (host) => {
      expect(isShardHostname(host)).toBe(false)
    })
  })
})
