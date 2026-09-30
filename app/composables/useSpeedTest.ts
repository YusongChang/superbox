import { useSpeedStore } from '~/stores/speed'

const DOWN = '/api/speedtest';
const TOTAL_MS = 3000;    // 硬上限
const STREAMS = 2;       // 並行連線
const BURST_MS = 200;     // 每次脈衝預計收資料的時間
const REST_MULT = 2;       // 休息 = 2 × 工作 → 責任週期 1/3
const SKIP_MS = 40;      // 每條連線丟掉開頭 40ms 的爬升
const REQ_INIT = 0.4e6;   // 第一次每條連線先要 0.4MB，之後照量到的速率調整
const REQ_MIN = 0.3e6;
const REQ_MAX = 12e6;
const MAX_BURST = 6;       // 含校準用的短脈衝
const SHARE = 1 / 3;   // 整個 3 秒視窗最多用掉的頻寬比例
const MAX_BYTES = 60e6;    // 絕對保險上限

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 單一連線的收資料紀錄 */
class Rec {
    first: number | null = null;
    cum = 0;
    marks: [number, number][] = [];

    add(n: number) {
        const now = performance.now();
        if (this.first === null) this.first = now;      // TTFB 不進分母
        this.cum += n;
        this.marks.push([now, this.cum]);
    }

    activeMs(): number {
        const lastMark = this.marks[this.marks.length - 1];
        return lastMark && this.first !== null
            ? lastMark[0] - this.first
            : 0;
    }

    mbps(): number {
        if (this.marks.length < 2 || this.first === null) return NaN;
        const skip = Math.min(SKIP_MS, this.activeMs() * 0.35);   // 脈衝很短時就少丟一點
        const t0 = this.first + skip;
        const i = this.marks.findIndex(m => m[0] >= t0);
        if (i < 0 || i === this.marks.length - 1) return NaN;
        const markA = this.marks[i];
        const markB = this.marks[this.marks.length - 1];
        if (!markA || !markB) return NaN;
        const [ta, ba] = markA;
        const [tb, bb] = markB;
        const dt = (tb - ta) / 1000;
        if (dt < 0.02) return NaN;                      // 樣本太短，不採信
        return (bb - ba) * 8 / dt / 1e6;
    }
}

async function pull(rec: Rec, bytes: number, signal: AbortSignal, usedBytesRef: { value: number }) {
    let res: Response;
    try {
        res = await fetch(`${DOWN}?bytes=${Math.round(bytes)}&t=${Math.random()}`, { signal, cache: 'no-store' });
    } catch { return; }
    if (!res.body) return;
    const reader = res.body.getReader();
    try {
        for (; ;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) { rec.add(value.length); usedBytesRef.value += value.length; }
            if (signal.aborted) { reader.cancel().catch(() => { }); return; }
        }
    } catch { /* ignore */ }
}

/** 一次脈衝：每條連線精準要 reqBytes，收完就自然結束（不 abort） */
async function burst(reqBytes: number, deadline: number, usedBytesRef: { value: number }) {
    const recs = Array.from({ length: STREAMS }, () => new Rec());
    const ctrl = new AbortController();
    const guard = setTimeout(() => ctrl.abort(), Math.max(300, deadline - performance.now()));
    await Promise.allSettled(recs.map(r => pull(r, reqBytes, ctrl.signal, usedBytesRef)));
    clearTimeout(guard);

    const per = recs.map(r => r.mbps()).filter(Number.isFinite);
    const active = Math.max(0, ...recs.map(r => r.activeMs()));
    const bytes = recs.reduce((s, r) => s + r.cum, 0);
    // 粗估值：連爬升一起算，只拿來決定下一次要請求多少位元組
    const rough = active > 0 ? bytes * 8 / (active / 1000) / 1e6 : NaN;
    if (!per.length) return { rate: NaN, rough, active };
    const sum = per.reduce((s, x) => s + x, 0);
    return { rate: sum * STREAMS / per.length, rough, active };   // 有連線失效時按比例補回
}

function median(a: number[]): number {
    const v = a.filter(Number.isFinite).sort((x, y) => x - y);
    if (!v.length) return NaN;
    const m = v.length >> 1;
    if (v.length % 2 !== 0) {
        return v[m] ?? NaN;
    }
    const val1 = v[m - 1];
    const val2 = v[m];
    if (val1 === undefined || val2 === undefined) return NaN;
    return (val1 + val2) / 2;
}

async function measure(): Promise<number> {
    const deadline = performance.now() + TOTAL_MS;
    const rates: number[] = [];
    let req = REQ_INIT, n = 0, lastRate = NaN, sizer = NaN;
    const usedBytesRef = { value: 0 };

    while (performance.now() < deadline - 200 && n < MAX_BURST && usedBytesRef.value < MAX_BYTES) {
        // 位元組預算：整個 3 秒視窗最多用掉 1/3 的頻寬，超過就收手
        if (Number.isFinite(sizer)) {
            const budget = sizer * 1e6 / 8 * (TOTAL_MS / 1000) * SHARE;
            if (usedBytesRef.value + req * STREAMS > budget) break;
        }
        const { rate, rough, active } = await burst(req, deadline, usedBytesRef);
        n++;

        // 只有「跑滿夠久」的脈衝才採信為量測值；太短的當成校準，用來把請求大小調對
        const usable = Number.isFinite(rate) && active >= BURST_MS * 0.55;
        if (usable) { lastRate = rate; if (n > 1) rates.push(rate); }

        sizer = Math.max(Number.isFinite(rate) ? rate : 0, Number.isFinite(rough) ? rough : 0) || sizer;
        if (Number.isFinite(sizer))
            req = clamp(sizer * 1e6 / 8 * (BURST_MS / 1000) / STREAMS, REQ_MIN, REQ_MAX);

        if (rates.length >= 3) break;
        const rest = active * REST_MULT;                      // 強制休息 → 責任週期 1/3
        if (performance.now() + rest + active + 120 > deadline) break;
        await sleep(rest);
    }
    const m = median(rates);
    return Number.isFinite(m) ? m : lastRate;
}

export const useSpeedTest = () => {
    const errorMessage = ref<string | null>(null);
    const speedStore = useSpeedStore();

    // 映射到 store 的狀態，達成多個組件同步狀態
    const speedMbps = computed(() => speedStore.lastSpeedMbps);
    const isTesting = computed(() => speedStore.isTesting);

    const runTest = async () => {
        if (speedStore.isTesting) return;
        speedStore.isTesting = true;
        errorMessage.value = null;

        // 一旦開始測試（不論手動或自動），就標記為已測試過
        speedStore.hasAutoTested = true;

        try {
            const mbps = await measure();
            if (Number.isFinite(mbps)) {
                speedStore.setSpeed(Number(mbps.toFixed(2)));
            } else {
                speedStore.setSpeed(0);
            }
        } catch (error: unknown) {
            const err = error as Error
            console.error('測速錯誤:', err);
            errorMessage.value = err.message;
        } finally {
            speedStore.isTesting = false;
        }
    };

    /**
     * 初次登入自動觸發
     */
    const initAutoTest = () => {
        if (!speedStore.hasAutoTested && !speedStore.isTesting) {
            runTest();
        }
    }

    return { speedMbps, isTesting, runTest, initAutoTest, errorMessage };
};