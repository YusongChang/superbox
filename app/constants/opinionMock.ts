import type { OpinionRecord } from '~/types'

/**
 * 意見反映展示用假資料（處理中 1 筆、已處理 1 筆），依提交時間由新到舊
 * 後端 API 就緒後，改由 API 回傳資料取代本檔。
 */
export const MOCK_OPINION_RECORDS: OpinionRecord[] = [
  {
    id: 'op-002',
    type: 'other',
    status: 'processing',
    content: '希望觀看課程頁面可以增加「記住上次播放倍速」的功能。\n目前每次進入新的影片都要重新調整播放速度，對於習慣用 1.5 倍速觀看的同學來說有些不方便。',
    reply: '已收到您的建議，目前已轉交產品與開發團隊評估將倍速偏好納入後續版本規劃中，感謝您的回饋！',
    created_at: '2026-10-20T11:05:00+08:00',
  },
  {
    id: 'op-001',
    type: 'other',
    status: 'resolved',
    content: '手機版的側邊選單在橫向使用時，最下方的項目會被瀏覽器網址列擋住，需要往上捲動才能點到，建議調整選單高度或加上底部間距。',
    reply: '感謝您的反映，此問題已於最新版本中修正，我們已針對行動裝置橫向模式的側邊選單調整高度並補上底部安全間距，避免被瀏覽器網址列遮擋。',
    created_at: '2026-10-16T15:48:00+08:00',
  },
]
