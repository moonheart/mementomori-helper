import { isAxiosError, isCancel } from 'axios';
import type { InternalAxiosRequestConfig } from 'axios';
import { ToastAction } from '@/components/ui/toast';
import { toast } from '@/hooks/use-toast';
import { BASE_PATH } from '@/lib/base-path';
import { parseOrtegaError } from '@/lib/errorHandler';
import { accountApi } from '@/api/account-service';
import { useAccountStore } from '@/store/accountStore';
import { useLocalizationStore } from '@/store/localization-store';
import { ErrorCode } from '@/api/generated/errorCode';

/**
 * 全局 API 错误上报
 *
 * 由 axios 响应拦截器统一调用, 调用点不再各自决定要不要告诉用户。
 * - 同一个接口 + 同一个错误只提示一次, 该接口成功一次后重置
 * - Ortega 会话被顶 (112) 时, 提示里带一个"重新登录"按钮, 用户可点可不点
 */

/** 已经提示过的 "接口#错误", 避免轮询 / 并发请求刷屏 */
const reportedKeys = new Set<string>();

/** 每个已提示的错误对应哪条 toast, 调用方补上业务标题时原地更新, 不再弹第二条 */
const shownToasts = new WeakMap<object, { update: (props: { title?: string }) => void }>();

/** >0 表示当前这批请求的错误由调用方自己处理, 不再全局提示 */
let suppressCount = 0;

/** 重新登录正在执行, 防止连点 */
let reloginInFlight = false;

function endpointOf(config?: InternalAxiosRequestConfig): string {
    const url = config?.url ?? '';
    if (!url) return '';
    return `${(config?.method ?? 'post').toUpperCase()} ${url}`;
}

/**
 * 请求成功后清掉该接口的"已提示"标记, 这样恢复后再失败还能提示一次
 */
export function markRequestSucceeded(config?: InternalAxiosRequestConfig): void {
    const endpoint = endpointOf(config);
    if (!endpoint) return;
    const prefix = `${endpoint}#`;
    for (const key of [...reportedKeys]) {
        if (key.startsWith(prefix)) reportedKeys.delete(key);
    }
}

/**
 * 在这段异步逻辑里产生的错误不触发全局提示 (调用方自己会给更具体的反馈)
 */
export function withSuppressedReport<T>(fn: () => Promise<T>): Promise<T> {
    suppressCount += 1;
    return fn().finally(() => {
        suppressCount -= 1;
    });
}

/**
 * 上报一个请求错误: 解析出真实文案 + 错误码含义, 统一弹提示
 *
 * 页面在 catch 里再调一次并带上 title (例如"购买失败"), 会原地补上业务标题,
 * 不会弹第二条 —— 原因/错误码/接口名始终由这里统一提供。
 */
export function reportApiError(error: unknown, options?: { title?: string }): void {
    if (suppressCount > 0) return;
    if (!isAxiosError(error) || isCancel(error)) return;

    const config = error.config;
    if (config?.skipErrorToast) return;

    // 401 已由拦截器跳转账号页, 不重复提示
    if (error.response?.status === 401) return;

    // 这条错误已经在提示里了: 只补业务标题
    const existing = shownToasts.get(error);
    if (existing) {
        if (options?.title) existing.update({ title: options.title });
        return;
    }

    const url = config?.url ?? '';
    const parsed = parseOrtegaError(error);

    // 只接管 Ortega 代理接口 (错误码只在这里产生) 和真正的服务端/网络故障;
    // 其它接口 (角色详情 / 战斗日志等) 的 404 是正常回退路径, 由调用方自己处理
    const isOrtega = url.startsWith('/api/ortega/');
    const status = error.response?.status ?? 0;
    const isServerFailure = status === 0 || status >= 500;
    if (!isOrtega && parsed.code === 0 && !isServerFailure) return;

    const endpoint = endpointOf(config);
    const bucket = parsed.code > 0 ? `code-${parsed.code}` : `http-${error.response?.status ?? 'network'}`;
    const key = `${endpoint}#${bucket}`;
    if (reportedKeys.has(key)) return;
    reportedKeys.add(key);

    const t = useLocalizationStore.getState().t;
    const description = (
        <span className="whitespace-pre-line">
            {parsed.detail ? `${parsed.message}\n${parsed.detail}` : parsed.message}
        </span>
    );

    // 会话被其它设备顶掉: 给一个重新登录的入口, 点不点由用户决定
    if (parsed.code === ErrorCode.CommonLoggedInAnotherDevice) {
        const handle = toast({
            title: options?.title,
            description,
            variant: 'destructive',
            duration: 15000,
            action: (
                <ToastAction altText={t('ACCOUNT_RELOGIN')} onClick={() => void reloginCurrentAccount()}>
                    {t('ACCOUNT_RELOGIN')}
                </ToastAction>
            )
        });
        shownToasts.set(error, handle);
        return;
    }

    const handle = toast({
        title: options?.title,
        description,
        variant: 'destructive'
    });
    shownToasts.set(error, handle);
}

/**
 * 用当前账号的 ClientKey 重新登录; 成功后刷新页面让数据重新加载
 */
async function reloginCurrentAccount(): Promise<void> {
    if (reloginInFlight) return;

    const { currentAccountId, accounts } = useAccountStore.getState();
    const t = useLocalizationStore.getState().t;
    const account = accounts.find((item) => item.userId === currentAccountId);

    // 没有 ClientKey 就没法在后台重登, 交给账号页手动处理
    if (!currentAccountId || !account?.clientKey) {
        window.location.href = `${BASE_PATH}/accounts`;
        return;
    }

    reloginInFlight = true;
    try {
        const result = await withSuppressedReport(() =>
            accountApi.login({ userId: currentAccountId, clientKey: account.clientKey })
        );

        if (!result.success) {
            toast({
                title: t('ACCOUNT_LOGIN_FAILED'),
                description: result.message,
                variant: 'destructive'
            });
            return;
        }

        // 会话恢复了, 让当前页面重新拉一遍数据
        window.location.reload();
    } catch (error) {
        toast({
            title: t('ACCOUNT_LOGIN_FAILED'),
            description: parseOrtegaError(error).message,
            variant: 'destructive'
        });
    } finally {
        reloginInFlight = false;
    }
}
