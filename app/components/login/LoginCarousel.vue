<template>
    <div class="carousel-container">
        <Carousel
:value="carouselItems" :num-visible="1" :num-scroll="1" :circular="true" :autoplay-interval="5000"
            :show-navigators="true" :show-indicators="true">
            <template #item="slotProps">
                <div class="carousel-item">
                    <img :src="slotProps.data.image" :alt="slotProps.data.alt" class="carousel-image" >
                    <!-- <div class="carousel-overlay">
                        <h2 class="carousel-title">{{ slotProps.data.title }}</h2>
                        <p class="carousel-subtitle">{{ slotProps.data.subtitle }}</p>
                    </div> -->
                </div>
            </template>
        </Carousel>
    </div>
</template>

<script setup lang="ts">
import Carousel from 'primevue/carousel'

interface CarouselItem {
    image: string
    alt: string
    title: string
    subtitle: string
}

// 開發者可在此處添加圖片
const carouselItems = ref<CarouselItem[]>([
    {
        image: '/carousel/6846598001929956191318.jpg',
        alt: '輪播圖片 1',
        title: '問題解惑方式',
        subtitle: '超級解惑王App'
    },
    {
        image: '/carousel/684658d91259c589485969.jpg',
        alt: '輪播圖片 2',
        title: '24小時隨時發問',
        subtitle: '課業解惑'
    },
    {
        image: '/carousel/68561e3525b90603383803.jpg',
        alt: '輪播圖片 3',
        title: '快速發問 疑問不留',
        subtitle: '專業師資解答'
    }
])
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
    height: 500px;
    overflow: hidden;

    @media (max-width: 768px) {
        height: 300px;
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
    color: #ffffff;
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
                background-color: #ffffff;
            }
        }
    }

    .p-carousel-prev,
    .p-carousel-next {
        color: #ffffff;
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