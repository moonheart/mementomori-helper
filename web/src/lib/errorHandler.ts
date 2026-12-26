import { isAxiosError } from 'axios';
import type { AxiosError } from 'axios';
import { ErrorCode } from '@/api/generated/errorCode';
import { useLocalizationStore } from '@/store/localization-store';

/**
 * Ortega API 错误响应结构
 */
export interface OrtegaApiError {
    error: string;
    errorCode: number;
    category: string;
    ortegaAction: string;
}

/**
 * 解析后的错误信息
 */
export interface ParsedOrtegaError {
    /** 给用户看的错误文本: 优先后端 error 字段, 其次本地化资源, 最后是错误码枚举名 */
    message: string;
    /** Ortega 错误码, 非 Ortega 错误为 0 */
    code: number;
    /** 错误码的枚举名 (含义), 例如 CommonLoggedInAnotherDevice */
    codeName?: string;
    /** 给排查用的补充: 错误码 + 含义 + 出错的接口, 例如 "errorCode: 112 (CommonLoggedInAnotherDevice) · weeklyTopics/getWeeklyTopicsInfo" */
    detail?: string;
    /** 原始错误对象 */
    raw: unknown;
}

/**
 * 获取错误消息的 stringKey
 */
function getErrorMessageKey(errorCode: number): string {
    return `[ErrorMessage${errorCode}]`;
}

/**
 * 获取错误码对应的枚举名称
 * @param errorCode 错误码数字
 * @returns 枚举名称或 undefined
 */
export function getErrorCodeName(errorCode: number): string | undefined {
    return ErrorCode[errorCode];
}

/**
 * 根据 errorCode 从 localization store 获取错误消息
 * 注意：此函数需要在 localization store 已加载后调用
 * @param errorCode 错误码
 * @returns 错误消息（如果未找到则返回 null）
 */
export function getErrorMessage(errorCode: number): string | null {
    const { resources } = useLocalizationStore.getState();
    if (!resources || Object.keys(resources).length === 0) {
        return null;
    }
    const key = getErrorMessageKey(errorCode);
    return resources[key] || null;
}

/**
 * 把若干片段拼成一行补充信息, 空片段会被丢掉
 */
function buildDetail(parts: (string | undefined)[]): string | undefined {
    const filtered = parts.filter((part): part is string => !!part && part.trim().length > 0);
    return filtered.length > 0 ? filtered.join(' · ') : undefined;
}

/**
 * 解析 Ortega API 错误
 * @param error 错误对象
 * @returns 解析后的错误信息 (message / code / codeName / detail)
 */
export function parseOrtegaError(error: unknown): ParsedOrtegaError {
    // 处理 Axios 错误
    if (isAxiosError(error)) {
        const data = error.response?.data;
        if (data && typeof data === 'object' && 'errorCode' in data) {
            return parseOrtegaErrorData(data as Partial<OrtegaApiError>, error);
        }
        // 有响应但不是 Ortega 错误结构 (例如后端 500)
        if (error.response) {
            return parseHttpError(error);
        }
        // 请求没发出去: 断网 / 超时
        return {
            message: error.message || useLocalizationStore.getState().t('ERROR_GENERIC_RETRY'),
            code: 0,
            detail: error.code ? `axios: ${error.code}` : undefined,
            raw: error
        };
    }

    // 直接处理 Ortega API 错误数据
    if (error && typeof error === 'object' && 'errorCode' in error) {
        return parseOrtegaErrorData(error as Partial<OrtegaApiError>, error);
    }

    // 处理普通 Error 对象
    if (error instanceof Error) {
        return {
            message: error.message,
            code: 0,
            raw: error
        };
    }

    return {
        message: useLocalizationStore.getState().t('ERROR_GENERIC_RETRY'),
        code: 0,
        raw: error
    };
}

/**
 * 解析 Ortega API 错误数据
 */
function parseOrtegaErrorData(data: Partial<OrtegaApiError>, raw: unknown): ParsedOrtegaError {
    const { t } = useLocalizationStore.getState();

    const code = typeof data.errorCode === 'number' ? data.errorCode : 0;
    const codeName = code ? getErrorCodeName(code) : undefined;
    const serverMessage = typeof data.error === 'string' && data.error.trim() ? data.error.trim() : undefined;
    const resourceMessage = code ? getErrorMessage(code) : null;

    // 后端 error 字段就是当前账号语言的 [ErrorMessage{code}] 文案, 优先原样展示;
    // 缺失时退回前端本地化资源, 再退回枚举名
    const message =
        serverMessage ??
        resourceMessage ??
        codeName ??
        (code ? t('ERROR_UNKNOWN_WITH_CODE', [code]) : t('ERROR_GENERIC_RETRY'));

    return {
        message,
        code,
        codeName,
        detail: buildDetail([
            code ? `errorCode: ${code}${codeName ? ` (${codeName})` : ''}` : undefined,
            data.category && data.ortegaAction ? `${data.category}/${data.ortegaAction}` : data.category
        ]),
        raw
    };
}

/**
 * 解析非 Ortega 结构的 HTTP 错误 (状态码 / 后端 error、details 字段)
 */
function parseHttpError(error: AxiosError<unknown>): ParsedOrtegaError {
    const status = error.response?.status;
    const data = error.response?.data as { error?: unknown; details?: unknown } | undefined;
    const bodyError = typeof data?.error === 'string' && data.error.trim() ? data.error.trim() : undefined;
    const bodyDetails = typeof data?.details === 'string' && data.details.trim() ? data.details.trim() : undefined;

    return {
        message: bodyError ?? (status ? `HTTP ${status}` : error.message),
        code: 0,
        detail: buildDetail([status ? `HTTP ${status}` : undefined, bodyDetails]),
        raw: error
    };
}
