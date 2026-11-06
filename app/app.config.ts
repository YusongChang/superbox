export default defineAppConfig({
    version: '20261105001',

    /**
     * API 環境設定
     * 僅影響分站 (superbox1~10 / easylearn1~10) 的 API 路由指向
     *
     * - 'production': API 打向正式網域 (superbox1~10 / easylearn1~10)
     * - 'test':       測試用 API 打向測試網域 (superpoc / easypoc)
     *
     * 注意：
     * - POC 入口站 (superpoc/easypoc) 固定使用 superpoc/easypoc，不受此設定影響
     * - 主站入口站 (superbox/easylearn) 固定使用 superbox/easylearn，不受此設定影響
     */
    apiEnvironment: 'production',

    /**
     * 品牌 → 各環境的 API 子網域前綴對應表
     */
    apiDomains: {
        superbox: {
            production: 'superbox',
            test: 'superpoc',
        },
        easylearn: {
            production: 'easylearn',
            test: 'easypoc',
        },
    },

    brands: {
        superbox: {
            title: '超級函授',
            favicon: '/superbox-favicon.ico'
        },
        easylearn: {
            title: '金榜函授',
            favicon: '/easylearn-favicon.ico'
        },
        default: {
            title: '看課系統',
            favicon: '/superbox-favicon.ico'
        }
    }
})
