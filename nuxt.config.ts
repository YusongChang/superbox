import { AppPreset } from './app/theme/preset'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2026-01-21',
  nitro: {
    externals: {
      inline: [
        'hookable',
        'unhead',
        '@unhead/vue',
        '@unhead/ssr',
        '@unhead/shared'
      ]
    }
  },
  devtools: { enabled: true },
  // 正式版不輸出 client source map，避免暴露原始碼與 API 路徑
  sourcemap: {
    client: false
  },
  // 正式版移除所有 console 與 debugger，避免在瀏覽器 console 暴露 API 網址
  $production: {
    vite: {
      esbuild: {
        drop: ['console', 'debugger']
      }
    }
  },
  app: {
    head: {
      link: [
        { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+TC:wght@400;500;600;700&display=swap' }
      ]
    }
  },
  css: [
    'primeicons/primeicons.css',
    '~/assets/styles/main.scss'
  ],
  modules: [
    '@pinia/nuxt',
    '@primevue/nuxt-module',
    '@nuxt/eslint',
    'pinia-plugin-persistedstate/nuxt',
    '@nuxtjs/tailwindcss'
  ],
  eslint: {
    config: {
      typescript: true
    }
  },
  primevue: {
    options: {
      theme: {
        preset: AppPreset,
        options: {
          // 新 UI 僅提供淺色主題，避免跟隨系統深色模式
          darkModeSelector: '.app-dark'
        }
      }
    }
  },
  vite: {
    build: {
      chunkSizeWarningLimit: 1500,
      rollupOptions: {
        onwarn(warning, warn) {
          if (
            warning.code === 'SOURCEMAP_BROKEN' &&
            warning.message.includes('nuxt:module-preload-polyfill')
          ) {
            return
          }
          warn(warning)
        }
      }
    },
    optimizeDeps: {
      include: [
        '@primevue/forms',
        'axios',
        'lz-string',
        'video.js'
      ]
    }
  }
})
