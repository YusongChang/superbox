/**
 * 播放連結的種類決定 Video.js 的來源型別。
 * mp4 是 check.php 的連結；HLS 是 index.m3u8；DASH 是 manifest.mpd，只發給 Windows 桌機，段落以 CENC 加密，
 * 要另外向 ClearKey 授權（見 utils/clearKey.ts）。
 */
export type StreamKind = 'mp4' | 'hls' | 'dash'

const SOURCE_TYPE: Record<StreamKind, string> = {
  mp4: 'video/mp4',
  hls: 'application/x-mpegURL',
  dash: 'application/dash+xml'
}

export const streamKind = (src: string): StreamKind => {
  const path = src.split(/[?#]/)[0] ?? ''
  if (path.endsWith('/manifest.mpd')) return 'dash'
  if (path.endsWith('.m3u8')) return 'hls'
  return 'mp4'
}

export const sourceFor = (src: string) => ({ src, type: SOURCE_TYPE[streamKind(src)] })
