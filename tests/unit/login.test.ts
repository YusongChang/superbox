import { describe, it, expect, vi, beforeEach } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import LoginContent from '~/components/login/LoginContent.vue'
import { createPinia, setActivePinia } from 'pinia'

// Mock crypto.randomUUID
vi.stubGlobal('crypto', {
    randomUUID: () => 'test-uuid-1234'
})

// Mock useBackendApi
const mockPost = vi.fn()
vi.mock('~/composables/useBackendApi', () => ({
    useBackendApi: () => ({
        post: mockPost
    })
}))

// Mock navigateTo
const mockNavigateTo = vi.fn()
vi.stubGlobal('navigateTo', mockNavigateTo)

// Mock axios to prevent real API calls
vi.mock('axios', () => ({
    default: {
        get: vi.fn(() => Promise.resolve({ data: { error_code: 0, assign_site_id: 1 } })),
        post: vi.fn(),
        create: vi.fn(() => ({
            get: vi.fn(),
            post: vi.fn(),
            interceptors: {
                request: { use: vi.fn(), eject: vi.fn() },
                response: { use: vi.fn(), eject: vi.fn() }
            }
        }))
    }
}))

// Mock useToast from primevue
vi.mock('primevue/usetoast', async (importOriginal) => {
    const actual = await importOriginal<any>()
    return {
        ...actual,
        useToast: () => ({
            add: vi.fn()
        })
    }
})

// Mock useRoute
vi.mock('vue-router', async (importOriginal) => {
    const actual = await importOriginal<any>()
    return {
        ...actual,
        useRoute: () => ({
            query: {}
        })
    }
})

describe('LoginContent.vue', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
        mockPost.mockReset()
        mockNavigateTo.mockReset()
    })

    it('generates a uuid and sends login request with correct parameters', async () => {
        const wrapper = shallowMount(LoginContent, {
            global: {
                stubs: {
                    Form: false,
                    InputText: true,
                    Password: true,
                    Message: true,
                    Button: true
                }
            }
        })

        // Fill in the form values
        ;(wrapper.vm as any).studentpid = 'Y237897584'
        ;(wrapper.vm as any).studentpw = '897584'

        // Mock successful response
        mockPost.mockResolvedValue({
            data: {
                error_code: 0,
                message: 'login success',
                token: 'fake-jwt-token',
                student: {
                    studentpid: 'Y237897584',
                    depcode: '4320',
                    branch: 'Test Branch',
                    name: 'Test Student'
                }
            }
        })

        // Trigger handleLogin via Form submit
        const form = wrapper.findComponent({ name: 'Form' })
        if (form.exists()) {
            await form.vm.$emit('submit', { valid: true })
        }

        // Verify API call
        expect(mockPost).toHaveBeenCalledWith('/login', {
            studentpid: 'Y237897584',
            studentpw: '897584',
            uuid: 'test-uuid-1234',
            prodkind: 'B',
            client: 'web'
        })
    })

    it('displays error message on login failure', async () => {
        const wrapper = shallowMount(LoginContent, {
            global: {
                stubs: {
                    Form: false,
                    InputText: true,
                    Password: true,
                    Message: true,
                    Button: true
                }
            }
        })

        ;(wrapper.vm as any).studentpid = 'wrong'
        ;(wrapper.vm as any).studentpw = 'wrong'

        // Mock failure response
        mockPost.mockResolvedValue({
            data: {
                error_code: 2,
                message: '帳號或密碼錯誤'
            }
        })

        const form = wrapper.findComponent({ name: 'Form' })
        if (form.exists()) {
            await form.vm.$emit('submit', { valid: true })
        }

        // Verify error message
        expect((wrapper.vm as any).error).toBe('帳號或密碼錯誤')
        expect(mockNavigateTo).not.toHaveBeenCalled()
    })
})
