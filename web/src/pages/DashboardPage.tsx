import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Check, CheckCircle2, Zap, Trophy, Users, Swords, MapPin, Gift, Diamond, Coins, Heart, FlaskConical, Package, Loader2, ScrollText, MessageCircle, Github, Info, AlertTriangle, RotateCcw } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { ortegaApi } from '@/api/ortega-client';
import { UserSyncData } from '@/api/generated/userSyncData';
import { UserGetUserDataResponse } from '@/api/generated/UsergetUserDataResponse';
import { UserGetMypageResponse } from '@/api/generated/UsergetMypageResponse';
import { useLocalizationStore } from '@/store/localization-store';
import { useAccountStore } from '@/store/accountStore';
import { MissionGroupType } from '@/api/generated/missionGroupType';
import { ItemType } from '@/api/generated/itemType';
import { TowerType } from '@/api/generated/towerType';
import { LanguageType } from '@/api/generated/languageType';
import { TransferSpotType } from '@/api/generated/transferSpotType';
import { MypageIconInfo } from '@/api/generated/mypageIconInfo';
import { getUserItemCount } from '@/lib/itemUtils';
import AssetManager from '@/lib/asset-manager';
import OrtegaAtlasManager from '@/lib/atlas-manager';
import { MonthlyLoginBonusDialog } from '@/components/loginBonus/MonthlyLoginBonusDialog';
import { LimitedLoginBonusDialog } from '@/components/loginBonus/LimitedLoginBonusDialog';
import { NoticeDialog } from '@/components/notice/NoticeDialog';
import { BookSortDialog } from '@/components/booksort/BookSortDialog';
import { LeaderboardDialog } from '@/components/leaderboard/LeaderboardDialog';
import { PresentBoxDialog } from '@/components/present/PresentBoxDialog';
import { EventPortalDialog } from '@/components/eventPortal/EventPortalDialog';
import { WeeklyTopicsDialog } from '@/components/weeklyTopics/WeeklyTopicsDialog';
import { AutopilotOverview } from '@/components/autopilot/AutopilotOverview';
import { ActiveTasksCard } from '@/components/dashboard/ActiveTasksCard';
import { useTimeManager } from '@/hooks/useTimeManager';
import { untilReady } from '@/lib/retry';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { fetchAppUpdate, AppUpdateInfo } from '@/lib/app-update';
import { cn } from '@/lib/utils';

/** 每个清单分类的墨色，用于圆点、珠串与勾选 */
const CATEGORY_ACCENT: Record<string, string> = {
    'auto-battle': '#a3732a',
    arena: '#8f2d3a',
    tower: '#2f5f8a',
    guild: '#2e6b4a',
    'daily-tasks': '#6b4c8f',
    other: '#2e7d7a',
};

