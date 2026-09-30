import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import LoginCarousel from '~/components/login/LoginCarousel.vue'
import { useAuthStore } from '~/stores/auth'

const mockGet = vi.fn()
vi.mock('~/composables/useBackendApi', () => ({
    useBackendApi: () => ({
        get: mockGet
    })
}))

describe('LoginCarousel.vue', () => {
    function setLocation(hostname: string) {
        window.location.href = `https://${hostname}/login`
    }

    beforeEach(() => {
        mockGet.mockReset()
        vi.stubGlobal('open', vi.fn())
        setLocation('superbox.aivod.com.tw')
    })

    it('renders the carousel items without learn-more button and opens new tab on click', async () => {
        mockGet.mockResolvedValue({
            data: {
                success: true,
                message: '獲取廣告文宣列表成功',
                data: {
                    type: 'super',
                    list: [
                        {
                            id: 1,
                            type: 'super',
                            title: '測試廣告',
                            tag_text: '最新',
                            link_url: 'https://example.com/ad',
                            sort: 10,
                            pc_image_url: 'https://example.com/pc.jpg',
                            h5_image_url: 'https://example.com/h5.jpg'
                        }
                    ]
                }
            }
        })

        const wrapper = await mountSuspended(LoginCarousel)
        // Wait for async fetch
        await vi.waitFor(() => {
            expect(mockGet).toHaveBeenCalled()
        })

        // Check API call parameters
        expect(mockGet).toHaveBeenCalledWith('advertisements/list', {
            params: {
                include_base64: 0,
                type: 'super'
            }
        })

        // 驗證前往了解按鈕已被移除
        expect(wrapper.find('.carousel-learn-btn').exists()).toBe(false)

        // 驗證圖片存在並點擊測試新分頁導向
        const carouselImage = wrapper.find('.carousel-image')
        expect(carouselImage.exists()).toBe(true)

        const clickableItem = wrapper.find('.carousel-item--clickable')
        expect(clickableItem.exists()).toBe(true)

        // 點擊圖片或項目測試導向
        await clickableItem.trigger('click')
        expect(window.open).toHaveBeenCalledWith('https://example.com/ad', '_blank', 'noopener,noreferrer')
    })

    it('does not call window.open when link_url is null', async () => {
        mockGet.mockResolvedValue({
            data: {
                success: true,
                message: '獲取廣告文宣列表成功',
                data: {
                    type: 'super',
                    list: [
                        {
                            id: 2,
                            type: 'super',
                            title: '無連結廣告',
                            tag_text: null,
                            link_url: null,
                            sort: 5,
                            pc_image_url: 'https://example.com/pc2.jpg',
                            h5_image_url: 'https://example.com/h52.jpg'
                        }
                    ]
                }
            }
        })

        const wrapper = await mountSuspended(LoginCarousel)
        await vi.waitFor(() => {
            expect(mockGet).toHaveBeenCalled()
        })

        expect(wrapper.find('.carousel-learn-btn').exists()).toBe(false)

        const item = wrapper.find('.carousel-item')
        expect(item.exists()).toBe(true)
        expect(item.classes()).not.toContain('carousel-item--clickable')

        await item.trigger('click')
        expect(window.open).not.toHaveBeenCalled()
    })

    describe('API 參數 type 與網站品牌判定', () => {
        it('當網站品牌為 superbox 時，傳入 type: super', async () => {
            setLocation('superbox.aivod.com.tw')
            mockGet.mockResolvedValue({
                data: {
                    success: true,
                    data: { list: [] }
                }
            })

            await mountSuspended(LoginCarousel)
            await vi.waitFor(() => {
                expect(mockGet).toHaveBeenCalledWith('advertisements/list', {
                    params: {
                        include_base64: 0,
                        type: 'super'
                    }
                })
            })
        })

        it('當網站品牌為 superpoc 時，傳入 type: super', async () => {
            setLocation('superpoc.aivod.com.tw')
            mockGet.mockResolvedValue({
                data: {
                    success: true,
                    data: { list: [] }
                }
            })

            await mountSuspended(LoginCarousel)
            await vi.waitFor(() => {
                expect(mockGet).toHaveBeenCalledWith('advertisements/list', {
                    params: {
                        include_base64: 0,
                        type: 'super'
                    }
                })
            })
        })

        it('當網站品牌為 easylearn 時，傳入 type: gold', async () => {
            setLocation('easylearn.aivod.com.tw')
            mockGet.mockResolvedValue({
                data: {
                    success: true,
                    data: { list: [] }
                }
            })

            await mountSuspended(LoginCarousel)
            await vi.waitFor(() => {
                expect(mockGet).toHaveBeenCalledWith('advertisements/list', {
                    params: {
                        include_base64: 0,
                        type: 'gold'
                    }
                })
            })
        })

        it('當網站品牌為 easypoc 時，傳入 type: gold', async () => {
            setLocation('easypoc.aivod.com.tw')
            mockGet.mockResolvedValue({
                data: {
                    success: true,
                    data: { list: [] }
                }
            })

            await mountSuspended(LoginCarousel)
            await vi.waitFor(() => {
                expect(mockGet).toHaveBeenCalledWith('advertisements/list', {
                    params: {
                        include_base64: 0,
                        type: 'gold'
                    }
                })
            })
        })

        it('當透過 props.type 傳入時，優先使用該 type', async () => {
            setLocation('superbox.aivod.com.tw')
            mockGet.mockResolvedValue({
                data: {
                    success: true,
                    data: { list: [] }
                }
            })

            await mountSuspended(LoginCarousel, {
                props: {
                    type: 'gold'
                }
            })
            await vi.waitFor(() => {
                expect(mockGet).toHaveBeenCalledWith('advertisements/list', {
                    params: {
                        include_base64: 0,
                        type: 'gold'
                    }
                })
            })
        })
    })

    describe('回傳圖片之 type 品牌校驗', () => {
        it('在 super 品牌下，僅保留 type 為 super 的圖片，濾除 gold 圖片', async () => {
            setLocation('superbox.aivod.com.tw')
            mockGet.mockResolvedValue({
                data: {
                    success: true,
                    message: '獲取廣告文宣列表成功',
                    data: {
                        type: 'super',
                        list: [
                            {
                                id: 101,
                                type: 'super',
                                title: '超級函授專屬廣告',
                                tag_text: 'HOT',
                                link_url: 'https://example.com/super',
                                sort: 1,
                                pc_image_url: 'https://example.com/super-pc.jpg',
                                h5_image_url: 'https://example.com/super-h5.jpg'
                            },
                            {
                                id: 102,
                                type: 'gold',
                                title: '金榜函授專屬廣告（不應出現在 superbox）',
                                tag_text: null,
                                link_url: 'https://example.com/gold',
                                sort: 2,
                                pc_image_url: 'https://example.com/gold-pc.jpg',
                                h5_image_url: 'https://example.com/gold-h5.jpg'
                            }
                        ]
                    }
                }
            })

            const wrapper = await mountSuspended(LoginCarousel)
            await vi.waitFor(() => {
                expect(mockGet).toHaveBeenCalled()
            })

            const images = wrapper.findAll('.carousel-image')
            expect(images.length).toBe(1)
            expect(images[0]?.attributes('alt')).toBe('超級函授專屬廣告')
        })

        it('在 gold 品牌下，僅保留 type 為 gold 的圖片，濾除 super 圖片', async () => {
            setLocation('easylearn.aivod.com.tw')
            mockGet.mockResolvedValue({
                data: {
                    success: true,
                    message: '獲取廣告文宣列表成功',
                    data: {
                        type: 'gold',
                        list: [
                            {
                                id: 201,
                                type: 'super',
                                title: '超級函授廣告（不應出現在 easylearn）',
                                tag_text: null,
                                link_url: 'https://example.com/super',
                                sort: 1,
                                pc_image_url: 'https://example.com/super-pc.jpg',
                                h5_image_url: 'https://example.com/super-h5.jpg'
                            },
                            {
                                id: 202,
                                type: 'gold',
                                title: '金榜函授專屬廣告',
                                tag_text: '推薦',
                                link_url: 'https://example.com/gold',
                                sort: 2,
                                pc_image_url: 'https://example.com/gold-pc.jpg',
                                h5_image_url: 'https://example.com/gold-h5.jpg'
                            }
                        ]
                    }
                }
            })

            const wrapper = await mountSuspended(LoginCarousel)
            await vi.waitFor(() => {
                expect(mockGet).toHaveBeenCalled()
            })

            const images = wrapper.findAll('.carousel-image')
            expect(images.length).toBe(1)
            expect(images[0]?.attributes('alt')).toBe('金榜函授專屬廣告')
        })
    })
})
