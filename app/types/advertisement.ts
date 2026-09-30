/**
 * 廣告文宣品牌類型
 * - 'super': superbox / superpoc (超級函授)
 * - 'gold': easylearn / easypoc (金榜函授)
 */
export type AdvertisementBrandType = 'super' | 'gold'

/**
 * API 回傳的廣告文宣項目
 */
export interface AdvertisementItem {
    id: number
    type: AdvertisementBrandType | string | null
    title: string | null
    tag_text: string | null
    link_url: string | null
    sort: number
    pc_image_url: string | null
    h5_image_url: string | null
}

/**
 * 廣告文宣列表 API 請求參數
 */
export interface AdvertisementListParams {
    include_base64: number
    type: AdvertisementBrandType
}

/**
 * 廣告文宣列表 API 回應結構
 */
export interface AdvertisementResponse {
    success: boolean
    message: string
    data: {
        type?: AdvertisementBrandType | string | null
        list: AdvertisementItem[]
    }
}