export function DashboardPage() {
    const navigate = useNavigate();
    const timeManager = useTimeManager();
    const { t } = useLocalizationStore();
    const currentLanguage = useLocalizationStore(state => state.currentLanguage);
    const currentAccountId = useAccountStore((state) => state.currentAccountId);
    const accounts = useAccountStore((state) => state.accounts);
    const setCurrentAccount = useAccountStore((state) => state.setCurrentAccount);
    const [userData, setUserData] = useState<UserSyncData | null>(null);
    const [mypageData, setMypageData] = useState<UserGetMypageResponse | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [retryTick, setRetryTick] = useState(0);
    const [monthlyLoginBonusOpen, setMonthlyLoginBonusOpen] = useState(false);
    const [limitedLoginBonusOpen, setLimitedLoginBonusOpen] = useState(false);
    const [limitedLoginBonusId, setLimitedLoginBonusId] = useState<number | undefined>(undefined);
    const [noticeOpen, setNoticeOpen] = useState(false);
    const [bookSortOpen, setBookSortOpen] = useState(false);
    const [leaderboardOpen, setLeaderboardOpen] = useState(false);
    const [presentBoxOpen, setPresentBoxOpen] = useState(false);
    const [eventPortalOpen, setEventPortalOpen] = useState(false);
    const [eventPortalSpot, setEventPortalSpot] = useState<TransferSpotType>(TransferSpotType.EventPortal);
    const [weeklyTopicsOpen, setWeeklyTopicsOpen] = useState(false);
    const [appUpdate, setAppUpdate] = useState<AppUpdateInfo | null>(null);

    // 本工具新版本检查 (老版首页的 GitHub 版本横幅); 查不到就静默不显示
    useEffect(() => {
        let cancelled = false;
        fetchAppUpdate().then((info) => {
            if (!cancelled) setAppUpdate(info);
        });
        return () => { cancelled = true; };
    }, []);

    const getLanguageType = useCallback(
        () => LanguageType[currentLanguage as keyof typeof LanguageType] ?? LanguageType.zhCN,
        [currentLanguage]
    );

    useEffect(() => {
        let cancelled = false;

        async function fetchData() {
            setIsLoading(true);
            setLoadError(null);
            setUserData(null);
            setMypageData(null);
            try {
                // 后端启动时还在自动登录账号, 这期间 getUserData 是空的 (缓存的, 很便宜), 轮询到有数据再取 mypage
                const userResponse = await untilReady(
                    () => ortegaApi.user.getUserData({}) as Promise<UserGetUserDataResponse>,
                    (r) => !!r?.userSyncData,
                    15,
                    2000
                );
                if (cancelled) return;
                if (!userResponse?.userSyncData) {
                    console.error('Failed to fetch user data: backend still had no data');
                    setLoadError('no-data');
                    setIsLoading(false);
                    return;
                }
                setUserData(userResponse.userSyncData);

                try {
                    const mypageResponse = await ortegaApi.user.getMypage({ languageType: getLanguageType() }) as UserGetMypageResponse;
                    if (!cancelled && mypageResponse) setMypageData(mypageResponse);
                } catch (error) {
                    console.error('Failed to fetch mypage:', error);
                }
                if (!cancelled) setIsLoading(false);
            } catch (error) {
                console.error('Failed to fetch dashboard data:', error);
                if (!cancelled) {
                    setLoadError(error instanceof Error ? error.message : 'request-failed');
                    setIsLoading(false);
                }
            }
        }

        fetchData();
        return () => { cancelled = true; };
    }, [currentAccountId, retryTick, getLanguageType]);

    // 从 UserSyncData 派生实时数据
    const bossInfo = userData?.userBattleBossDtoInfo;
    const pvpInfo = userData?.userBattlePvpDtoInfo;
    const towerInfos = userData?.userTowerBattleDtoInfos || [];
    const statusInfo = userData?.userStatusDtoInfo;

    const dailyChecklist = [
        {
            id: 'auto-battle',
            category: t('[BattleTypeAuto]'),
            icon: Zap,
            items: [
                { name: t('[AutoBattleButtonQuickForward]'), current: userData?.shopCurrencyMissionProgressMap?.['HighSpeedBattle'] || 0, max: statusInfo?.vip ? (statusInfo.vip >= 1 ? 5 : 3) : 3, completed: false, link: '/battle' },
                { name: t('[AutoBattleButtonBoss]'), current: bossInfo?.bossTodayWinCount || 0, max: 3, completed: (bossInfo?.bossTodayWinCount || 0) >= 3, link: '/battle' },
            ]
        },
        {
            id: 'arena',
            category: t('[LockEquipmentDeckTypeLeague]'),
            icon: Swords,
            items: [
                { name: t('[CommonHeaderLocalPvpLabel]'), current: pvpInfo?.pvpTodayCount || 0, max: 5, completed: (pvpInfo?.pvpTodayCount || 0) >= 5, link: '/pvp' },
                { name: t('[CommonHeaderGlobalPvpLabel]'), current: 0, max: 10, completed: false, link: '/pvp' },
            ]
        },
        {
            id: 'tower',
            category: t('DASHBOARD_CATEGORY_TOWER'),
            icon: MapPin,
            items: [
                { name: t('[TowerTypeInfinite]'), current: towerInfos.find(t => t.towerType === TowerType.Infinite)?.todayBattleCount || 0, max: 3, completed: (towerInfos.find(t => t.towerType === TowerType.Infinite)?.todayBattleCount || 0) >= 3, link: '/tower' },
                { name: t('[LockEquipmentDeckTypeElementTowerBlue]'), current: towerInfos.filter(t => t.towerType !== TowerType.Infinite).reduce((acc, curr) => acc + curr.todayBattleCount, 0), max: 3, completed: (towerInfos.filter(t => t.towerType !== TowerType.Infinite).reduce((acc, curr) => acc + curr.todayBattleCount, 0)) >= 3, link: '/tower' },
            ]
        },
        {
            id: 'guild',
            category: t('[CommonFooterGuildButtonLabel]'),
            icon: Users,
            items: [
                { name: t('[MissionName533]'), current: statusInfo?.isFirstVisitGuildAtDay ? 0 : 1, max: 1, completed: !statusInfo?.isFirstVisitGuildAtDay, link: '/guild' },
                { name: t('[CommonHeaderGuildRaidLabel]'), current: 0, max: 2, completed: false, link: '/guild' },
                { name: t('[GuildTowerTitle]'), current: 0, max: 3, completed: false, link: '/guild' },
            ]
        },
        {
            id: 'daily-tasks',
            category: t('[ShopCurrencyMissionTypeActivityMedal]'),
            icon: Trophy,
            items: [
                { name: t('[MyPageMenuButtonMissionLabel]'), current: userData?.userMissionActivityDtoInfos?.find(m => m.missionGroupType === MissionGroupType.Daily)?.progressCount || 0, max: 500, completed: false, link: '/missions' },
                { name: t('DASHBOARD_ITEM_WEEKLY_MISSION'), current: userData?.userMissionActivityDtoInfos?.find(m => m.missionGroupType === MissionGroupType.Weekly)?.progressCount || 0, max: 2000, completed: false, link: '/missions' },
            ]
        },
        {
            id: 'other',
            category: t('[TutorialDescriptionBanner38Text4]'),
            icon: Gift,
            items: [
                { name: t('DASHBOARD_ITEM_RE_SIGN'), current: 0, max: Math.max(1, statusInfo?.vip || 0), completed: false, link: '/dashboard' },
                { name: t('[CommonHeaderBountyQuestLabel]'), current: 0, max: 5, completed: false, link: '/fountain' },
                { name: t('DASHBOARD_ITEM_FRIEND_BATTLE'), current: userData?.todayChallengeFriendBattleCount || 0, max: statusInfo?.vip ? (statusInfo.vip >= 12 ? 500 : statusInfo.vip >= 10 ? 200 : statusInfo.vip >= 8 ? 100 : 50) : 50, completed: (userData?.todayChallengeFriendBattleCount || 0) >= (statusInfo?.vip ? (statusInfo.vip >= 12 ? 500 : statusInfo.vip >= 10 ? 200 : statusInfo.vip >= 8 ? 100 : 50) : 50), link: '/friends' },
            ]
        }
    ];

    // 展平清单：用于顶部珠串、书签与「还剩什么」统计
    const flatItems = dailyChecklist.flatMap((category) =>
        category.items.map((item, index) => {
            const done = item.completed || (item.max > 0 && item.current >= item.max);
            return {
                ...item,
                done,
                key: `${category.id}-${index}`,
                categoryId: category.id,
                categoryName: category.category,
                accent: CATEGORY_ACCENT[category.id] ?? '#c9a24b',
            };
        })
    );
    const totalCount = flatItems.length;
    const doneCount = flatItems.filter((item) => item.done).length;
    const remainingCount = totalCount - doneCount;
    const remainingItems = flatItems.filter((item) => !item.done);

    // 重要提醒逻辑：只放“现在就该处理或已经开放”的事，常驻的开放时间说明不占首页
    const alerts: { type: 'success' | 'info' | 'warning'; message: string; link?: string }[] = [];
    if (userData?.existVipDailyGift) {
        alerts.push({ type: 'success', message: t('DASHBOARD_ALERT_VIP_DAILY') });
    }

    // 幻影神殿/公会战时段是服务器时间, 用服务器时间取墙上时间 (UTC getter)
    const now = timeManager.getServerDate();
    const currentHour = now.getUTCHours();
    const currentMinute = now.getUTCMinutes();
    const currentTimeMinutes = currentHour * 60 + currentMinute;

    // 幻影神殿活跃时段: 12:30-13:30, 19:30-20:30
    const isInPhantomTime = (currentTimeMinutes >= 12 * 60 + 30 && currentTimeMinutes <= 13 * 60 + 30) ||
        (currentTimeMinutes >= 19 * 60 + 30 && currentTimeMinutes <= 20 * 60 + 30);

    if (isInPhantomTime) {
        alerts.push({ type: 'success', message: t('DASHBOARD_ALERT_PHANTOM_TEMPLE_ACTIVE'), link: '/temple' });
    }

    // 公会战备战期间提醒: 7:45～20:30
    const isInGvgPrepareTime = currentTimeMinutes >= 7 * 60 + 45 && currentTimeMinutes <= 20 * 60 + 30;
    if (isInGvgPrepareTime) {
        alerts.push({ type: 'warning', message: t('DASHBOARD_ALERT_GVG_PREPARE'), link: '/guild' });
    }

    const items = userData?.userItemDtoInfo;

    const resourcesReal = [
        {
            name: t('[ItemName4]'), // 钻石
            current: getUserItemCount(items, ItemType.CurrencyFree, 1, true),
            free: getUserItemCount(items, ItemType.CurrencyFree, 1),
            paid: getUserItemCount(items, ItemType.CurrencyPaid, 0),
            icon: <Diamond className="h-4 w-4 text-[#2f5f8a]" />,
        },
        {
            name: t('[ItemName5]'), // 金币
            current: getUserItemCount(items, ItemType.Gold, 1),
            icon: <Coins className="h-4 w-4 text-[#a3732a]" />,
        },
        {
            name: t('[ItemName9]'), // 友谊点
            current: getUserItemCount(items, ItemType.FriendPoint, 1),
            icon: <Heart className="h-4 w-4 text-[#9a4a5a]" />,
        },
        {
            name: t('[ItemName11]'), // 经验珠
            current: getUserItemCount(items, ItemType.CharacterTrainingMaterial, 2),
            icon: <FlaskConical className="h-4 w-4 text-[#6b4c8f]" />,
        },
        {
            name: t('[ItemName10]'), // 潜能果
            current: getUserItemCount(items, ItemType.CharacterTrainingMaterial, 1),
            icon: <Package className="h-4 w-4 text-[#2e7d7a]" />,
        },
    ];

    // 徽章通知区域数据
    const notificationBadges = [
        {
            id: 'private-chat',
            label: t('[CommonHeaderChatLabel]'), // 私聊
            visible: mypageData?.existNewPrivateChat ?? false,
            icon: MessageCircle,
        },
        {
            id: 'bounty-quest',
            label: t('[CommonHeaderBountyQuestLabel]'), // 悬赏任务
            visible: mypageData?.existNotReceivedBountyQuestReward ?? false,
            icon: ScrollText,
        },
        {
            id: 'dungeon-battle',
            label: t('[CommonHeaderDungeonBattleLabel]'), // 地牢战斗
            visible: (userData as unknown as UserGetUserDataResponse)?.isNotClearDungeonBattleMap ?? false,
            icon: MapPin,
        }
    ];

    const visibleBadges = notificationBadges.filter(b => b.visible);
    const mypageIconInfos = mypageData?.mypageInfo?.mypageIconInfos ?? [];

    // 处理 MypageIconInfo 点击
    const handleMypageIconClick = (info: MypageIconInfo) => {
        const transferSpotType = info.transferDetailInfo?.transferSpotType;
        if (transferSpotType === TransferSpotType.MonthlyLoginBonus) {
            setMonthlyLoginBonusOpen(true);
        } else if (transferSpotType === TransferSpotType.LimitedLoginBonus) {
            setLimitedLoginBonusId(info.transferDetailInfo?.numberInfo1 || undefined);
            setLimitedLoginBonusOpen(true);
        } else if (transferSpotType === TransferSpotType.BookSort) {
            setBookSortOpen(true);
        } else if (transferSpotType === TransferSpotType.EventPortal || transferSpotType === TransferSpotType.SubEventPortal) {
            setEventPortalSpot(transferSpotType);
            setEventPortalOpen(true);
        } else if (transferSpotType === TransferSpotType.WeeklyTopics) {
            setWeeklyTopicsOpen(true);
        }
    };

    // 判断是否可点击
    const isClickableIcon = (info: MypageIconInfo): boolean => {
        const transferSpotType = info.transferDetailInfo?.transferSpotType;
        return (
            transferSpotType === TransferSpotType.MonthlyLoginBonus ||
            transferSpotType === TransferSpotType.LimitedLoginBonus ||
            transferSpotType === TransferSpotType.BookSort ||
            transferSpotType === TransferSpotType.EventPortal ||
            transferSpotType === TransferSpotType.SubEventPortal ||
            transferSpotType === TransferSpotType.WeeklyTopics
        );
    };

    const quickMenuItems = [
        { key: 'ranking', labelKey: '[MyPageMenuButtonRankingLabel]', icon: 'icon_menu_ranking', action: () => setLeaderboardOpen(true), showBadge: false },
        { key: 'shop', labelKey: '[MyPageMenuButtonTradingPostLabel]', icon: 'icon_menu_shop', action: () => navigate('/shop'), showBadge: false },
        { key: 'present', labelKey: '[MyPageMenuButtonPresentBoxLabel]', icon: 'icon_menu_present', action: () => setPresentBoxOpen(true), showBadge: (userData?.presentCount ?? 0) > 0 },
        { key: 'news', labelKey: '[MyPageMenuButtonNewsLabel]', icon: 'icon_menu_news', action: () => setNoticeOpen(true), showBadge: (mypageData?.unreadIndividualNotificationIdList?.length ?? 0) > 0 },
        { key: 'friend', labelKey: '[MyPageMenuButtonFriendLabel]', icon: 'icon_menu_friend', action: () => navigate('/friends'), showBadge: mypageData?.existNewFriendPointTransfer ?? false },
        { key: 'mission', labelKey: '[MyPageMenuButtonMissionLabel]', icon: 'icon_menu_mission', action: () => navigate('/missions'), showBadge: mypageData?.existNotReceivedMissionReward ?? false },
    ];

    const currentAccount = accounts.find((account) => account.userId === currentAccountId);

    const dialogs = (
        <>
            <MonthlyLoginBonusDialog open={monthlyLoginBonusOpen} onOpenChange={setMonthlyLoginBonusOpen} />
            <LimitedLoginBonusDialog open={limitedLoginBonusOpen} onOpenChange={setLimitedLoginBonusOpen} limitedLoginBonusId={limitedLoginBonusId} />
            <NoticeDialog open={noticeOpen} onOpenChange={setNoticeOpen} />
            <BookSortDialog open={bookSortOpen} onOpenChange={setBookSortOpen} />
            <LeaderboardDialog open={leaderboardOpen} onOpenChange={setLeaderboardOpen} />
            <PresentBoxDialog open={presentBoxOpen} onOpenChange={setPresentBoxOpen} />
            <EventPortalDialog
                open={eventPortalOpen}
                onOpenChange={setEventPortalOpen}
                transferSpotType={eventPortalSpot}
                onOpenBookSort={() => setBookSortOpen(true)}
                onOpenMonthlyLoginBonus={() => setMonthlyLoginBonusOpen(true)}
            />
            <WeeklyTopicsDialog open={weeklyTopicsOpen} onOpenChange={setWeeklyTopicsOpen} />
        </>
    );

    if (isLoading) {
        return (
            <div className="paper-pane flex h-[360px] flex-col items-center justify-center gap-2 rounded-[4px] text-muted-foreground">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                <span className="text-sm">{t('COMMON_LOADING')}</span>
            </div>
        );
    }

    // 数据没回来时不再渲染一整页看起来真实的零
    if (loadError || !userData) {
        return (
            <div className="mx-auto max-w-2xl">
                <div className="paper-pane rounded-[4px] p-8 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-destructive/40 bg-destructive/10 text-destructive">
                        <AlertTriangle className="h-6 w-6" />
                    </div>
                    <h1 className="mt-4 font-display text-2xl font-semibold text-foreground">{t('DASHBOARD_LOAD_ERROR_TITLE')}</h1>
                    <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">{t('DASHBOARD_LOAD_ERROR_DESC')}</p>
                    <Button className="mt-5" onClick={() => setRetryTick((n) => n + 1)}>
                        <RotateCcw className="mr-2 h-4 w-4" />
                        {t('DASHBOARD_RETRY')}
                    </Button>
                </div>
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-[1400px] space-y-4">
            {appUpdate?.updateAvailable && (
                <Alert className="paper-pane rounded-[4px] border-gold/60 bg-card">
                    <Github className="h-4 w-4" />
                    <AlertTitle>
                        {t('APP_UPDATE_AVAILABLE', [appUpdate.currentVersion, appUpdate.latestTag ?? appUpdate.latestVersion ?? ''])}
                    </AlertTitle>
                    <AlertDescription className="space-y-2">
                        <Button variant="outline" size="sm" className="gap-1" asChild>
                            <a href={appUpdate.htmlUrl ?? 'https://github.com/moonheart/mementomori-helper/releases'} target="_blank" rel="noreferrer">
                                <Github className="h-4 w-4" />
                                mementomori-helper
                            </a>
                        </Button>
                        {appUpdate.body && (
                            <div className="max-h-64 whitespace-pre-wrap overflow-y-auto">{appUpdate.body}</div>
                        )}
                    </AlertDescription>
                </Alert>
            )}

            {/* 今天还剩什么：页面第一眼就回答这个问题 */}
            <section className="flex flex-col gap-3 border-b border-border pb-3.5 md:flex-row md:items-end md:justify-between">
                <div className="min-w-0">
                    <h1 className="font-display text-[32px] font-bold leading-tight tracking-[0.01em] text-foreground md:text-[36px]">
                        {t('DASHBOARD_TODAY_TITLE')}
                    </h1>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
                        <span className={cn('font-semibold', remainingCount > 0 ? 'text-primary' : 'text-[#2e6b4a] dark:text-[#8fd0aa]')}>
                            {remainingCount > 0
                                ? t('DASHBOARD_TODAY_SUMMARY', [remainingCount, doneCount, totalCount])
                                : t('DASHBOARD_TODAY_ALL_DONE')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{t('DASHBOARD_RESET_NOTE')}</span>
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-1.5" aria-hidden="true">
                        {flatItems.map((item) => (
                            <span
                                key={item.key}
                                title={item.name}
                                className="h-3 w-3 rounded-full border-[1.5px]"
                                style={item.done
                                    ? { backgroundColor: item.accent, borderColor: item.accent, boxShadow: `0 0 6px ${item.accent}55` }
                                    : { borderColor: item.accent }}
                            />
                        ))}
                    </div>
                </div>
                {currentAccount && (
                    <p className="shrink-0 text-xs text-muted-foreground">
                        {currentAccount.name} · {t('[TitleWarningListWorld]')} {currentAccount.currentWorldId}
                    </p>
                )}
            </section>

            {/* 书签：列出今天还没做的项目 */}
            <section aria-label={t('DASHBOARD_TODAY_RIBBON', [remainingCount])} className="bookmark-ribbon rounded-[4px] px-4 py-2.5 md:px-5">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <b className="whitespace-nowrap font-display text-sm font-semibold">
                        {remainingCount > 0 ? t('DASHBOARD_TODAY_RIBBON', [remainingCount]) : t('DASHBOARD_TODAY_ALL_DONE')}
                    </b>
                    {remainingCount > 0 ? (
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-[#f4d9c4]">
                            {remainingItems.slice(0, 8).map((item) => (
                                <button
                                    key={item.key}
                                    type="button"
                                    onClick={() => navigate(item.link)}
                                    className="border-b border-[#fbefd9]/45 pb-px text-left text-[#fbefd9] hover:border-[#fbefd9]"
                                >
                                    {item.name} {item.current}/{item.max}
                                </button>
                            ))}
                            {remainingItems.length > 8 && <span>+{remainingItems.length - 8}</span>}
                        </div>
                    ) : (
                        <span className="flex-1 text-[12.5px] text-[#f4d9c4]">{t('DASHBOARD_TODAY_ALL_DONE_DESC')}</span>
                    )}
                    <a href="#today-ledger" className="ml-auto whitespace-nowrap border-b border-[#fbefd9]/60 text-xs text-[#fbefd9]">
                        {t('DASHBOARD_DAILY_CHECKLIST_TITLE')}
                    </a>
                </div>
            </section>

            {/* 只放此刻可行动的提醒；没有提醒时不占位置 */}
            {alerts.length > 0 && (
                <section className="space-y-2" aria-label={t('DASHBOARD_TODAY_TITLE')}>
                    {alerts.map((alert, idx) => {
                        const AlertIcon = alert.type === 'warning' ? AlertTriangle : alert.type === 'success' ? CheckCircle2 : Info;
                        return (
                            <div
                                key={idx}
                                className={cn(
                                    'flex items-start gap-2 rounded-[4px] border px-3.5 py-2.5 text-[12.5px] leading-relaxed',
                                    alert.type === 'warning' && 'border-[#a3732a]/45 bg-[#a3732a]/10 text-[#6c4a11] dark:text-[#e7be7c]',
                                    alert.type === 'info' && 'border-[#2f5f8a]/35 bg-[#2f5f8a]/10 text-[#23496c] dark:text-[#9ec4e8]',
                                    alert.type === 'success' && 'border-[#2e6b4a]/40 bg-[#2e6b4a]/10 text-[#235338] dark:text-[#95d3ae]'
                                )}
                            >
                                <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
                                <span className="min-w-0 flex-1">{alert.message}</span>
                                {alert.link && (
                                    <button
                                        type="button"
                                        onClick={() => navigate(alert.link as string)}
                                        className="shrink-0 rounded-[3px] border border-current/25 px-2 py-0.5 text-[11.5px] hover:bg-current/10"
                                    >
                                        {t('[TutorialDescriptionBanner61Text6]')}
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </section>
            )}

            {/* 今日清单：宽屏 3 列排开，把 6 个分类铺满整行 */}
            <section id="today-ledger" className="paper-pane scroll-mt-4 overflow-hidden rounded-[4px]">
                <header className="pane-head flex items-center justify-between gap-3 border-b px-4 py-3">
                    <h2 className="font-display text-base font-semibold text-foreground">{t('DASHBOARD_DAILY_CHECKLIST_TITLE')}</h2>
                    <span className="rounded-full border border-gold/50 bg-card/70 px-2.5 py-0.5 text-[11px] font-medium text-[#7d5a18] dark:text-gold">
                        {t('DASHBOARD_ITEMS_COMPLETED', [doneCount, totalCount])}
                    </span>
                </header>
                <div className="grid grid-cols-1 gap-px bg-border/60 md:grid-cols-2 xl:grid-cols-3">
                    {dailyChecklist.map((category) => {
                        const Icon = category.icon;
                        const accent = CATEGORY_ACCENT[category.id] ?? '#c9a24b';
                        const catItems = category.items.map((item, index) => ({
                            ...item,
                            key: `${category.id}-${index}`,
                            done: item.completed || (item.max > 0 && item.current >= item.max),
                        }));
                        const catDone = catItems.filter((item) => item.done).length;
                        return (
                            <div key={category.id} className="bg-card px-1 pb-1.5 pt-1">
                                <div className="flex items-center gap-2 px-3 pb-0.5 pt-2 text-[11px] font-medium tracking-[0.1em] text-muted-foreground">
                                    <Icon className="h-3.5 w-3.5" style={{ color: accent }} />
                                    <span>{category.category}</span>
                                    <span className="ml-auto tabular-nums">{catDone} / {catItems.length}</span>
                                </div>
                                <ul>
                                    {catItems.map((item) => (
                                        <li key={item.key} className="flex items-center gap-2.5 border-t border-dashed border-border/50 px-3 py-[6px] text-[13px] first:border-t-0">
                                            <span
                                                className={cn(
                                                    'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                                                    item.done ? 'border-transparent text-white' : 'border-border'
                                                )}
                                                style={item.done ? { backgroundColor: accent } : undefined}
                                                aria-hidden="true"
                                            >
                                                {item.done && <Check className="h-3 w-3" />}
                                            </span>
                                            <span className={cn('min-w-0 flex-1 truncate', item.done && 'text-muted-foreground line-through decoration-border')}>
                                                {item.name}
                                            </span>
                                            <span className="shrink-0 tabular-nums text-xs text-muted-foreground">{item.current} / {item.max}</span>
                                            {!item.done && (
                                                <button
                                                    type="button"
                                                    onClick={() => navigate(item.link)}
                                                    className="shrink-0 rounded-[3px] border border-border px-2 py-0.5 text-[11.5px] text-primary transition-colors hover:bg-accent"
                                                >
                                                    {t('[TutorialDescriptionBanner61Text6]')}
                                                </button>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        );
                    })}
                </div>
            </section>

            {/* 账号 / 资源 / 常用入口：宽屏并排三列 */}
            <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
                <section className="paper-pane overflow-hidden rounded-[4px]">
                    <header className="pane-head flex items-center justify-between border-b px-4 py-3">
                        <h2 className="font-display text-base font-semibold text-foreground">{t('HEADER_MY_ACCOUNT')}</h2>
                        <Link to="/accounts" className="text-[11.5px] text-primary underline-offset-2 hover:underline">
                            {t('NAV_SWITCH_ACCOUNT')}
                        </Link>
                    </header>
                    <ul>
                        {accounts.map((account) => {
                            const active = account.userId === currentAccountId;
                            return (
                                <li key={account.userId} className="border-b border-dashed border-border/70 last:border-0">
                                    <button
                                        type="button"
                                        onClick={() => { if (!active) setCurrentAccount(account.userId); }}
                                        className={cn(
                                            'flex w-full items-center gap-2.5 px-4 py-2.5 text-left transition-colors hover:bg-accent/60',
                                            active && 'bg-accent/35'
                                        )}
                                    >
                                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gold/45 bg-secondary font-display text-sm text-primary">
                                            {(account.name || '?').slice(0, 1).toUpperCase()}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[13px] font-medium text-foreground">{account.name}</span>
                                            <span className="block truncate text-[11px] text-muted-foreground">
                                                {t('[TitleWarningListWorld]')} {account.currentWorldId} · {account.isLoggedIn ? t('[Online]') : t('ACCOUNT_OFFLINE')}
                                                {active ? ` · ${t('ACCOUNT_CURRENT')}` : ''}
                                            </span>
                                        </span>
                                        {active && <Check className="h-4 w-4 shrink-0 text-primary" />}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </section>

                <section className="paper-pane overflow-hidden rounded-[4px]">
                    <header className="pane-head flex items-center justify-between border-b px-4 py-3">
                        <h2 className="font-display text-base font-semibold text-foreground">{t('DASHBOARD_RESOURCES')}</h2>
                        <span className="text-[11px] text-muted-foreground">{currentAccount?.name}</span>
                    </header>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 sm:grid-cols-3">
                        {resourcesReal.map((resource) => (
                            <div key={resource.name} className="min-w-0">
                                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                    {resource.icon}
                                    <span className="truncate">{resource.name}</span>
                                </div>
                                <div className="mt-1 truncate font-display text-[17px] font-semibold tabular-nums text-foreground">
                                    {resource.current.toLocaleString()}
                                </div>
                                {resource.name === t('[ItemName4]') && (
                                    <div className="mt-0.5 flex flex-wrap gap-x-2 text-[10px] text-muted-foreground">
                                        <span>{t('[ShopProductFreeLabel]')}: {resource.free?.toLocaleString()}</span>
                                        <span>{t('[CommonCurrencyPaidLabel]')}: {resource.paid?.toLocaleString()}</span>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </section>

                <section className="paper-pane overflow-hidden rounded-[4px] md:col-span-2 xl:col-span-1">
                    <header className="pane-head flex items-center justify-between gap-2 border-b px-4 py-3">
                        <h2 className="shrink-0 font-display text-base font-semibold text-foreground">{t('DASHBOARD_SHORTCUTS')}</h2>
                        {visibleBadges.length > 0 && (
                            <div className="flex flex-wrap justify-end gap-1.5">
                                {visibleBadges.map((badge) => {
                                    const Icon = badge.icon;
                                    return (
                                        <span key={badge.id} className="inline-flex items-center gap-1 rounded-[3px] border border-border bg-card px-1.5 py-0.5 text-[10.5px] text-muted-foreground">
                                            <Icon className="h-3 w-3 text-primary" />
                                            {badge.label}
                                        </span>
                                    );
                                })}
                            </div>
                        )}
                    </header>
                    <div className="flex flex-wrap gap-1 p-3">
                        {mypageIconInfos.map((info) => {
                            const clickable = isClickableIcon(info);
                            const label = t(info.iconNameKey);
                            return (
                                <button
                                    key={`mypage-${info.id}`}
                                    type="button"
                                    onClick={() => clickable && handleMypageIconClick(info)}
                                    disabled={!clickable}
                                    title={label}
                                    aria-label={label}
                                    className={cn(
                                        'group flex w-[68px] flex-col items-center gap-1 rounded-[4px] p-1.5 text-center transition-colors',
                                        clickable ? 'cursor-pointer hover:bg-accent focus-visible:bg-accent' : 'cursor-default'
                                    )}
                                >
                                    <span className="relative block h-11 w-11">
                                        <img
                                            src={AssetManager.myPage.getUrl(info.imageId)}
                                            alt=""
                                            className="h-full w-full object-contain drop-shadow-sm transition-transform group-hover:scale-[1.04]"
                                        />
                                        {info.isDisplayBadge && (
                                            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-card bg-primary" />
                                        )}
                                    </span>
                                    <span className="w-full truncate text-[11px] leading-tight text-foreground/80" dangerouslySetInnerHTML={{ __html: label }} />
                                </button>
                            );
                        })}
                        {quickMenuItems.map((item) => {
                            const label = t(item.labelKey);
                            return (
                                <button
                                    key={`quick-${item.key}`}
                                    type="button"
                                    onClick={item.action}
                                    title={label}
                                    aria-label={label}
                                    className="group flex w-[68px] flex-col items-center gap-1 rounded-[4px] p-1.5 text-center transition-colors hover:bg-accent focus-visible:bg-accent"
                                >
                                    <span className="relative block h-11 w-11">
                                        <img
                                            src={OrtegaAtlasManager.getSprite(item.icon)}
                                            alt=""
                                            className="h-full w-full object-contain drop-shadow-sm transition-transform group-hover:scale-[1.04]"
                                        />
                                        {item.showBadge && (
                                            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-card bg-primary" />
                                        )}
                                    </span>
                                    <span className="w-full truncate text-[11px] leading-tight text-foreground/80">{label}</span>
                                </button>
                            );
                        })}
                    </div>
                </section>
            </div>

            {/* 活跃自动化任务：下次运行时间与手动触发 */}
            <ActiveTasksCard />

            {/* 自动成长报告降到清单之后 */}
            <section className="space-y-3 pt-1">
                <AutopilotOverview />
            </section>

            {dialogs}
        </div>
    );
}
