import { defineVitestConfig } from '@nuxt/test-utils/config'
import { fileURLToPath } from 'node:url'

export default defineVitestConfig({
  test: {
    environment: 'nuxt',
    environmentOptions: {
      nuxt: {
        domEnvironment: 'happy-dom',
        rootDir: fileURLToPath(new URL('./', import.meta.url)),
        overrides: {
          devtools: { enabled: false }
        }
      }
    },
    hookTimeout: 30000,
    exclude: ['**/node_modules/**', '**/.nuxt/**', 'tests/e2e/**']
  },
})

