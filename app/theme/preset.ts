import { definePreset } from '@primevue/themes'
import Aura from '@primevue/themes/aura'

/**
 * PrimeVue 主題（凍結契約）
 *
 * 以 Aura 為基底，主色改為深藍色階（500 = tokens.scss 的 --c-primary-mid，
 * 900 = --c-primary）。香檳金強調色不屬於 PrimeVue 的 severity，
 * 需要金色的元件請直接使用 tokens.scss 的 --c-accent 系列變數。
 */
export const AppPreset = definePreset(Aura, {
  semantic: {
    primary: {
      50: '#f1f5f9',
      100: '#e2e8f0',
      200: '#c3cfdf',
      300: '#94a7c2',
      400: '#5f7aa3',
      500: '#1b3a6b',
      600: '#183360',
      700: '#152c54',
      800: '#13284b',
      900: '#122544',
      950: '#0b1830',
    },
    colorScheme: {
      light: {
        primary: {
          color: '{primary.900}',
          contrastColor: '#ffffff',
          hoverColor: '{primary.500}',
          activeColor: '{primary.950}',
        },
        highlight: {
          background: '{primary.50}',
          focusBackground: '{primary.100}',
          color: '{primary.900}',
          focusColor: '{primary.950}',
        },
      },
    },
  },
})
