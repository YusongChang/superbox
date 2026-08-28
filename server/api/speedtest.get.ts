export default defineEventHandler(async (event) => {
    // 1. 頻率限制 (Rate Limiting) - 每分鐘 40 次
    // 脈衝式測速演算法在 3 秒內會發出多次小型請求（最多 ~12 次: 6 bursts × 2 streams）
    const storage = useStorage('cache');
    const clientIp = getRequestIP(event, { xForwardedFor: true }) || null;
    if (!clientIp) {
        throw createError({
            statusCode: 400,
            statusMessage: '無法取得 IP 位址，請稍後再試。',
        });
    }
    const storageKey = `rate-limit:speedtest:${clientIp}`;

    const now = Date.now();
    const windowMs = 60 * 1000; // 1 分鐘
    const maxRequests = 40; // 每分鐘最多 40 次（配合脈衝式測速的多次小請求）

    // 取得該 IP 的紀錄
    let record = await storage.getItem<{ count: number; resetAt: number }>(storageKey);

    if (!record || now > record.resetAt) {
        // 如果沒有紀錄或是已經過期，重置紀錄
        record = { count: 1, resetAt: now + windowMs };
    } else {
        // 如果還在時間窗口內，增加次數
        record.count++;
    }

    // 儲存更新後的紀錄
    await storage.setItem(storageKey, record);

    // 檢查是否超過限制
    if (record.count > maxRequests) {
        throw createError({
            statusCode: 429,
            statusMessage: '測速頻率過高，請稍後再試。',
        });
    }

    // 2. 重新導向到 Cloudflare 測速端點
    // 支援 bytes 參數精準下單，前端根據即時速率動態計算所需位元組數
    const query = getQuery(event);
    const MIN_BYTES = 100_000;   // 100 KB
    const MAX_BYTES = 25_000_000; // 25 MB
    const rawBytes = Number(query.bytes) || 400_000; // 預設 400 KB
    const bytes = Math.round(Math.min(MAX_BYTES, Math.max(MIN_BYTES, rawBytes)));
    const t = query.t || Date.now();

    return sendRedirect(event, `https://speed.cloudflare.com/__down?bytes=${bytes}&t=${t}`, 302);
});