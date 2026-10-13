<template>
    <div class="carousel-container">
        <!-- Loading 狀態 -->
        <div v-if="isLoading" class="carousel-item carousel-skeleton">
            <div class="skeleton-shimmer"></div>
        </div>

        <!-- 輪播內容 -->
        <Carousel v-else-if="carouselItems.length > 0" :value="carouselItems" :num-visible="1" :num-scroll="1"
            :circular="true" :autoplay-interval="5000" :show-navigators="true" :show-indicators="true">
            <template #item="slotProps">
                <div class="carousel-item" :class="{ 'carousel-item--clickable': !!slotProps.data.link_url }"
                    @click="handleAdClick(slotProps.data.link_url)">
                    <img :src="getImageUrl(slotProps.data)" :alt="slotProps.data.title || '廣告圖片'" class="carousel-image"
                        loading="lazy" @error="(e: Event) => handleImageError(e, slotProps.data)">
                </div>
            </template>
        </Carousel>

        <!-- 無資料或錯誤時不顯示任何內容 -->
    </div>
</template>

<script setup lang="ts">
import Carousel from 'primevue/carousel'
import { useAuthStore } from '~/stores/auth'
import type { AdvertisementItem, AdvertisementResponse, AdvertisementBrandType } from '~/types'

const props = withDefaults(
    defineProps<{
        type?: AdvertisementBrandType
        website?: 'superbox' | 'easylearn'
    }>(),
    {}
)

const authStore = useAuthStore()
const requestURL = useRequestURL()
const api = useBackendApi()

const carouselItems = ref<AdvertisementItem[]>([])
const isLoading = ref(true)

/**
 * 取得當前網站品牌對應的文宣類型
 * - superbox / superpoc -> 'super'
 * - easylearn / easypoc -> 'gold'
 */
const brandType = computed<AdvertisementBrandType>(() => {
    if (props.type) {
        return props.type
    }
    if (props.website) {
        return props.website === 'easylearn' ? 'gold' : 'super'
    }

    const hostname = (requestURL?.hostname || (typeof window !== 'undefined' ? window.location.hostname : '')).toLowerCase()
    if (/^(superbox|superpoc)/.test(hostname)) {
        return 'super'
    }
    if (/^(easylearn|easypoc)/.test(hostname)) {
        return 'gold'
    }

    if (authStore.website === 'easylearn') {
        return 'gold'
    }
    if (authStore.website === 'superbox') {
        return 'super'
    }

    return 'super'
})

/** 判斷是否為手機 portrait 模式或小螢幕（寬度 <= 768px） */
const isMobileOrPortrait = ref(false)
let mediaQuery: MediaQueryList | null = null

const updateScreenMode = () => {
    if (mediaQuery) {
        isMobileOrPortrait.value = mediaQuery.matches
    }
}

/**
 * 依據螢幕模式回傳對應的圖片 URL
 * - 小螢幕 / portrait 模式：使用 h5_image_url
 * - 大螢幕 / landscape 模式：使用 pc_image_url
 * - 若其中一張為空，fallback 到另一張
 */
const getImageUrl = (item: AdvertisementItem): string => {
    if (isMobileOrPortrait.value) {
        return item.h5_image_url || item.pc_image_url || ''
    }
    return item.pc_image_url || item.h5_image_url || ''
}

/** 圖片載入失敗時，嘗試 fallback 到另一張尺寸 */
const handleImageError = (event: Event, item: AdvertisementItem) => {
    const img = event.target as HTMLImageElement
    const currentSrc = img.src

    // 判斷目前載入失敗的是哪張，嘗試切換到另一張
    const fallbackUrl = isMobileOrPortrait.value
        ? item.pc_image_url
        : item.h5_image_url

    if (fallbackUrl && currentSrc !== fallbackUrl) {
        img.src = fallbackUrl
    }
}

/** 點擊廣告導向外部連結 */
const handleAdClick = (linkUrl: string | null) => {
    if (linkUrl) {
        window.open(linkUrl, '_blank', 'noopener,noreferrer')
    }
}

