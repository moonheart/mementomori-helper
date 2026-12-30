import { useEffect, useState } from 'react';
import { Menu, ChevronDown, Users, User, Star, Calendar, MessageSquare, Clock } from 'lucide-react';
import { PauseButton } from './PauseButton';
import { LanguageMenu, ThemeToggle } from './AppControls';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import { useNavigate } from 'react-router-dom';
import { ortegaApi } from '@/api/ortega-client';
import { UserGetUserDataResponse } from '@/api/generated/UsergetUserDataResponse';
import { UserStatusDtoInfo } from '@/api/generated/userStatusDtoInfo';
import { useLocalizationStore } from '@/store/localization-store';
import { useAccountStore } from '@/store/accountStore';
import { useUserStore } from '@/store/userStore';
import { useTimeManager } from '@/hooks/useTimeManager';
import { untilReady } from '@/lib/retry';

export function Header({ onMenu }: { onMenu: () => void }) {
    const navigate = useNavigate();
    const { t, currentLanguage } = useLocalizationStore();
    const currentAccountId = useAccountStore((state) => state.currentAccountId);
    const setCurrentAccount = useAccountStore((state) => state.setCurrentAccount);
    const setUserInfo = useUserStore((state) => state.setUserInfo);
    const timeManager = useTimeManager();
    const [status, setStatus] = useState<UserStatusDtoInfo | null>(null);
    const [serverTimeStr, setServerTimeStr] = useState('--:--:--');

    // 获取用户数据 (服务器时间偏移由 useTimeManager 自动初始化)
    useEffect(() => {
        let cancelled = false;

        async function fetchHeaderData() {
            // 后端刚启动还在自动登录时 getUserData 是空的, 轮询到有数据再渲染
            const response = await untilReady(
                () => ortegaApi.user.getUserData({}) as Promise<UserGetUserDataResponse>,
                (r) => !!r?.userSyncData?.userStatusDtoInfo
            );
            if (cancelled || !response?.userSyncData) return;

            const statusInfo = response.userSyncData.userStatusDtoInfo;
            if (statusInfo) {
                setStatus(statusInfo);
                setUserInfo(statusInfo);
            }
        }

        fetchHeaderData();
        return () => { cancelled = true; };
    }, [currentAccountId, setUserInfo]);

    // 每秒刷新服务器时间显示
    useEffect(() => {
        const update = () => {
            // getServerNowMs 是服务器本地时间戳, 墙上时间须用 UTC getter 取
            const d = timeManager.getServerDate();
            const pad = (n: number) => n.toString().padStart(2, '0');
            setServerTimeStr(
                `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())} ` +
                `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
            );
        };
        update();
        const timer = setInterval(update, 1000);
        return () => clearInterval(timer);
    }, [timeManager]);

    const dateTimeLocales: Record<string, string> = {
        zhCN: 'zh-CN',
        zhTW: 'zh-TW',
        enUS: 'en-US',
        jaJP: 'ja-JP',
        koKR: 'ko-KR'
    };

    const formatTimestamp = (timestamp?: number) => {
        if (!timestamp) return '-';
        return new Date(timestamp).toLocaleString(dateTimeLocales[currentLanguage] ?? 'en-US', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    return (
        <>
            <header className="flex min-h-14 items-center justify-between gap-2 border-b bg-background px-3 py-2 sm:min-h-16 md:px-6">
                {/* Player Info */}
                <div className="flex min-w-0 items-center gap-2 md:gap-3">
                    <Button variant="ghost" size="icon" className="shrink-0 md:hidden" onClick={onMenu} aria-label="Menu">
                        <Menu className="h-5 w-5" />
                    </Button>
                    <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary sm:flex">
                        <User className="h-6 w-6" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <span className="truncate font-semibold">
                                <span className="sm:hidden">{status?.name || '-'}</span>
                                <span className="hidden sm:inline">{t('[CommonPlayerNameFormat]', [status?.name || '-'])}</span>
                            </span>
                            <Badge variant="outline" className="hidden font-mono sm:inline-flex">
                                {t('[PlayerId]')}: {status?.playerId ?? '-'}
                            </Badge>
                        </div>
                        <div className="whitespace-nowrap text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                                <Star className="h-3 w-3" />
                                {t('[CommonPlayerRankLabel]')}: {status?.rank ?? '-'}
                            </span>
                            <span className="mx-1">|</span>
                            <span>{t('[CommonVipWithSpaceFormat]', [status?.vip ?? 0])}</span>
                            <span className="mx-2 hidden lg:inline">|</span>
                            <span className="hidden items-center gap-1 lg:inline-flex">
                                <Calendar className="h-3 w-3" />
                                {t('HEADER_CREATED_AT')}: {formatTimestamp(status?.createAt)}
                            </span>
                            {status?.comment && (
                                <>
                                    <span className="mx-2 hidden xl:inline">|</span>
                                    <span className="hidden items-center gap-1 italic xl:inline-flex">
                                        <MessageSquare className="h-3 w-3" />
                                        {t('[MyPagePlayerInformationCommentLabel]')}: {status.comment}
                                    </span>
                                </>
                            )}
                        </div>
                    </div>
                </div>

                {/* Currency & Actions */}
                <div className="flex shrink-0 items-center gap-0.5 md:gap-4">
                    {/* Server Time (手机上放不下, 隐藏) */}
                    <div className="hidden items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 font-mono text-sm lg:flex" title={t('[MyPagePlayerInformationServerTimeLabel]')}>
                        <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
                        <span className="whitespace-nowrap tabular-nums">{t('[MyPagePlayerInformationServerTimeLabel]')} {serverTimeStr}</span>
                    </div>

                    <PauseButton />

                    <ThemeToggle />
                    <LanguageMenu />

                    {/* Account Menu */}
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" className="gap-2">
                                <span className="hidden max-w-[120px] truncate sm:inline">
                                    {status?.name || '-'}
                                </span>
                                <ChevronDown className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuLabel>{t('HEADER_MY_ACCOUNT')}</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => navigate('/accounts')}>
                                <Users className="mr-2 h-4 w-4" />
                                {t('HEADER_ACCOUNT_MANAGEMENT')}
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => navigate('/settings')}>
                                {t('HEADER_SETTINGS')}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                                className="text-destructive"
                                onClick={() => {
                                    setCurrentAccount(null);
                                    navigate('/accounts');
                                }}
                            >
                                {t('HEADER_LOG_OUT')}
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </header>
        </>
    );
}
