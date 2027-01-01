import apiClient from './axios-client';
import type {
    AccountDto,
    AddAccountWithClientKeyRequest,
    AddAccountWithPasswordRequest,
    GetClientKeyResponse,
} from './generated';

/** 登录请求参数 */
export interface LoginRequest {
    userId: number;
    clientKey: string;
}

/** 登录响应 */
export interface LoginResult {
    success: boolean;
    message: string;
}

export interface WorldInfo {
    worldId: number;
    playerId: number;
    name: string;
    playerRank: number;
    lastLoginTime: number;
    current: boolean;
    /** 已经作为单独账户同时在跑 */
    separate: boolean;
}

/** 网络诊断报告 (与后端 NetworkDiagnosticsService 的 DTO 对应) */
export interface NetworkDiagDns {
    host: string;
    addresses: string[];
    resolveMs: number;
    error: string | null;
}

export interface NetworkDiagProbe {
    target: string;
    kind: string;
    request: string;
    statusCode: number | null;
    actualVersion: string | null;
    tlsProtocol: string | null;
    cipher: string | null;
    alpn: string | null;
    server: string | null;
    cfRay: string | null;
    elapsedMs: number;
    dnsMs: number | null;
    tcpMs: number | null;
    tlsMs: number | null;
    note: string | null;
    error: string | null;
}

export interface NetworkDiagEnvironment {
    osDescription: string;
    frameworkDescription: string;
    architecture: string;
    runningInContainer: boolean;
    toolVersion: string;
    gameAppVersion: string;
    masterDataReady: boolean;
    masterUriHost: string | null;
    proxyEnv: string[];
    effectiveProxyForAuth: string;
}

export interface NetworkDiagReport {
    generatedAtUtc: string;
    environment: NetworkDiagEnvironment;
    dns: NetworkDiagDns[];
    probes: NetworkDiagProbe[];
    hints: string[];
    clockSkewSeconds: number | null;
    textReport: string;
}

export const accountApi = {
    /** 这个账号在各个世界的角色 */
    getWorlds: async (userId: number) => (await apiClient.get<WorldInfo[]>(`/api/auth/accounts/${userId}/worlds`)).data,
    /** 切换到另一个世界的角色并重新登录 */
    switchWorld: async (userId: number, worldId: number) => (await apiClient.post<LoginResult>(`/api/auth/accounts/${userId}/world/${worldId}`)).data,
    /** 另一个世界的角色也同时跑 (加成单独的账户) */
    addWorldAccount: async (userId: number, worldId: number) => (await apiClient.post<LoginResult>(`/api/auth/accounts/${userId}/world/${worldId}/separate`)).data,

    /**
     * 获取所有账号
     */
    getAccounts: async (): Promise<AccountDto[]> => {
        const response = await apiClient.get<AccountDto[]>('/api/auth/accounts');
        return response.data;
    },

    /**
     * 添加账号 - 方式1：使用 ClientKey
     */
    addAccountWithClientKey: async (
        request: AddAccountWithClientKeyRequest
    ): Promise<AccountDto> => {
        const response = await apiClient.post<AccountDto>(
            '/api/auth/accounts/with-clientkey',
            request
        );
        return response.data;
    },

    /**
     * 添加账号 - 方式2：使用密码（引继码）
     */
    addAccountWithPassword: async (
        request: AddAccountWithPasswordRequest
    ): Promise<GetClientKeyResponse> => {
        const response = await apiClient.post<GetClientKeyResponse>(
            '/api/auth/accounts/with-password',
            request
        );
        return response.data;
    },

    /**
     * 删除账号
     */
    deleteAccount: async (userId: number): Promise<void> => {
        await apiClient.delete(`/api/auth/accounts/${userId}`);
    },

    /**
     * 一键网络诊断: 后端逐项探测 DNS/TLS/HTTP 与真实登录接口, 最坏约需十几秒,
     * 所以把 axios 默认 30 秒超时放宽到 70 秒, 且不弹全局错误 toast (面板自己展示结果)。
     * userId 可选: 传入当前账号后会额外探测它落库的实际 GameApiHost。
     */
    runNetworkDiagnostics: async (userId?: number | null): Promise<NetworkDiagReport> => {
        const response = await apiClient.get<NetworkDiagReport>('/api/network-diag', {
            params: userId ? { userId } : undefined,
            timeout: 70000,
            skipErrorToast: true,
        });
        return response.data;
    },

    /**
     * 登录到游戏
     */
    login: async (request: LoginRequest): Promise<LoginResult> => {
        const response = await apiClient.post<LoginResult>(
            '/api/auth/login',
            request
        );
        return response.data;
    },

    /**
     * 退出该账号登录
     */
    logout: async (userId: number): Promise<LoginResult> => {
        const response = await apiClient.post<LoginResult>(
            `/api/auth/accounts/${userId}/logout`
        );
        return response.data;
    },
};
