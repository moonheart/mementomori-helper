import { useEffect } from 'react';
import { getTimeManager, TimeManager } from '@/lib/time-manager';
import { useAccountStore } from '@/store/accountStore';
import { useMasterStore } from '@/store/masterStore';
import { untilReady } from '@/lib/retry';
import { TimeServerMB } from '@/api/generated/timeServerMB';
import { UserGetUserDataResponse } from '@/api/generated/UsergetUserDataResponse';

const initializing = new Map<number, Promise<void>>();

/**
 * 初始化指定账户的服务器时间偏移: 拉 user/getUserData 拿 timeServerId
 * (后端按登录世界回填), 再在 TimeServerTable 中按 id 查 differenceDateTimeFromUtc。
 * 同一账户并发调用会合并为一次 (多个页面/组件同时挂载 useTimeManager 时)。
 */
export function initTimeManager(userId: number): Promise<void> {
    const existing = initializing.get(userId);
    if (existing) return existing;

    const task = (async () => {
        try {
            const { ortegaApi } = await import('@/api/ortega-client');
            const response = await untilReady(
                () => ortegaApi.user.getUserData({}) as Promise<UserGetUserDataResponse>,
                (r) => !!r?.userSyncData?.timeServerId,
            );
            const timeServerId = response?.userSyncData?.timeServerId;
            if (!timeServerId) return;

            const timeServers = await useMasterStore.getState().getTable<TimeServerMB>('TimeServerTable');
            const ts = timeServers.find(s => s.id === timeServerId);
            if (ts?.differenceDateTimeFromUtc) {
                getTimeManager(userId).setDiffFromUtc(ts.differenceDateTimeFromUtc);
            }
        } catch (error) {
            console.error('Failed to init time manager:', error);
        } finally {
            initializing.delete(userId);
        }
    })();

    initializing.set(userId, task);
    return task;
}

/**
 * 返回当前账户对应的 TimeManager 实例, 并自动初始化其服务器时间偏移。
 * 若尚未选中账户，则返回 userId=0 的默认实例（偏移量为 0）。
 */
export function useTimeManager(): TimeManager {
    const currentAccountId = useAccountStore((state) => state.currentAccountId);
    const userId = currentAccountId ?? 0;

    useEffect(() => {
        if (userId > 0) void initTimeManager(userId);
    }, [userId]);

    return getTimeManager(userId);
}
