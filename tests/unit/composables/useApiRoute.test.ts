import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useAuthStore } from '~/stores/auth'
import { useApiRoute } from '~/composables/useApiRoute'

describe('useApiRoute composable', () => {
    function setLocation(hostname: string) {
        window.location.href = `https://${hostname}/`
    }

    beforeEach(() => {
        setActivePinia(createPinia())
        const appConfig = useAppConfig()
        appConfig.apiEnvironment = 'production'
        setLocation('superbox.aivod.com.tw')
    })

    describe('POC 入口站', () => {
        it('當主機為 superpoc.aivod.com.tw 時回傳 superpoc', () => {
            setLocation('superpoc.aivod.com.tw')
            const { apiDomainPrefix } = useApiRoute()
            expect(apiDomainPrefix.value).toBe('superpoc')
        })

        it('當主機為 easypoc.aivod.com.tw 時回傳 easypoc', () => {
            setLocation('easypoc.aivod.com.tw')
            const { apiDomainPrefix } = useApiRoute()
            expect(apiDomainPrefix.value).toBe('easypoc')
        })
    })

    describe('主站入口站', () => {
        it('當主機為 superbox.aivod.com.tw 時回傳 superbox', () => {
            setLocation('superbox.aivod.com.tw')
            const { apiDomainPrefix } = useApiRoute()
            expect(apiDomainPrefix.value).toBe('superbox')
        })

        it('當主機為 easylearn.aivod.com.tw 時回傳 easylearn', () => {
            setLocation('easylearn.aivod.com.tw')
            const { apiDomainPrefix } = useApiRoute()
            expect(apiDomainPrefix.value).toBe('easylearn')
        })
    })

    describe('分站子網域 (superbox 1~10)', () => {
        for (let i = 1; i <= 10; i++) {
            it(`當主機為 superbox${i}.aivod.com.tw 時回傳 superbox${i}`, () => {
                setLocation(`superbox${i}.aivod.com.tw`)
                const { apiDomainPrefix } = useApiRoute()
                expect(apiDomainPrefix.value).toBe(`superbox${i}`)
            })
        }
    })

    describe('分站子網域 (easylearn 1~10)', () => {
        for (let i = 1; i <= 10; i++) {
            it(`當主機為 easylearn${i}.aivod.com.tw 時回傳 easylearn${i}`, () => {
                setLocation(`easylearn${i}.aivod.com.tw`)
                const { apiDomainPrefix } = useApiRoute()
                expect(apiDomainPrefix.value).toBe(`easylearn${i}`)
            })
        }
    })

    describe('測試環境 (apiEnvironment: test)', () => {
        it('在 superbox7 子網域但為測試環境時回傳 superpoc', () => {
            setLocation('superbox7.aivod.com.tw')
            const appConfig = useAppConfig()
            appConfig.apiEnvironment = 'test'
            const { apiDomainPrefix, isTestEnvironment } = useApiRoute()
            expect(isTestEnvironment.value).toBe(true)
            expect(apiDomainPrefix.value).toBe('superpoc')
        })

        it('在 easylearn9 子網域但為測試環境時回傳 easypoc', () => {
            setLocation('easylearn9.aivod.com.tw')
            const appConfig = useAppConfig()
            appConfig.apiEnvironment = 'test'
            const { apiDomainPrefix, isTestEnvironment } = useApiRoute()
            expect(isTestEnvironment.value).toBe(true)
            expect(apiDomainPrefix.value).toBe('easypoc')
        })
    })

    describe('從 authStore.assignedSiteId 取得分站序號', () => {
        it('當主機名稱未含序號但 authStore 有指定 siteId 時能正確組合', () => {
            setLocation('localhost')
            const authStore = useAuthStore()
            authStore.setWebsite('superbox')
            authStore.assignedSiteId = 8

            const { apiDomainPrefix } = useApiRoute()
            expect(apiDomainPrefix.value).toBe('superbox8')
        })
    })
})

