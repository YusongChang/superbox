import { describe, it, expect, beforeEach } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import LoginFooter from '~/components/login/LoginFooter.vue'

describe('LoginFooter.vue', () => {
    function setLocation(hostname: string) {
        window.location.href = `https://${hostname}/login`
    }

    beforeEach(() => {
        setLocation('superbox.aivod.com.tw')
    })

    describe('POC 網域 (superpoc / easypoc)', () => {
        it('當網域為 superpoc.aivod.com.tw 時，Entrance number 顯示 poc', async () => {
            setLocation('superpoc.aivod.com.tw')
            const wrapper = await mountSuspended(LoginFooter)
            expect(wrapper.find('.footer-version').text()).toContain('Entrance poc')
        })

        it('當網域為 easypoc.aivod.com.tw 時，Entrance number 顯示 poc', async () => {
            setLocation('easypoc.aivod.com.tw')
            const wrapper = await mountSuspended(LoginFooter)
            expect(wrapper.find('.footer-version').text()).toContain('Entrance poc')
        })

        it('當網域為 superpoc.localhost 時，Entrance number 顯示 poc', async () => {
            setLocation('superpoc.localhost')
            const wrapper = await mountSuspended(LoginFooter)
            expect(wrapper.find('.footer-version').text()).toContain('Entrance poc')
        })

        it('當網域為 easypoc.localhost 時，Entrance number 顯示 poc', async () => {
            setLocation('easypoc.localhost')
            const wrapper = await mountSuspended(LoginFooter)
            expect(wrapper.find('.footer-version').text()).toContain('Entrance poc')
        })
    })

    describe('非 POC 網域 (依 IP 尾碼判斷)', () => {
        it('當網域為 superbox.aivod.com.tw 時，依 server-ip 回傳入口號', async () => {
            setLocation('superbox.aivod.com.tw')
            const wrapper = await mountSuspended(LoginFooter)
            // 預設環境或測試環境中，version 與 Entrance 都有正常輸出
            expect(wrapper.find('.footer-version').text()).toMatch(/Entrance (1|2|\?)/)
        })
    })
})
