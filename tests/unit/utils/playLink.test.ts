import { describe, it, expect } from 'vitest'
import {
  LINK_CHECK_INTERVAL_MS,
  MAX_IDLE_MS,
  REFRESH_BEFORE_EXPIRY_MS,
  isPlayLinkStale,
  playLinkExpiresAt,
} from '~/utils/playLink'

const NOW = Date.UTC(2026, 10, 1, 12, 0, 0)
const SIX_HOURS = 6 * 60 * 60 * 1000
const httpDate = (ms: number) => new Date(ms).toUTCString()

const mp4Url = (expMs: number, extra = '') =>
  `https://superbox9.aivod.com.tw/backend/check.php?unique_id=a1&resource_no=1&exp=${expMs / 1000}&sig=x${extra}`
const hlsUrl = (expMs: number) =>
  `https://superbox9.aivod.com.tw/backend/_hls/${expMs / 1000}/sh/a1/sig/hd/V1.mp4/index.m3u8`

describe('playLinkExpiresAt', () => {
  it('讀出 mp4 連結 query 的 exp', () => {
    expect(playLinkExpiresAt(mp4Url(NOW + SIX_HOURS), httpDate(NOW), NOW)).toBe(NOW + SIX_HOURS)
  })

  it('SD 連結多帶 sd=1 也讀得到', () => {
    expect(playLinkExpiresAt(mp4Url(NOW + SIX_HOURS, '&sd=1'), httpDate(NOW), NOW)).toBe(
      NOW + SIX_HOURS,
    )
  })

  it('讀出 HLS 連結路徑上的 exp', () => {
    expect(playLinkExpiresAt(hlsUrl(NOW + SIX_HOURS), httpDate(NOW), NOW)).toBe(NOW + SIX_HOURS)
  })

  it('沒有 exp 的網址回傳 null', () => {
    expect(playLinkExpiresAt('https://example.com/video.mp4', httpDate(NOW), NOW)).toBeNull()
  })

  it('名稱只是結尾相同的參數不算 exp', () => {
    expect(
      playLinkExpiresAt('https://example.com/a.mp4?sexp=1800000000', httpDate(NOW), NOW),
    ).toBeNull()
  })

  it('裝置時鐘快 7 小時：仍以連結的剩餘效期換算成裝置時間', () => {
    const deviceNow = NOW + 7 * 60 * 60 * 1000
    expect(playLinkExpiresAt(mp4Url(NOW + SIX_HOURS), httpDate(NOW), deviceNow)).toBe(
      deviceNow + SIX_HOURS,
    )
  })

  it('裝置時鐘慢 7 小時：仍以連結的剩餘效期換算成裝置時間', () => {
    const deviceNow = NOW - 7 * 60 * 60 * 1000
    expect(playLinkExpiresAt(mp4Url(NOW + SIX_HOURS), httpDate(NOW), deviceNow)).toBe(
      deviceNow + SIX_HOURS,
    )
  })

  it('沒有或看不懂 Date 標頭：當作裝置時鐘正確', () => {
    expect(playLinkExpiresAt(mp4Url(NOW + SIX_HOURS), undefined, NOW)).toBe(NOW + SIX_HOURS)
    expect(playLinkExpiresAt(mp4Url(NOW + SIX_HOURS), 'not a date', NOW)).toBe(NOW + SIX_HOURS)
  })

  it('剛取得就已進入換新期的連結回傳 null，避免不斷重取', () => {
    const justInside = NOW + REFRESH_BEFORE_EXPIRY_MS
    expect(playLinkExpiresAt(mp4Url(justInside), httpDate(NOW), NOW)).toBeNull()
  })
})

it('定時檢查夠密：連結到期前的換新期內至少能重試數次', () => {
  expect(REFRESH_BEFORE_EXPIRY_MS / LINK_CHECK_INTERVAL_MS).toBeGreaterThanOrEqual(5)
})

describe('isPlayLinkStale', () => {
  const expiresAt = NOW + SIX_HOURS

  it('效期還長且正在播放：不用換', () => {
    expect(isPlayLinkStale({ expiresAt, idleSince: null, now: NOW })).toBe(false)
  })

  it('到期前換新期的前一刻不用換，進入換新期就要換', () => {
    const boundary = expiresAt - REFRESH_BEFORE_EXPIRY_MS
    expect(isPlayLinkStale({ expiresAt, idleSince: null, now: boundary - 1 })).toBe(false)
    expect(isPlayLinkStale({ expiresAt, idleSince: null, now: boundary })).toBe(true)
  })

  it('已過期要換', () => {
    expect(isPlayLinkStale({ expiresAt, idleSince: null, now: expiresAt + 1 })).toBe(true)
  })

  it('閒置未滿上限不用換，滿了就要換', () => {
    expect(isPlayLinkStale({ expiresAt, idleSince: NOW, now: NOW + MAX_IDLE_MS - 1 })).toBe(false)
    expect(isPlayLinkStale({ expiresAt, idleSince: NOW, now: NOW + MAX_IDLE_MS })).toBe(true)
  })

  it('不知道到期時間：播放中不換，閒置太久仍要換', () => {
    expect(isPlayLinkStale({ expiresAt: null, idleSince: null, now: NOW + SIX_HOURS })).toBe(false)
    expect(isPlayLinkStale({ expiresAt: null, idleSince: NOW, now: NOW + MAX_IDLE_MS })).toBe(true)
  })
})
