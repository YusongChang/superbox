/**
 * 安全的 Markdown 轉換
 *
 * AI 回答等內容不可信（可能夾帶 <script>、onerror 等惡意 HTML），
 * 而且現在會從 localStorage 還原，等於可被持久化的 XSS 來源。
 * AI 回答與其他不可信的 Markdown 都應經過這裡：
 * 先用獨立的 Marked 實例轉成 HTML，再用 DOMPurify 清洗。
 *
 * 清洗時會移除：
 * - 腳本與事件屬性（script、onerror 等）
 * - 遠端資源（img、picture、source、video、audio、iframe、object、embed 等，
 *   以及 srcset、background、poster）：避免追蹤像素，
 *   也避免提示詞注入誘使模型輸出圖片網址，把對話內容夾在網址中外洩
 * - 以 class / style / id / name 做的版面覆蓋（例如 Tailwind 的 fixed inset-0 蓋住整個畫面），
 *   只保留程式碼區塊的 language-* class
 * - 不安全的協定與相對網址：href 只允許 http(s)、mailto 與 # 錨點
 * - 表單相關元素；因此 GFM 的待辦清單核取方塊（input）不會被渲染
 *
 * 沒有 DOM（SSR）時 DOMPurify 無法運作，改為輸出跳脫後的純文字，絕不回傳原始 marked 結果。
 * 該純文字與用戶端的 HTML 不同，呼叫端應只在用戶端渲染，否則 hydration 會不一致。
 */
import DOMPurify from 'dompurify'
import type { DOMPurify as DOMPurifyInstance } from 'dompurify'
import { Marked } from 'marked'

// 專用實例，不依賴也不改動全域 marked 的設定
const marked = new Marked({ breaks: true, gfm: true })

// 只允許程式碼區塊的語言 class
const CODE_LANGUAGE_CLASS = /^language-[\w-]+$/

let purifier: DOMPurifyInstance | null = null

/**
 * 取得專用的 DOMPurify 實例（第一次在瀏覽器使用時才建立）
 * hook 只掛在這個實例上，不影響全域預設實例；沒有 DOM 時回傳 null。
 */
function getPurifier(): DOMPurifyInstance | null {
  if (purifier) return purifier
  if (typeof window === 'undefined') return null
  const instance = DOMPurify(window)
  if (!instance.isSupported) return null

  // class 一律移除，唯一例外是 <code> 的 language-* class
  instance.addHook('uponSanitizeAttribute', (node, data) => {
    if (
      data.attrName === 'class' &&
      node.tagName === 'CODE' &&
      CODE_LANGUAGE_CLASS.test(data.attrValue)
    ) {
      data.forceKeepAttr = true
    }
  })

  // 連結一律在新分頁開啟並加上 noopener noreferrer
  instance.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A' && node.hasAttribute('href')) {
      node.setAttribute('target', '_blank')
      node.setAttribute('rel', 'noopener noreferrer')
    }
  })

  purifier = instance
  return purifier
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** 將 AI 回答等不可信的 Markdown 轉為可安全放進 v-html 的 HTML */
export function renderSafeMarkdown(content: string): string {
  if (typeof content !== 'string' || content === '') return ''

  // 沒有 DOM（SSR）：只輸出跳脫後的文字
  const purify = getPurifier()
  if (!purify) {
    return escapeHtml(content).replace(/\r?\n/g, '<br>')
  }

  const html = marked.parse(content, { async: false })
  return purify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      'style',
      'form',
      'input',
      'button',
      'textarea',
      'select',
      'img',
      'picture',
      'source',
      'video',
      'audio',
      'track',
      'map',
      'area',
      'dialog',
      'marquee',
      'iframe',
      'object',
      'embed',
    ],
    FORBID_ATTR: ['style', 'class', 'id', 'name', 'srcset', 'background', 'poster'],
    ALLOW_DATA_ATTR: false,
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|#)/i,
    // 這些屬性不是網址，不加入的話會被嚴格的 ALLOWED_URI_REGEXP 誤刪（如表格對齊、有序清單起始編號）
    ADD_URI_SAFE_ATTR: ['align', 'start', 'colspan', 'rowspan', 'reversed', 'dir', 'lang'],
  })
}
