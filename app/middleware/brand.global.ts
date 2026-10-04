/**
 * 全域路由 Middleware（入口站專用）
 * 處理品牌識別、ch 參數保存、入口站存取控制
 * 本分支僅部署於入口站；分站 (superbox1~10 / easylearn1~10) 由其他程式服務
 * 分站網域不會進入此 middleware：server/middleware/shard-guard.ts 會先回 503
 */
import { useAuthStore } from '~/stores/auth'

export default defineNuxtRouteMiddleware((to) => {
    if (import.meta.test) return
    const authStore = useAuthStore()

    const hostname = useRequestURL().hostname

    // 從網域名稱中提取品牌
    // superpoc → superbox, easypoc → easylearn (POC 入口站對應原品牌)
    const brandMatch = hostname.match(/^(superbox|easylearn|superpoc|easypoc)/)
    if (brandMatch && !authStore.website) {
        let matchedBrand = brandMatch[1]
        if (matchedBrand === 'superpoc') matchedBrand = 'superbox'
        if (matchedBrand === 'easypoc') matchedBrand = 'easylearn'
        authStore.setWebsite(matchedBrand as 'superbox' | 'easylearn')
    }

    // 偵測並保存 ch 參數 (僅限未登入狀態，排除不存在的第 7 站)
    const chParam = to.query.ch
    if (chParam && !authStore.isAuthenticated) {
        const chNum = Number(chParam)
        if (!isNaN(chNum) && chNum >= 1 && chNum <= 10 && chNum !== 7) {
            authStore.setForcedSiteId(chNum)
        }
    }

    // 入口站僅作為登入入口：任何非 /login 的路徑一律導回 /login
    if (to.path !== '/login') {
        return navigateTo('/login', { replace: true })
    }
})
