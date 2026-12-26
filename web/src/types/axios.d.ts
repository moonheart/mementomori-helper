import 'axios';

declare module 'axios' {
    export interface AxiosRequestConfig {
        /**
         * 为 true 时该请求失败不弹全局错误提示
         * 用于轮询 / 后台静默刷新这类会反复失败的请求
         */
        skipErrorToast?: boolean;
    }

    export interface AxiosError {
        /**
         * 解析后的 Ortega API 错误信息
         * 仅在响应包含 errorCode 时存在
         */
        ortegaError?: {
            message: string;
            code: number;
            codeName?: string;
            detail?: string;
            raw: unknown;
        };
    }
}
