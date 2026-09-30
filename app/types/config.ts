export interface BrandConfig {
  title: string
  favicon: string
}

/** 系統 API 路由與環境設定 */
export interface ApiAppConfig {
  apiEnvironment?: 'production' | 'test'
  apiDomains?: Record<string, { production: string; test: string }>
  brands?: Record<string, BrandConfig>
}
