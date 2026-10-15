/**
 * 全域路由 Middleware
 * 處理品牌識別、URL 參數清理、子網域存取控制
 */
import { useAuthStore } from '~/stores/auth'
import { resolveLandingPath } from '~/utils/landingPath'

// Circuit Breaker 常數
const REDIRECT_COUNTER_KEY = 'auth_redirect_count'
const MAX_REDIRECTS = 3

/**
 * 取得重導計數
 */
function getRedirectCount(): number {
    if (typeof sessionStorage === 'undefined') return 0
    return parseInt(sessionStorage.getItem(REDIRECT_COUNTER_KEY) || '0', 10)
}

/**
 * 增加重導計數
 */
function incrementRedirectCount(): void {
    if (typeof sessionStorage === 'undefined') return
    const count = getRedirectCount() + 1
    sessionStorage.setItem(REDIRECT_COUNTER_KEY, count.toString())
}

/**
 * 清除重導計數
 */
function clearRedirectCount(): void {
    if (typeof sessionStorage === 'undefined') return
    sessionStorage.removeItem(REDIRECT_COUNTER_KEY)
}

/**
 * 從 hostname 取得入口站前綴
 * 若當前位於 superpoc/easypoc 網域，則返回對應前綴；否則返回品牌名或預設值
 */
function getEntryDomainPrefix(hostname: string, fallbackBrand: string | null): string {
    if (hostname.startsWith('superpoc')) return 'superpoc'
    if (hostname.startsWith('easypoc')) return 'easypoc'
    return fallbackBrand || 'superbox'
}

/**
 * 安全執行重導向主網域登入頁
 * 若短時間內重導次數過多則中斷，避免無限迴圈
 * 若當前位於 POC 網域 (superpoc/easypoc)，會導回 POC 站登入頁
 */
function safeRedirectToLogin() {
    const authStore = useAuthStore()
    const requestURL = useRequestURL()
    const isDev = import.meta.dev

    const entryPrefix = getEntryDomainPrefix(requestURL.hostname, authStore.website)
    let targetUrl = `https://${entryPrefix}.aivod.com.tw/login`

    if (isDev) {
        const portStr = requestURL.port ? `:${requestURL.port}` : ''
        const protocol = requestURL.protocol || 'http:'
        targetUrl = `${protocol}//${entryPrefix}.localhost${portStr}/login`
    }

    if (import.meta.client) {
        const count = getRedirectCount()
        if (count >= MAX_REDIRECTS) {
            console.error(`安全機制觸發強制導回`)
            clearRedirectCount()
            return navigateTo(targetUrl, { external: true, replace: true })
        }
        incrementRedirectCount()
    }

    return navigateTo(targetUrl, { external: true, replace: true })
}

