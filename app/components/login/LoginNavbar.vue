<template>
    <nav class="login-navbar" :class="navbarClass">
        <div class="navbar-content">
            <!-- 左側 - 品牌名稱 -->
            <div class="navbar-brand">
                <span class="brand-title">{{ brandTitle }}</span>
            </div>

            <!-- 右側 - 登入按鈕 -->
            <div class="navbar-actions">
                <Button :label="'登入'" class="login-btn" @click="$emit('login-click')" />
            </div>
        </div>
    </nav>
</template>

<script setup lang="ts">
import Button from 'primevue/button'

defineEmits<{
    (e: 'login-click'): void
}>()

const authStore = useAuthStore()

const brandTitle = computed(() => {
    if (authStore.website === 'superbox') return '超級函授'
    if (authStore.website === 'easylearn') return '金榜函授'
    return ''// 未知時給空
})

const navbarClass = computed(() => {
    if (authStore.website === 'superbox') return 'navbar-superbox'
    if (authStore.website === 'easylearn') return 'navbar-easylearn'
    return '' // 未知時給空
})

</script>

<style scoped lang="scss">
.login-navbar {
    position: sticky;
    top: 0;
    z-index: 100;
    padding: 0.75rem 1.5rem;
    transition: background-color 0.3s ease;
    // 左、右、下三邊陰影（參考網頁樣式）
    box-shadow:
        -5px 0 10px rgba(0, 0, 0, 0.1), // 左側
        5px 0 10px rgba(0, 0, 0, 0.1), // 右側
        0 5px 10px rgba(0, 0, 0, 0.15); // 下方

    &.navbar-superbox {
        background-color: #ec8f26;
    }

    &.navbar-easylearn {
        background-color: #326232;
    }
}

.navbar-content {
    display: flex;
    align-items: center;
    justify-content: space-between;
    max-width: 1440px;
    margin: 0 auto;
}

.navbar-brand {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.brand-title {
    font-size: 1.125rem;
    font-weight: 600;
    color: #ffffff;
}

.navbar-actions {
    display: flex;
    align-items: center;
    gap: 1rem;
}

.login-btn {
    background-color: rgba(0, 0, 0, 0.3) !important;
    border-color: transparent !important;
    color: #ffffff !important;
    font-weight: 600;
    padding: 0.5rem 1.5rem;
    border-radius: 0.375rem;
    transition: all 0.2s ease;

    &:hover {
        background-color: rgba(0, 0, 0, 0.5) !important;
        border-color: transparent !important;
    }
}
</style>