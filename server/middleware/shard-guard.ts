/**
 * 分站網域守門 (Server Middleware)
 * 本版本僅服務入口站；分站網域 (superbox1~10 / easylearn1~10，含不存在的第 7 站)
 * 一律在進入頁面渲染與 API 之前回 503。
 * 刻意不拋錯誤：避免 Nitro 錯誤記錄把含 ?token=&user= 的完整網址寫進 log，
 * 也不讓網址進入頁面 payload。
 */
import { isShardHostname } from '../utils/hostRole'

// 固定內容，不得插入網址、路徑、查詢字串、hostname 或任何標頭
const SHARD_REFUSED_HTML =
  '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>503</title></head><body><p>此網域不由本服務提供。</p></body></html>'

export default defineEventHandler((event) => {
  let hostname: string
  try {
    // URL 解析會轉小寫並去除埠號；預設不採用 X-Forwarded-Host
    hostname = getRequestURL(event).hostname
  } catch {
    // Host 標頭格式錯誤、無法建立 URL：視為非分站，維持原有行為
    return
  }

  if (!isShardHostname(hostname)) return

  setResponseStatus(event, 503, 'Service Unavailable')
  setResponseHeaders(event, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  return SHARD_REFUSED_HTML
})
