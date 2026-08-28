<template>
  <div class="layout-wrapper">
    <!-- 導航欄元件 -->
    <SharedNavbar />

    <main class="layout-main" :class="{ 'fluid-width': isTheaterMode }">
      <slot />
    </main>

    <!-- 全域版本號與版權顯示 -->
    <footer v-if="!isTheaterMode" class="layout-footer">
      <div class="footer-content">
        <!-- 中央 - 版權聲明 -->
        <div class="footer-copyright">
          © {{ currentYear }} 智基科技開發股份有限公司 All Rights Reserved.
        </div>

        <!-- 右側 - 版本號碼 -->
        <div class="footer-version">
          ver. {{ config.version }}
        </div>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
/**
 * 劇院模式狀態（跨頁面共享）
 * 用於控制主要內容區域是否滿版顯示
 */
const config = useAppConfig()
const isTheaterMode = useState<boolean>('theater-mode', () => false)
const currentYear = new Date().getFullYear()
</script>

<style scoped lang="scss">
.layout-wrapper {
  min-height: 100vh;
  background-color: #f8f9fa;
  display: flex;
  flex-direction: column;
  position: relative;
}

.layout-footer {
  width: 100%;
  background-color: transparent;
  padding: 1rem 2rem;

  @media (max-width: 768px) {
    padding: 1rem;
  }

  .footer-content {
    max-width: 1400px;
    margin: 0 auto;
    display: flex;
    align-items: center;
    justify-content: center;
    position: relative;
    gap: 0.5rem;
  }

  .footer-copyright {
    font-size: 0.875rem;
    color: #6b7280;
    text-align: center;
  }

  .footer-version {
    font-size: 0.875rem;
    color: #9ca3af;
    position: absolute;
    right: 0;
  }

  @media (max-width: 640px) {
    .footer-content {
      flex-direction: column;
      text-align: center;
    }

    .footer-version {
      position: static;
      margin-top: 0.5rem;
    }
  }
}

.layout-main {
  flex: 1;
  padding: 2rem;
  max-width: 1400px;
  margin: 0 auto;
  width: 100%;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  align-items: stretch;

  @media (max-width: 768px) {
    padding: 1rem;
  }

  @media (max-width: 480px) {
    padding: 0.5rem;
  }

  @media (max-width: 400px) {
    padding: 0.25rem;
  }

  &.fluid-width {
    max-width: 100%;
    padding: 0;
  }
}
</style>