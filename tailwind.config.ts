import primeui from 'tailwindcss-primeui';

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
                "primary": "#ff8000",
                "background-light": "#f8f7f5",
                "background-dark": "#23190f",
            },
            fontFamily: {
                "display": ["Lexend", "Noto Sans", "sans-serif"],
                "jhenghei": ["Microsoft JhengHei", "sans-serif"],
            },
            borderRadius: { "DEFAULT": "1rem", "lg": "2rem", "xl": "3rem", "full": "9999px" },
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
