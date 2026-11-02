import { describe, it, expect } from 'vitest'
import { sourceFor, streamKind } from '~/utils/streamSource'

/*
 * 播放連結的種類決定 Video.js 的來源型別：
 * mp4 是 check.php 的連結，HLS 是 index.m3u8，DASH 是 manifest.mpd（Windows 桌機，CENC 加密）。
 */
const SITE = 'https://superbox6.aivod.com.tw'
const MP4 = `${SITE}/backend/check.php?unique_id=a1&resource_no=1&exp=1800000000&sig=x`
const HLS = `${SITE}/backend/_hls/1800000000/sh/uid/sig/hd/a.mp4/index.m3u8`
const DASH = `${SITE}/backend/_hls/1800000000/sh/uid/sig/dash-hd/a.mp4/manifest.mpd`

describe('streamSource', () => {
  it('check.php 連結是 mp4', () => {
    expect(streamKind(MP4)).toBe('mp4')
    expect(sourceFor(MP4)).toEqual({ src: MP4, type: 'video/mp4' })
  })

  it('index.m3u8 是 HLS', () => {
    expect(streamKind(HLS)).toBe('hls')
    expect(sourceFor(HLS)).toEqual({ src: HLS, type: 'application/x-mpegURL' })
  })

  it('manifest.mpd 是 DASH', () => {
    expect(streamKind(DASH)).toBe('dash')
    expect(sourceFor(DASH)).toEqual({ src: DASH, type: 'application/dash+xml' })
  })

  it('查詢字串不影響判斷', () => {
    expect(streamKind(`${DASH}?t=1`)).toBe('dash')
    expect(streamKind(`${HLS}?t=1`)).toBe('hls')
  })

  it('查詢字串裡出現清單檔名不算', () => {
    expect(streamKind(`${MP4}&next=/manifest.mpd`)).toBe('mp4')
    expect(streamKind(`${MP4}&next=/index.m3u8`)).toBe('mp4')
  })
})
