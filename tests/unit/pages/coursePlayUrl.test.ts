import { describe, it, expect } from 'vitest'

/**
 * 模擬 pages/courses/[classId]/[id].vue 中的站別與網域解析邏輯
 */
function resolveCurrentSite(
  hostname: string,
  assignedSiteId: number | null,
  website: 'superbox' | 'easylearn' | null,
  isDev = false
) {
  const hostnamePrefix = hostname.split('.')[0] ?? ''
  const shardMatch = hostnamePrefix.match(/^(superbox|easylearn)(10|[1-9])$/)
  const siteId = shardMatch ? shardMatch[2] : String(assignedSiteId || 1)
  const brand = (shardMatch ? shardMatch[1] : website) || 'superbox'

  if (isDev) {
    return {
      siteId,
      brand,
      domain: `http://${brand}${siteId}.localhost:3000`
    }
  }

  return {
    siteId,
    brand,
    domain: `https://${brand}${siteId}.aivod.com.tw`
  }
}

describe('Course Page [id].vue - 站點與播放網域解析', () => {
  describe('分站子網域環境 (superbox 1~10 / easylearn 1~10)', () => {
    it('在 superbox3 網域且 assignedSiteId 為 null 時，站號應解析為 3，絕不 fallback 到 1', () => {
      const result = resolveCurrentSite('superbox3.aivod.com.tw', null, null)
      expect(result.siteId).toBe('3')
      expect(result.brand).toBe('superbox')
      expect(result.domain).toBe('https://superbox3.aivod.com.tw')
    })

    it('在 superbox5 網域但 assignedSiteId 殘留 1 時，站號應優先採用網址的 5，非 store 的 1', () => {
      const result = resolveCurrentSite('superbox5.aivod.com.tw', 1, 'superbox')
      expect(result.siteId).toBe('5')
      expect(result.domain).toBe('https://superbox5.aivod.com.tw')
    })

    it('在 easylearn8 網域時，正確解析品牌 easylearn 與站號 8', () => {
      const result = resolveCurrentSite('easylearn8.aivod.com.tw', null, null)
      expect(result.siteId).toBe('8')
      expect(result.brand).toBe('easylearn')
      expect(result.domain).toBe('https://easylearn8.aivod.com.tw')
    })

    it('在 superbox10 網域時，正確解析品牌 superbox 與站號 10', () => {
      const result = resolveCurrentSite('superbox10.aivod.com.tw', null, null)
      expect(result.siteId).toBe('10')
      expect(result.brand).toBe('superbox')
      expect(result.domain).toBe('https://superbox10.aivod.com.tw')
    })

    it('在 easylearn10 網域時，正確解析品牌 easylearn 與站號 10', () => {
      const result = resolveCurrentSite('easylearn10.aivod.com.tw', null, null)
      expect(result.siteId).toBe('10')
      expect(result.brand).toBe('easylearn')
      expect(result.domain).toBe('https://easylearn10.aivod.com.tw')
    })
  })

  describe('非分站子網域 / 本機環境', () => {
    it('在 localhost 且 assignedSiteId 為 4 時，正確採用 assignedSiteId', () => {
      const result = resolveCurrentSite('localhost', 4, 'superbox', true)
      expect(result.siteId).toBe('4')
      expect(result.brand).toBe('superbox')
      expect(result.domain).toBe('http://superbox4.localhost:3000')
    })

    it('在 localhost 且 assignedSiteId 為 null 時，安全性 fallback 到 1', () => {
      const result = resolveCurrentSite('localhost', null, 'superbox', true)
      expect(result.siteId).toBe('1')
      expect(result.domain).toBe('http://superbox1.localhost:3000')
    })
  })
})