/** 從 API 取得廣告文宣列表 */
const fetchAdvertisements = async () => {
    try {
        isLoading.value = true
        const currentType = brandType.value
        const response = await api.get<AdvertisementResponse>('advertisements/list', {
            params: {
                include_base64: 0, // 固定不回傳 base64 格式圖片
                type: currentType,
            },
        })

        if (response.data?.success && response.data.data?.list) {
            // 前端判斷回傳的圖片是否正確為網站品牌所屬，若符合才納入輪播
            const validItems = response.data.data.list.filter((item) => {
                return item.type?.toLowerCase() === currentType.toLowerCase()
            })
            // API 已依 sort 排序，直接使用回傳順序
            carouselItems.value = validItems
        }
    } catch (error) {
        console.error('取得廣告文宣列表失敗:', error)
    } finally {
        isLoading.value = false
    }
}

onMounted(() => {
    // 監聽螢幕尺寸變化
    mediaQuery = window.matchMedia('(max-width: 768px), (orientation: portrait) and (max-width: 1024px)')
    isMobileOrPortrait.value = mediaQuery.matches
    mediaQuery.addEventListener('change', updateScreenMode)

    // 取得廣告文宣列表
    fetchAdvertisements()
})

onBeforeUnmount(() => {
    if (mediaQuery) {
        mediaQuery.removeEventListener('change', updateScreenMode)
    }
})
</script>

<style scoped lang="scss">
.carousel-container {
    width: 100%;
    max-width: 100%;
    overflow: hidden;
}

.carousel-item {
    position: relative;
    width: 100%;
    height: auto;
    max-height: 500px;
    // 鎖定 1440x500 原圖比例，PC 與手機橫向都會完美等比例呈現
    aspect-ratio: 1440 / 500;
    overflow: hidden;

    &--clickable {
        cursor: pointer;

        .carousel-image {
            cursor: pointer;
        }
    }

    // 手機與平板直向：切換為 1:1 正方形比例（同步至 1024px）
    @media (orientation: portrait) and (max-width: 1024px) {
        aspect-ratio: 1 / 1;
        max-height: 520px;
        margin: 0 auto;
    }
}

.carousel-skeleton {
    background-color: var(--c-border);
}

.skeleton-shimmer {
    width: 100%;
    height: 100%;
    background: linear-gradient(90deg,
            rgba(255, 255, 255, 0) 0%,
            rgba(255, 255, 255, 0.4) 50%,
            rgba(255, 255, 255, 0) 100%);
    animation: shimmer 1.5s infinite;
}

@keyframes shimmer {
    0% {
        transform: translateX(-100%);
    }

    100% {
        transform: translateX(100%);
    }
}

.carousel-image {
    width: 100%;
    height: 100%;
    object-fit: cover;
}


.carousel-overlay {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    padding: 2rem;
    background: linear-gradient(transparent, rgba(0, 0, 0, 0.7));
    color: var(--c-text-inverse);
    text-align: center;
}

.carousel-title {
    font-size: 2rem;
    font-weight: 700;
    margin-bottom: 0.5rem;

    @media (max-width: 768px) {
        font-size: 1.5rem;
    }
}

.carousel-subtitle {
    font-size: 1.125rem;
    opacity: 0.9;

    @media (max-width: 768px) {
        font-size: 1rem;
    }
}

// PrimeVue Carousel 覆寫樣式
:deep(.p-carousel) {
    .p-carousel-indicators {
        padding: 1rem;

        .p-carousel-indicator {
            button {
                width: 12px;
                height: 12px;
                border-radius: 50%;
                background-color: rgba(255, 255, 255, 0.5);
                border: none;
                transition: all 0.3s ease;

                &:hover {
                    background-color: rgba(255, 255, 255, 0.8);
                }
            }

            &.p-highlight button {
                background-color: var(--c-text-inverse);
            }
        }
    }

    .p-carousel-prev,
    .p-carousel-next {
        color: var(--c-text-inverse);
        background-color: rgba(0, 0, 0, 0.3);
        border: none;
        border-radius: 50%;
        width: 3rem;
        height: 3rem;
        transition: all 0.3s ease;

        &:hover {
            background-color: rgba(0, 0, 0, 0.5);
        }
    }
}
</style>