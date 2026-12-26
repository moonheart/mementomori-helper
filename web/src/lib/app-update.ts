import apiClient from '@/api/axios-client';

/** 后端 AppUpdateService 的返回: 当前工具版本与 GitHub 最新正式版的比对结果 */
export interface AppUpdateInfo {
    currentVersion: string;
    latestVersion: string | null;
    latestTag: string | null;
    body: string | null;
    htmlUrl: string | null;
    updateAvailable: boolean;
}

/**
 * 检查本工具是否有新版本 (移植自老版首页 CheckLatestVersion)。
 * 后端查不到 GitHub 时返回 updateAvailable=false, 这里吞掉网络错误返回 null,
 * 与老版"失败静默不提示"的行为一致。
 */
export async function fetchAppUpdate(): Promise<AppUpdateInfo | null> {
    try {
        const response = await apiClient.get<AppUpdateInfo>('/api/appinfo/latest');
        return response.data;
    } catch {
        return null;
    }
}
