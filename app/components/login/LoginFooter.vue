<template>
    <footer class="login-footer">
        <div class="footer-content">
            <!-- 中央 - 版權聲明 -->
            <div class="footer-copyright">
                © {{ currentYear }} 智基科技開發股份有限公司 All Rights Reserved.
            </div>

            <!-- 右側 - 版本號碼 -->
            <div class="footer-version">
                ver. {{ config.version }} Entrance {{ entranceNumber }}
            </div>
        </div>
    </footer>
</template>

<script setup lang="ts">
const config = useAppConfig();
const requestURL = useRequestURL();
const now = new Date();
const currentYear = now.getFullYear();

// 透過伺服器 API 取得主機 IP 最後一段，對應入口號
const suffixToEntrance: Record<string, number> = {
    '80': 1,
    '90': 2,
};

const { data: serverIp } = await useFetch('/api/server-ip');
const entranceNumber = computed(() => {
    const hostname = requestURL?.hostname?.toLowerCase() || '';
    const hostnamePrefix = hostname.split('.')[0];
    // 若網域為 poc，則顯示 poc
    if (hostnamePrefix === 'superpoc' || hostnamePrefix === 'easypoc') {
        return 'poc';
    }

    const suffix = serverIp.value?.ip_suffix;
    return suffix ? (suffixToEntrance[suffix] ?? '?') : '?';
});
</script>

<style scoped lang="scss">
.login-footer {
    background-color: #f5f5f5;
    padding: 1rem 1.5rem;
}

.footer-content {
    display: flex;
    align-items: center;
    justify-content: center;
    max-width: 1280px;
    margin: 0 auto;
    gap: 0.5rem;
    position: relative;
}

.footer-copyright {
    font-size: 0.875rem;
    color: #6b7280;
    text-align: center;
}

.footer-version {
    font-size: 0.875rem;
    color: #6b7280;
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
</style>