export default defineNuxtRouteMiddleware(async (to) => {
    if (import.meta.test) return
    const authStore = useAuthStore()

    // 判斷當前網域類型
    const requestURL = useRequestURL()
    const hostname = requestURL.hostname
    const isDev = import.meta.dev

    const shardPattern = isDev
        ? /^(superbox|easylearn)(?:10|[1-9])\.(aivod\.com\.tw|localhost)$/
        : /^(superbox|easylearn)(?:10|[1-9])\.aivod\.com\.tw$/
    const isShardDomain = shardPattern.test(hostname)

    // 若存取不存在的第 7 分站，導回主網域登入
    if (/^(superbox|easylearn)7\./.test(hostname)) {
        return safeRedirectToLogin()
    }

    const mainDomains = isDev
        ? ['superbox.aivod.com.tw', 'easylearn.aivod.com.tw', 'superpoc.aivod.com.tw', 'easypoc.aivod.com.tw', 'superbox.localhost', 'easylearn.localhost', 'superpoc.localhost', 'easypoc.localhost']
        : ['superbox.aivod.com.tw', 'easylearn.aivod.com.tw', 'superpoc.aivod.com.tw', 'easypoc.aivod.com.tw']
    const isMainDomain = mainDomains.includes(hostname)

    const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1'

    // 從網域名稱中提取品牌
    // superpoc → superbox, easypoc → easylearn (POC 入口站對應原品牌)
    const brandMatch = hostname.match(/^(superbox|easylearn|superpoc|easypoc)/)
    if (brandMatch && !authStore.website) {
        let matchedBrand = brandMatch[1]
        if (matchedBrand === 'superpoc') matchedBrand = 'superbox'
        if (matchedBrand === 'easypoc') matchedBrand = 'easylearn'
        authStore.setWebsite(matchedBrand as 'superbox' | 'easylearn')
    }

    // 1. 首登驗證與 URL 清理
    if (import.meta.client) {
        const urlParams = new URLSearchParams(window.location.search)
        const tokenParam = urlParams.get('token')
        const userParam = urlParams.get('user')
        const returnToParam = urlParams.get('return_to')

        // 如果 URL 中有 token 和 user 參數，進行 Token 登入
        if (tokenParam && userParam) {

            const success = authStore.loginWithToken(tokenParam, userParam)

            if (success) {
                // 登入成功，清除重導計數
                clearRedirectCount()

                // 驗證 Token 有效性，若無效則中斷（verifyToken 內部會導回登入頁）
                const isValid = await authStore.verifyToken(0)
                if (!isValid) return

                // 立即使用 History API 清理 URL 參數，避免 Middleware 重複處理
                const url = new URL(window.location.href)
                url.searchParams.delete('token')
                url.searchParams.delete('user')
                url.searchParams.delete('return_to')
                window.history.replaceState({}, '', url.pathname + url.search)

                // 如果有 return_to 參數，導向至原始路徑（使用 replace 避免殘留歷史紀錄）
                if (returnToParam) {
                    return navigateTo(returnToParam, { replace: true })
                }
                // 沒有 return_to：進入觀看課程（記得的科目或第一個未過期科目，沒有則課程列表）
                return navigateTo(await resolveLandingPath(), { replace: true })
            }
        }
    }

    // 2. 子網域存取原則
    if (isShardDomain) {
        // 子網域禁止訪問 /login
        if (to.path === '/login') {
            // 若已登入，導向根路徑，由根路徑的處理決定落點
            if (authStore.isAuthenticated) {
                return navigateTo('/', { replace: true })
            }

            // 未登入，使用安全重導向主網域登入頁
            return safeRedirectToLogin()
        }

        // 子網域無有效 Token 時，使用安全重導向主網域登入
        if (!authStore.isAuthenticated && to.path !== '/') {
            // 檢查是否攜帶登入跳轉參數（從主網域登入後跳轉而來）
            const hasTokenParams = to.query.token && to.query.user
            if (!hasTokenParams) {
                return safeRedirectToLogin()
            }
        }

        // 子網域根路徑處理
        if (to.path === '/') {
            // 1. 先檢查是否有帶 Token，如果有，絕對要放行給 Client 端處理！
            const hasTokenParams = to.query.token && to.query.user
            if (hasTokenParams) {
                return // 放行，由客戶端處理 token 登入
            }

            // 2. 如果沒有帶 Token，才檢查是否已登入
            if (authStore.isAuthenticated) {
                // 已登入 → 用戶端導向觀看課程；伺服器端不請求課程清單，先渲染載入畫面，
                // Nuxt 會在用戶端初次載入時再執行一次中介層
                if (import.meta.client) {
                    return navigateTo(await resolveLandingPath(), { replace: true })
                }
                return
            }

            // 3. 什麼都沒有，就導回主站登入
            return safeRedirectToLogin()
        }
    }

    // 3. 主網域/本機環境的路由處理
    if (isMainDomain || isLocalhost) {
        // 偵測並保存 ch 參數 (僅限未登入狀態，排除不存在的第 7 站)
        const chParam = to.query.ch
        if (chParam && !authStore.isAuthenticated) {
            const chNum = Number(chParam)
            if (!isNaN(chNum) && chNum >= 1 && chNum <= 10 && chNum !== 7) {
                authStore.setForcedSiteId(chNum)
            }
        }

        // 主網域存取原則 (排除純本機 localhost/127.0.0.1)：
        // 主網域僅作為登入入口，嚴格禁止存取任何非 /login 的業務頁面（包含根路徑 /、/myCourses、/courses/* 等）
        if (isMainDomain && !isLocalhost) {
            if (to.path !== '/login') {
                return safeRedirectToLogin()
            }

            // 當使用者進入登入頁面但未選擇品牌時，如果有辦法判斷則避免錯誤重導
            if (!authStore.website) {
                if (!import.meta.dev) {
                    const loginPrefix = getEntryDomainPrefix(hostname, authStore.website)
                    return navigateTo(`https://${loginPrefix}.aivod.com.tw/login`, { external: true, replace: true })
                }
            }
        }

        // 純本機環境 (localhost / 127.0.0.1) 的根路徑重定向
        if (isLocalhost && to.path === '/') {
            if (authStore.isAuthenticated) {
                // 已登入 → 用戶端導向觀看課程；伺服器端直接放行，由用戶端再執行一次
                if (import.meta.client) {
                    return navigateTo(await resolveLandingPath(), { replace: true })
                }
                return
            }
            return navigateTo('/login', { replace: true })
        }
    }
})