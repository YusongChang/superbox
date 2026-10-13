<template>
    <div class="relative overflow-hidden rounded-2xl shadow-2xl">
        <div class="relative h-48">
            <div
v-for="(ad, index) in adImages" :key="ad.id" :class="[
                'absolute inset-0 transition-opacity duration-700',
                index === currentAdIndex ? 'opacity-100' : 'opacity-0'
            ]">
                <!-- Background Image with Gradient Overlay -->
                <div class="absolute inset-0">
                    <div class="h-full w-full" :style="{ backgroundColor: ad.bgColor }"/>
                    <div class="absolute inset-0 bg-[linear-gradient(to_right,rgba(var(--c-primary-rgb),0.9),rgba(var(--c-primary-rgb),0.8),transparent)]"/>
                </div>

                <!-- Content -->
                <div class="relative flex h-full items-center px-8">
                    <div class="max-w-xl text-white">
                        <h3 class="mb-2 text-3xl font-bold">{{ ad.title }}</h3>
                        <p class="mb-4 text-sm text-white/80">{{ ad.subtitle }}</p>
                        <Button class="gap-2 bg-surface text-brand shadow-lg hover:bg-surface-deep border-0">
                            立即了解
                            <i class="pi pi-arrow-right"/>
                        </Button>
                    </div>
                </div>
            </div>
        </div>

        <!-- Navigation Arrows -->
        <button
class="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/80 p-2 shadow-md transition-all hover:bg-white"
            aria-label="Previous slide"
            @click="handlePrevAd">
            <i class="pi pi-chevron-left text-gray-700"/>
        </button>
        <button
class="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/80 p-2 shadow-md transition-all hover:bg-white"
            aria-label="Next slide"
            @click="handleNextAd">
            <i class="pi pi-chevron-right text-gray-700"/>
        </button>

        <!-- Dots Indicator -->
        <div class="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-2">
            <button
v-for="(_, index) in adImages" :key="index" :class="[
                'h-1.5 rounded-full transition-all',
                index === currentAdIndex ? 'w-6 bg-white' : 'w-1.5 bg-white/50'
            ]" :aria-label="`Go to slide ${Number(index) + 1}`" @click="currentAdIndex = index"/>
        </div>
    </div>
</template>

<script setup lang="ts">
const adImages = [
    {
        id: 1,
        title: '升學輔導課程',
        subtitle: '專業師資團隊，助您一臂之力',
        bgColor: 'var(--c-primary)',
    },
    {
        id: 2,
        title: '考試準備技巧',
        subtitle: '掌握關鍵，輕鬆過關',
        bgColor: 'var(--c-primary-mid)',
    },
    {
        id: 3,
        title: '線上學習優惠',
        subtitle: '限時優惠，立即加入',
        bgColor: 'var(--c-accent-dark)',
    },
]

const currentAdIndex = ref(0)
let intervalId: NodeJS.Timeout | null = null

const handlePrevAd = () => {
    currentAdIndex.value = (currentAdIndex.value - 1 + adImages.length) % adImages.length
}

const handleNextAd = () => {
    currentAdIndex.value = (currentAdIndex.value + 1) % adImages.length
}

onMounted(() => {
    intervalId = setInterval(() => {
        currentAdIndex.value = (currentAdIndex.value + 1) % adImages.length
    }, 4000)
})

onBeforeUnmount(() => {
    if (intervalId) {
        clearInterval(intervalId)
    }
})
</script>

<style scoped lang="scss">
/* 保留作為 fallback 若 Tailwind classes 失效 */
</style>