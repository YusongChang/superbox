/**
 * 全站封鎖右鍵選單
 *
 * 任何頁面按右鍵都不跳出瀏覽器選單，拿不到「另存圖片」「複製影片位址」「另存連結」等選項。
 * 輸入欄位（input、textarea、select、contenteditable）照常有選單，才能貼上與使用拼字檢查。
 * 只攔預設動作、不停止冒泡，其他 contextmenu 監聽照樣收到事件。
 * Android 長按也會送出 contextmenu，一併擋下；iOS 的長按選單不經過這個事件。
 */
const EDITABLE = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

export default defineNuxtPlugin(() => {
  document.addEventListener('contextmenu', (event) => {
    const target = event.target
    if (target instanceof Element && target.closest(EDITABLE)) return
    event.preventDefault()
  })
})
