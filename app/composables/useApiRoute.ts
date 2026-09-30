import { useAuthStore } from '~/stores/auth'
import type { ApiAppConfig } from '~/types'

/**
 * API 路由解析 Composable
 *
 * 判斷優先級：
 * 1. POC 入口站 (superpoc/easypoc) → 固定使用自身前綴
 * 2. 主站入口站 (superbox/easylearn) → 固定使用自身前綴
 * 3. 分站 (superbox1~10/easylearn1~10) → 依 apiEnvironment 設定 + 站別 1~10 決定
 */
export const useApiRoute = () => {
    const appConfig = useAppConfig() as ApiAppConfig
    const authStore = useAuthStore()
    const requestURL = useRequestURL()

    /**
     * 取得目前環境設定 ('production' | 'test')
     */
    const currentEnvironment = computed((): 'production' | 'test' => {
        return appConfig.apiEnvironment || 'production'
    })

    /**
     * 判斷是否為測試環境
     */
    const isTestEnvironment = computed(() => {
        return currentEnvironment.value === 'test'
    })

    /**
     * 取得當前品牌對應的 API 網域前綴
     *
     * 優先級：
     * 1. POC 入口站 (superpoc/easypoc) → 固定使用自身前綴，不受設定檔影響
     * 2. 主站入口站 (superbox/easylearn) → 固定使用自身前綴，不受設定檔影響
     * 3. 分站 (superbox1~10/easylearn1~10) → 依 apiEnvironment 設定 + apiDomains 對應表 + 站別 1~10 決定
     */
    const apiDomainPrefix = computed(() => {
        const hostname = requestURL.hostname
        const hostnamePrefix = hostname.split('.')[0] ?? ''

        // 1. POC 入口站：固定使用 superpoc / easypoc
        if (hostnamePrefix === 'superpoc' || hostnamePrefix === 'easypoc') {
            return hostnamePrefix
        }

        // 2. 主站入口站：固定使用 superbox / easylearn
        if (hostnamePrefix === 'superbox' || hostnamePrefix === 'easylearn') {
            return hostnamePrefix
        }

        // 3. 分站 (superbox1~10 / easylearn1~10)：依設定檔與站別決定
        const shardMatch = hostnamePrefix.match(/^(superbox|easylearn)(10|[1-9])$/)
        const siteId = shardMatch ? shardMatch[2] : (authStore.assignedSiteId ? String(authStore.assignedSiteId) : '')

        const brand = (shardMatch ? shardMatch[1] : authStore.website) || 'superbox'
        const domainConfig = appConfig.apiDomains?.[brand]

        if (domainConfig) {
            const baseDomain = domainConfig[currentEnvironment.value as keyof typeof domainConfig] || domainConfig.production
            // production 環境加上站別編號 (superbox3, easylearn5…)；test 環境維持 POC 前綴不加站別
            const shouldAppendSiteId = siteId && currentEnvironment.value === 'production'
            return shouldAppendSiteId ? `${baseDomain}${siteId}` : baseDomain
        }

        // 安全回退：優先從網域前綴解析品牌與站別，避免 authStore 未就緒時誤回主網域
        if (shardMatch) {
            return `${shardMatch[1]}${shardMatch[2]}`
        }
        return siteId ? `${brand}${siteId}` : brand
    })

    return {
        currentEnvironment,
        isTestEnvironment,
        apiDomainPrefix,
    }
}

