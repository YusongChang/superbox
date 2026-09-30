/**
 * 心跳背景定時器插件
 *
 * 此插件專門處理登入後的 Token 心跳驗證定時器。
 * 使用 .client.ts 檔名確保只在瀏覽器端執行，避免 SSR 記憶體洩漏問題。
 *
 * 重要：心跳僅在分站網域 (superbox1-10 / easylearn1-10) 執行。
 * 主站 (superbox / easylearn) 上即使有 token（登入中、同意書簽署流程）也不觸發，
 * 避免在尚未取得 assignedSiteId 前送出無效心跳。
 *
 * 功能：
 * - 監測 token 變化，自動啟動或停止心跳定時器
 * - 每 5 分鐘執行一次心跳驗證
 * - 監測頁面可見度 (Visibility API)，在分頁隱藏時暫停心跳以節省資源
 */
export default defineNuxtPlugin(() => {
    // 判斷當前是否為分站網域，只有分站才需要心跳
    const hostname = window.location.hostname
    const isShardDomain = import.meta.dev
        ? /^(superbox|easylearn)(?:10|[1-9])\.(aivod\.com\.tw|localhost)$/.test(hostname)
        : /^(superbox|easylearn)(?:10|[1-9])\.aivod\.com\.tw$/.test(hostname)

    if (!isShardDomain) {
        // 非分站網域，不啟動心跳
        return
    }

    const authStore = useAuthStore()

    const HEARTBEAT_INTERVAL = 5 * 60 * 1000 // 5 分鐘
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null
    let isPageVisible = true

    /**
     * 啟動心跳定時器
     */
    function startHeartbeat(): void {
        stopHeartbeat()

        if (!authStore.token) return

        console.log('[Heartbeat] 啟動背景心跳定時器')
        heartbeatTimer = setInterval(() => {
            // 只有在頁面可見時才執行心跳
            if (isPageVisible && authStore.token) {
                authStore.verifyToken(0)
            }
        }, HEARTBEAT_INTERVAL)
    }

    /**
     * 停止心跳定時器
     */
    function stopHeartbeat(): void {
        if (heartbeatTimer) {
            console.log('[Heartbeat] 停止背景心跳定時器')
            clearInterval(heartbeatTimer)
            heartbeatTimer = null
        }
    }

    /**
     * 處理頁面可見度變化
     */
    function _handleVisibilityChange(): void {
        isPageVisible = document.visibilityState === 'visible'

        if (isPageVisible && authStore.token) {
            // 頁面重新可見時，立即執行一次心跳驗證
            console.log('[Heartbeat] 頁面重新可見，執行心跳驗證')
            authStore.verifyToken(0)
        }
    }

    // 監測 token 變化，自動啟動或停止心跳
    watch(
        () => authStore.token,
        (newToken) => {
            if (newToken) {
                startHeartbeat()
            } else {
                stopHeartbeat()
            }
        },
        { immediate: true }
    )

    // 監測頁面可見度
    // document.addEventListener('visibilitychange', handleVisibilityChange)
})