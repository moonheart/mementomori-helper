/**
 * 时间管理器 - 处理服务器时间与本地时间的差异
 * 每个账户（userId）持有独立的实例
 */
export class TimeManager {
    private diffFromUtcMs: number = 0;

    constructor() { }

    /**
     * 设置时间偏移量
     * @param diffFromUtc 格式如 "+09:00:00" 或 "-05:00:00"
     */
    public setDiffFromUtc(diffFromUtc: string) {
        if (!diffFromUtc) {
            this.diffFromUtcMs = 0;
            return;
        }

        const parts = diffFromUtc.split(':');
        const hours = parseInt(parts[0], 10);
        const minutes = parseInt(parts[1] ?? '0', 10);
        const seconds = parseInt(parts[2] ?? '0', 10);

        if (parts.length > 3 || [hours, minutes, seconds].some(Number.isNaN)) {
            console.error('Failed to parse diffFromUtc:', diffFromUtc);
            this.diffFromUtcMs = 0;
            return;
        }

        const sign = parts[0].trim().startsWith('-') ? -1 : 1;
        this.diffFromUtcMs = sign * (Math.abs(hours) * 3600 + Math.abs(minutes) * 60 + Math.abs(seconds)) * 1000;
    }

    /**
     * 获取当前服务器毫秒时间戳。
     * 口径: UTC epoch + 时区偏移 (与后端 ServerNow 及游戏下发的时间戳一致),
     * 可直接与服务器时间戳做差值/比较。不要用本地 getter 取墙上时间 —— 那样会再叠加浏览器时区。
     */
    public getServerNowMs(): number {
        return Date.now() + this.diffFromUtcMs;
    }

    /**
     * 获取当前服务器时间的 Date 对象。取年月日/时分秒时请用 UTC getter (getUTCHours 等),
     * 返回值即服务器墙上时间。
     */
    public getServerDate(): Date {
        return new Date(this.getServerNowMs());
    }

    /**
     * 获取当前服务器秒时间戳
     */
    public getServerNowSeconds(): number {
        return Math.floor(this.getServerNowMs() / 1000);
    }

    /**
     * 计算两个时间戳之间的间隔，并格式化为 hh:mm:ss
     */
    public formatTimeSpan(ms: number): string {
        if (ms <= 0) return "00:00:00";
        const seconds = Math.floor((ms / 1000) % 60);
        const minutes = Math.floor((ms / (1000 * 60)) % 60);
        const hours = Math.floor(ms / (1000 * 60 * 60));

        return [
            hours.toString().padStart(2, '0'),
            minutes.toString().padStart(2, '0'),
            seconds.toString().padStart(2, '0')
        ].join(':');
    }
}

/** 按 userId 缓存的实例注册表 */
const registry = new Map<number, TimeManager>();

/**
 * 获取指定账户的 TimeManager 实例
 * @param userId 账户 ID（number）
 */
export function getTimeManager(userId: number): TimeManager {
    if (!registry.has(userId)) {
        registry.set(userId, new TimeManager());
    }
    return registry.get(userId)!;
}

/**
 * 清除指定账户的 TimeManager 实例（账户登出时调用）
 */
export function removeTimeManager(userId: number): void {
    registry.delete(userId);
}
