import { defineStore } from 'pinia'

export const useSpeedStore = defineStore('speed', () => {
    const lastSpeedMbps = ref<number | null>(null)
    const isTesting = ref(false)
    const hasAutoTested = ref(false)

    function setSpeed(speed: number) {
        lastSpeedMbps.value = speed
    }

    function $reset() {
        lastSpeedMbps.value = null
        isTesting.value = false
        hasAutoTested.value = false
    }

    return {
        lastSpeedMbps,
        isTesting,
        hasAutoTested,
        setSpeed,
        $reset
    }
}, {
    persist: {
        pick: ['lastSpeedMbps', 'hasAutoTested']
    }
})