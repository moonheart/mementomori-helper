import apiClient from './axios-client';
import { AutoJobModel } from './generated/autoJobModel';
import { JobStatusDto } from './generated/jobStatusDto';
import { TriggerJobRequest } from './generated/triggerJobRequest';

/**
 * 定时任务管理服务
 */
export interface PauseState {
    paused: boolean;
    until: string | null;
}

export interface AccountExecutionInfo {
    operation: string;
    priority: string | number;
    startedAt: string;
}

export interface EffectiveActionItem {
    actionKey: string;
    enabled: boolean;
    state: 'active' | 'disabled' | 'delegated' | 'partial';
    delegatedToStep: string | null;
}

export interface EffectiveSwitchItem {
    switchKey: string;
    enabled: boolean;
    state: 'active' | 'disabled' | 'delegated' | 'partial';
    delegatedToStep: string | null;
}

export interface EffectiveAutomationPlan {
    blockReason: string | null;
    runningTask: AccountExecutionInfo | null;
    autopilotEnabled: boolean;
    simpleSwitches: EffectiveSwitchItem[];
    dailyActions: EffectiveActionItem[];
    hourlyActions: EffectiveActionItem[];
    manualActions: string[];
}

export interface CronPreviewResult {
    valid: boolean;
    error: string | null;
    nextFireTimes: string[];
}

export const jobsApi = {
    previewCron: async (cron: string, userId?: number | null, count = 5) =>
        (await apiClient.get<CronPreviewResult>('/api/jobs/cron/preview', {
            params: { cron, userId: userId ?? undefined, count },
        })).data,
    getEffectivePlan: async (userId: number) =>
        (await apiClient.get<EffectiveAutomationPlan>(`/api/jobs/${userId}/effective-plan`)).data,
    /** Runs one action now and waits for it (Cave or inheritance can take minutes, so no timeout). */
    runAction: async (userId: number, actionKey: string, force = false) => {
        await apiClient.post(`/api/jobs/${userId}/action/${actionKey}`, null, {
            params: force ? { force: true } : undefined,
            timeout: 0,
        });
    },
    getPause: async (userId: number) => (await apiClient.get<PauseState>(`/api/jobs/${userId}/pause`)).data,
    /** hours 为 null = 一直暂停到手动恢复 */
    pause: async (userId: number, hours: number | null) => {
        await apiClient.post(`/api/jobs/${userId}/pause`, { hours });
    },
    resume: async (userId: number) => {
        await apiClient.delete(`/api/jobs/${userId}/pause`);
    },

    /**
     * 获取账户的所有任务状态
     * @param userId 账户 ID
     */
    getStatus: async (userId: number): Promise<JobStatusDto[]> => {
        const response = await apiClient.get<JobStatusDto[]>(`/api/jobs/${userId}/status`);
        return response.data;
    },

    /**
     * 获取账户的自动化配置
     * @param userId 账户 ID
     */
    getConfig: async (userId: number): Promise<AutoJobModel> => {
        const response = await apiClient.get<AutoJobModel>(`/api/jobs/${userId}/config`);
        return response.data;
    },

    /**
     * 更新账户的自动化配置并刷新任务
     * @param userId 账户 ID
     * @param config 配置对象
     */
    updateConfig: async (userId: number, config: AutoJobModel): Promise<void> => {
        await apiClient.post(`/api/jobs/${userId}/config`, config);
    },

    /**
     * 立即触发某个任务
     * @param userId 账户 ID
     * @param jobType 任务类型名称
     */
    triggerJob: async (userId: number, jobType: string): Promise<void> => {
        const request: TriggerJobRequest = { jobType };
        await apiClient.post(`/api/jobs/${userId}/trigger`, request);
    }
};

export default jobsApi;
