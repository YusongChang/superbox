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

const { data: serverIp } = useFetch('/api/server-ip');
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
    background-color: var(--c-bg);
    padding: 0.75rem 1.5rem;
    flex-shrink: 0; /* 防止被 flex 父容器壓縮而消失 */
}

.footer-content {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    max-width: 1280px;
    margin: 0 auto;
    gap: 0.25rem 1.5rem;
}

.footer-copyright {
    font-size: 0.8125rem;
    color: var(--c-text-2);
    text-align: center;
    white-space: nowrap;
}

.footer-version {
    font-size: 0.8125rem;
    color: var(--c-text-2);
    white-space: nowrap;
}

/* 大螢幕：版本號靠右 */
@media (min-width: 769px) {
    .footer-content {
        justify-content: space-between;
    }
}

/* 手機直向 & 窄螢幕：垂直堆疊、置中 */
@media (max-width: 768px) {
    .login-footer {
        padding: 0.5rem 1rem calc(0.5rem + env(safe-area-inset-bottom, 0px));
    }

    .footer-content {
        flex-direction: column;
        text-align: center;
        gap: 0.25rem;
    }

    .footer-copyright,
    .footer-version {
        font-size: 0.75rem;
        white-space: normal;
        word-break: break-word;
    }
}

/* 手機橫向（窄高度 + 寬螢幕）：單行排列、不重疊 */
@media (max-height: 500px) and (orientation: landscape) {
    .login-footer {
        padding: 0.25rem 1rem;
    }

    .footer-content {
        flex-direction: row;
        justify-content: space-between;
        gap: 1rem;
    }

    .footer-copyright,
    .footer-version {
        font-size: 0.75rem;
    }
}
</style>