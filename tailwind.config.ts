import primeui from 'tailwindcss-primeui';

/**
 * 色彩、圓角、陰影一律對應 app/assets/styles/tokens.scss 的 CSS 變數，
 * 新增 token 時請先改 tokens.scss，再於此處補上對應。
 *
 * 使用注意：
 * - 這些色名的值是 CSS 變數，不支援透明度修飾（bg-brand/10 不會產生任何樣式）；
 *   需要透明度時在 <style> 內使用 rgba(var(--c-*-rgb), 透明度)。
 * - 深藍主色請用 brand（bg-brand、text-brand），不要用外掛提供的 primary。
 * - border-surface、bg-highlight 是 tailwindcss-primeui 的工具類，對應 PrimeVue 的變數，
 *   與這裡的 surface、hl 色名無關。
 */
/** @type {import('tailwindcss').Config} */
export default {
    darkMode: 'class',
    content: [
        "./app/**/*.{js,vue,ts,jsx,tsx}",
        "./app.vue",
        "./error.vue",
    ],
    important: true,
    theme: {
        extend: {
            colors: {
                brand: {
                    DEFAULT: 'var(--c-primary)',
                    mid: 'var(--c-primary-mid)',
                    light: 'var(--c-primary-light)',
                    xl: 'var(--c-primary-xl)',
                },
                accent: {
                    DEFAULT: 'var(--c-accent)',
                    vivid: 'var(--c-accent-vivid)',
                    dark: 'var(--c-accent-dark)',
                    light: 'var(--c-accent-light)',
                    xl: 'var(--c-accent-xl)',
                },
                // 不可命名為 highlight：tailwindcss-primeui 已有同名的 bg-highlight 工具類
                hl: {
                    DEFAULT: 'var(--c-highlight)',
                    light: 'var(--c-highlight-light)',
                },
                ai: {
                    DEFAULT: 'var(--c-ai)',
                    light: 'var(--c-ai-light)',
                },
                surface: {
                    DEFAULT: 'var(--c-surface)',
                    bg: 'var(--c-bg)',
                    deep: 'var(--c-bg-deep)',
                },
                line: {
                    DEFAULT: 'var(--c-border)',
                    light: 'var(--c-border-light)',
                },
                ink: {
                    DEFAULT: 'var(--c-text)',
                    2: 'var(--c-text-2)',
                    muted: 'var(--c-text-muted)',
                },
            },
            fontFamily: {
                sans: ['Noto Sans TC', 'Inter', 'Microsoft JhengHei', 'sans-serif'],
            },
            borderRadius: {
                xs: 'var(--r-xs)',
                sm: 'var(--r-sm)',
                md: 'var(--r-md)',
                lg: 'var(--r-lg)',
                xl: 'var(--r-xl)',
            },
            boxShadow: {
                xs: 'var(--sh-xs)',
                sm: 'var(--sh-sm)',
                md: 'var(--sh-md)',
                lg: 'var(--sh-lg)',
                card: 'var(--sh-card)',
            },
            keyframes: {
                "pulse-fade": {
                    "0%": { transform: "scale(1)", opacity: "0.75" },
                    "50%": { opacity: "0.5" },
                    "100%": { transform: "scale(2)", opacity: "0" },
                },
            },
            animation: {
                "pulse-fade": "pulse-fade 1s cubic-bezier(0, 0, 0.2, 1) infinite",
            },
        },
    },
    plugins: [primeui],
}
