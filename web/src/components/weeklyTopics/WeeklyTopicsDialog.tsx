import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Loader2, Swords, CalendarClock, Gift, ShoppingBag, Trophy, Flame } from 'lucide-react';
import { ortegaApi } from '@/api/ortega-client';
import {
    BossBattleEnemyMB,
    CharacterMB,
    ElementType,
    QuestMB,
    TradeShopItem,
    WeeklyTopicsCharacterUsageRankingData,
    WeeklyTopicsGetWeeklyTopicsCharacterRankingResponse,
    WeeklyTopicsGetWeeklyTopicsInfoResponse,
    WeeklyTopicsPvpData,
} from '@/api/generated';
import { useMasterTable } from '@/hooks/useMasterData';
import { useItemName } from '@/hooks/useItemName';
import { useLocalizationStore } from '@/store/localization-store';
import { useToast } from '@/hooks/use-toast';
import { CharacterWideFrame } from '@/components/character/CharacterWideFrame';
import { CharacterIcon } from '@/components/character/CharacterIcon';
import { CharacterRarityFlags } from '@/api/generated';

interface WeeklyTopicsDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

const ELEMENT_KEYS: Record<number, string> = {
    [ElementType.Blue]: '[ElementTypeBlue]',
    [ElementType.Red]: '[ElementTypeRed]',
    [ElementType.Green]: '[ElementTypeGreen]',
    [ElementType.Yellow]: '[ElementTypeYellow]',
    [ElementType.Light]: '[ElementTypeLight]',
    [ElementType.Dark]: '[ElementTypeDark]',
};

const ELEMENT_BADGE_CLASS: Record<number, string> = {
    [ElementType.Blue]: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
    [ElementType.Red]: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
    [ElementType.Green]: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    [ElementType.Yellow]: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    [ElementType.Light]: 'bg-slate-200/70 text-slate-800 dark:bg-slate-700 dark:text-slate-100 border-slate-400/40',
    [ElementType.Dark]: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
};

function formatCountdown(
    targetMs: number,
    nowMs: number,
    t: (key: string, params?: unknown[]) => string
): string | null {
    if (!targetMs || targetMs <= nowMs) return null;
    const totalSec = Math.floor((targetMs - nowMs) / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return t('EVENT_COUNTDOWN_DAYS', [days, pad(hours), pad(minutes), pad(seconds)]);
}

function formatPower(n: number): string {
    return n.toLocaleString();
}

export function WeeklyTopicsDialog({ open, onOpenChange }: WeeklyTopicsDialogProps) {
    const { t } = useLocalizationStore();
    const { toast } = useToast();
    const { getItemName } = useItemName();
    const { data: characterTable } = useMasterTable<CharacterMB>('CharacterTable');
    const { data: bossEnemyTable } = useMasterTable<BossBattleEnemyMB>('BossBattleEnemyTable');
    const { data: questTable } = useMasterTable<QuestMB>('QuestTable');

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [data, setData] = useState<WeeklyTopicsGetWeeklyTopicsInfoResponse | null>(null);
    const [buyingId, setBuyingId] = useState<number | null>(null);
    const [nowMs, setNowMs] = useState(() => Date.now());
    const [rankingElement, setRankingElement] = useState<ElementType | null>(null);
    const [rankingLoading, setRankingLoading] = useState(false);
    const [rankingData, setRankingData] = useState<WeeklyTopicsGetWeeklyTopicsCharacterRankingResponse | null>(null);

    const openElementRanking = async (elementType: ElementType) => {
        setRankingElement(elementType);
        setRankingLoading(true);
        setRankingData(null);
        try {
            const resp = await ortegaApi.weeklyTopics.getWeeklyTopicsCharacterRanking({ elementType });
            setRankingData(resp);
        } catch (err) {
            console.error('Failed to fetch character ranking:', err);
            toast({ title: t('WT_RANKING_FETCH_FAILED'), variant: 'destructive' });
        } finally {
            setRankingLoading(false);
        }
    };

    const fetchInfo = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const resp = await ortegaApi.weeklyTopics.getWeeklyTopicsInfo({});
            setData(resp);
        } catch (err) {
            console.error('Failed to fetch weekly topics:', err);
            setError(t('WT_FETCH_FAILED'));
        } finally {
            setLoading(false);
        }
    }, [t]);

    useEffect(() => {
        if (!open) return;
        fetchInfo();
    }, [open, fetchInfo]);

    useEffect(() => {
        if (!open) return;
        const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [open]);

    const charMap = useMemo(() => {
        const m = new Map<number, CharacterMB>();
        if (characterTable) {
            for (const c of characterTable) m.set(c.id, c);
        }
        return m;
    }, [characterTable]);

    const bossEnemyMap = useMemo(() => {
        const m = new Map<number, BossBattleEnemyMB>();
        if (bossEnemyTable) {
            for (const e of bossEnemyTable) m.set(e.id, e);
        }
        return m;
    }, [bossEnemyTable]);

    const questMap = useMemo(() => {
        const m = new Map<number, QuestMB>();
        if (questTable) {
            for (const q of questTable) m.set(q.id, q);
        }
        return m;
    }, [questTable]);

    const getCharName = useCallback(
        (charId: number) => {
            const c = charMap.get(charId);
            return c?.nameKey ? t(c.nameKey) : `#${charId}`;
        },
        [charMap, t]
    );

    const handleBuyShopItem = async (item: TradeShopItem) => {
        const tabId = Math.floor(item.tradeShopItemId / 10000);
        setBuyingId(item.tradeShopItemId);
        try {
            await ortegaApi.tradeShop.buyItem({
                tradeShopTabId: tabId,
                tradeShopItemInfos: [
                    {
                        tradeShopItemId: item.tradeShopItemId,
                        dedicatedItemId: item.dedicatedItemId || 0,
                        tradeCount: 1,
                    },
                ],
                tradeShopSphereId: 0,
                tradeSphereCount: 0,
            });
            toast({
                title: item.consumeItem1 ? t('WT_BUY_SUCCESS') : t('WT_CLAIM_SUCCESS'),
                description: item.giveItem
                    ? `${getItemName(item.giveItem.itemType, item.giveItem.itemId)} ×${item.giveItem.itemCount.toLocaleString()}`
                    : undefined,
            });
            await fetchInfo();
        } catch (err) {
            console.error('Failed to buy weekly topics shop item:', err);
            toast({ title: t('WT_ACTION_FAILED'), variant: 'destructive' });
        } finally {
            setBuyingId(null);
        }
    };

    const renderUsageList = (title: string, list: WeeklyTopicsCharacterUsageRankingData[] | undefined) => {
        if (!list?.length) return null;
        return (
            <div className="space-y-1.5">
                <div className="rounded bg-gradient-to-r from-muted to-transparent px-2 py-0.5 text-xs font-medium text-muted-foreground">
                    {title}
                </div>
                <div className="space-y-0.5">
                    {list.map((u) => {
                        const c = charMap.get(u.characterId);
                        return (
                            <div
                                key={`${title}-${u.rank}-${u.characterId}`}
                                className="flex items-center justify-between gap-2 rounded-md border bg-card px-2 py-1 text-sm"
                            >
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className="w-4 shrink-0 text-xs font-semibold text-muted-foreground tabular-nums">
                                        {u.rank}
                                    </span>
                                    <CharacterIcon
                                        size={34}
                                        hideLevel
                                        userCharacterInfo={{
                                            characterId: u.characterId,
                                            guid: '',
                                            level: 0,
                                            subLevel: 0,
                                            exp: 0,
                                            rarityFlags: c?.rarityFlags ?? CharacterRarityFlags.SR,
                                            playerId: 0,
                                            isLocked: false,
                                        }}
                                    />
                                    <span className="truncate font-medium">{getCharName(u.characterId)}</span>
                                </div>
                                <span className="shrink-0 text-xs font-semibold tabular-nums">
                                    {u.usageRate.toFixed(1)}%
                                </span>
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    };

    const renderPvpSection = (pvp: WeeklyTopicsPvpData | undefined) => {
        if (!pvp) {
            return <div className="py-6 text-center text-sm text-muted-foreground">{t('WT_NO_DATA')}</div>;
        }
        return (
            <div className="grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-4">
                <div className="space-y-4">
                    {pvp.winContinueCountRankingList?.length > 0 && (
                        <div className="space-y-1.5">
                            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                                <Flame className="h-3.5 w-3.5 text-orange-500" />
                                <span>{t('WT_WIN_STREAK_RECORDS')}</span>
                            </div>
                            <div className="space-y-1">
                                {pvp.winContinueCountRankingList.map((w) => (
                                    <div
                                        key={`${w.rank}-${w.playerId}`}
                                        className="flex items-center justify-between rounded-md border bg-card px-2.5 py-1.5 text-sm"
                                    >
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span className="w-4 text-xs font-semibold text-muted-foreground tabular-nums">
                                                {w.rank}
                                            </span>
                                            <span className="truncate">{w.playerName}</span>
                                        </div>
                                        <span className="shrink-0 text-xs font-medium text-orange-600 dark:text-orange-400">
                                            {t('WT_WIN_STREAK', [w.winContinueCount])}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                    {renderUsageList(t('WT_TOP30_USAGE'), pvp.rankerCharacterUsageRankingList)}
                    {renderUsageList(t('WT_TOTAL_USAGE'), pvp.totalCharacterUsageRankingList)}
                </div>

                <div className="space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                        <Trophy className="h-3.5 w-3.5 text-amber-500" />
                        <span>{t('WT_HIGHLIGHTS')}</span>
                    </div>
                    {pvp.highlightPvpBattleDataList?.length ? (
                        pvp.highlightPvpBattleDataList.map((b, i) => {
                            const atkChars = b.attackerInfo?.userCharacterInfoList ?? [];
                            const defChars = b.defenderInfo?.userCharacterInfoList ?? [];
                            return (
                                <div key={b.battleToken || i} className="rounded-lg border bg-card p-3 space-y-2.5">
                                    {b.endTurnCount > 0 && (
                                        <div className="rounded bg-gradient-to-r from-muted to-transparent px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                            {t('WT_BATTLE_TURNS', [b.endTurnCount])}
                                        </div>
                                    )}
                                    <div className="grid grid-cols-1 xl:grid-cols-[1fr_auto_1fr] items-center gap-3">
                                        {/* Attacker */}
                                        <div className="space-y-2 min-w-0">
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-muted-foreground/40 bg-muted/60 text-sm font-bold tabular-nums">
                                                    {b.attackerInfo?.currentRank ?? '-'}
                                                </span>
                                                <div className="min-w-0 flex-1">
                                                    <div className="truncate text-sm font-semibold">
                                                        {b.attackerInfo?.playerInfo?.playerName}
                                                    </div>
                                                    <div className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                                                        <Swords className="h-3 w-3 shrink-0" />
                                                        <span>{formatPower(b.attackerInfo?.playerInfo?.battlePower ?? 0)}</span>
                                                    </div>
                                                </div>
                                            </div>
                                            {atkChars.length > 0 && (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {atkChars.slice(0, 5).map((ch, ci) => (
                                                        <CharacterIcon
                                                            key={`${ch.characterId}-${ci}`}
                                                            size={46}
                                                            userCharacterInfo={ch}
                                                        />
                                                    ))}
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex justify-center">
                                            <span className="text-sm font-bold tracking-wide text-muted-foreground">
                                                VS
                                            </span>
                                        </div>

                                        {/* Defender */}
                                        <div className="space-y-2 min-w-0">
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-muted-foreground/40 bg-muted/60 text-sm font-bold tabular-nums">
                                                    {b.defenderInfo?.currentRank ?? '-'}
                                                </span>
                                                <div className="min-w-0 flex-1">
                                                    <div className="truncate text-sm font-semibold">
                                                        {b.defenderInfo?.playerInfo?.playerName}
                                                    </div>
                                                    <div className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                                                        <Swords className="h-3 w-3 shrink-0" />
                                                        <span>{formatPower(b.defenderInfo?.playerInfo?.battlePower ?? 0)}</span>
                                                    </div>
                                                </div>
                                            </div>
                                            {defChars.length > 0 && (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {defChars.slice(0, 5).map((ch, ci) => (
                                                        <CharacterIcon
                                                            key={`${ch.characterId}-${ci}`}
                                                            size={46}
                                                            userCharacterInfo={ch}
                                                        />
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    ) : (
                        <div className="py-6 text-center text-sm text-muted-foreground">{t('WT_NO_HIGHLIGHTS')}</div>
                    )}
                </div>
            </div>
        );
    };

    const shopItems = data?.shopData?.tradeShopItemList ?? [];
    const shopCountdown = data?.shopData?.expirationTimeStamp
        ? formatCountdown(data.shopData.expirationTimeStamp, nowMs, t)
        : null;
    const chapterEntries = Object.entries(data?.bossBattleData?.reachChapterCount ?? {})
        .map(([ch, cnt]) => ({ chapter: Number(ch), count: cnt }))
        .sort((a, b) => b.chapter - a.chapter);

    return (
        <>
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[1040px] max-h-[85vh] flex flex-col">
                <DialogHeader className="shrink-0">
                    <DialogTitle>{t('[MyPageButtonWeeklyTopicsLabel]') || t('WT_TITLE')}</DialogTitle>
                </DialogHeader>

                {loading && !data ? (
                    <div className="flex items-center justify-center py-16">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                ) : error ? (
                    <div className="py-10 text-center text-sm text-destructive">{error}</div>
                ) : (
                    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overflow-x-hidden px-1 pr-2">
                        {/* 1. 各属性角色培育（天光/幽冥 2列横向 + 忧蓝/业红/苍翠/流金 4列纵向） */}
                        {data?.topCharacterDataList?.length ? (
                            <section className="space-y-3">
                                <h3 className="rounded bg-gradient-to-r from-muted to-transparent px-3 py-1 text-sm font-semibold">
                                    {t('WT_SECTION_TOP_CHARS')}
                                </h3>
                                {(() => {
                                    const list = data.topCharacterDataList;
                                    const findEl = (el: ElementType) => list.find((x) => x.elementType === el);
                                    const topRow = [ElementType.Light, ElementType.Dark]
                                        .map(findEl)
                                        .filter((x): x is NonNullable<typeof x> => !!x);
                                    const bottomRow = [ElementType.Blue, ElementType.Red, ElementType.Green, ElementType.Yellow]
                                        .map(findEl)
                                        .filter((x): x is NonNullable<typeof x> => !!x);
                                    const getElLabel = (el: ElementType) =>
                                        ELEMENT_KEYS[el] ? t(ELEMENT_KEYS[el]) : t('WT_ELEMENT_FALLBACK', [el]);

                                    return (
                                        <div className="space-y-4">
                                            {topRow.length > 0 && (
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                    {topRow.map((tc) => {
                                                        const c = charMap.get(tc.characterId);
                                                        return (
                                                            <button
                                                                key={tc.elementType}
                                                                type="button"
                                                                onClick={() => openElementRanking(tc.elementType)}
                                                                className="w-full text-left rounded-lg border bg-card/80 p-3 space-y-2 transition-colors hover:bg-accent/50 cursor-pointer"
                                                            >
                                                                <div className="text-xs font-medium text-muted-foreground border-b pb-1">
                                                                    {getElLabel(tc.elementType)}
                                                                </div>
                                                                <div className="flex items-center gap-3.5">
                                                                    <CharacterWideFrame
                                                                        characterId={tc.characterId}
                                                                        elementType={tc.elementType}
                                                                        rarityFlags={tc.rarityFlags}
                                                                        width={184}
                                                                        rankLabel="1st"
                                                                        alt={getCharName(tc.characterId)}
                                                                    />
                                                                    <div className="min-w-0 flex-1 space-y-1.5">
                                                                        {c?.name2Key && (
                                                                            <div className="truncate text-xs text-muted-foreground">
                                                                                [{t(c.name2Key)}]
                                                                            </div>
                                                                        )}
                                                                        <div className="truncate text-base font-bold">
                                                                            {getCharName(tc.characterId)}
                                                                        </div>
                                                                        <div className="flex items-center gap-1.5 border-b pb-1 text-sm font-semibold tabular-nums">
                                                                            <Swords className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                                                            <span>{formatPower(tc.battlePower)}</span>
                                                                        </div>
                                                                        <div className="truncate text-xs text-muted-foreground">
                                                                            {tc.playerName}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}

                                            {bottomRow.length > 0 && (
                                                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                                                    {bottomRow.map((tc) => (
                                                        <button
                                                            key={tc.elementType}
                                                            type="button"
                                                            onClick={() => openElementRanking(tc.elementType)}
                                                            className="w-full text-left rounded-lg border bg-card/80 p-3 space-y-2 transition-colors hover:bg-accent/50 cursor-pointer"
                                                        >
                                                            <div className="text-xs font-medium text-muted-foreground border-b pb-1">
                                                                {getElLabel(tc.elementType)}
                                                            </div>
                                                            <div className="flex justify-center">
                                                                <CharacterWideFrame
                                                                    characterId={tc.characterId}
                                                                    elementType={tc.elementType}
                                                                    rarityFlags={tc.rarityFlags}
                                                                    width={176}
                                                                    rankLabel="1st"
                                                                    alt={getCharName(tc.characterId)}
                                                                />
                                                            </div>
                                                            <div className="flex items-center gap-1.5 border-b pb-1 text-sm font-semibold tabular-nums">
                                                                <Swords className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                                                <span>{formatPower(tc.battlePower)}</span>
                                                            </div>
                                                            <div className="truncate text-xs text-muted-foreground">
                                                                {tc.playerName}
                                                            </div>
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}
                            </section>
                        ) : null}

                        {/* 2. 古竞技场 / 巅峰竞技场 */}
                        <section className="space-y-2.5">
                            <Tabs defaultValue="battleLeague" className="w-full">
                                <div className="flex items-center justify-between border-b pb-1.5">
                                    <h3 className="text-sm font-semibold">{t('WT_SECTION_ARENA')}</h3>
                                    <TabsList className="h-8">
                                        <TabsTrigger value="battleLeague" className="text-xs px-3 py-1">
                                            {t('WT_TAB_BATTLE_LEAGUE')}
                                        </TabsTrigger>
                                        <TabsTrigger value="legendLeague" className="text-xs px-3 py-1">
                                            {t('WT_TAB_LEGEND_LEAGUE')}
                                        </TabsTrigger>
                                    </TabsList>
                                </div>
                                <TabsContent value="battleLeague" className="pt-2">
                                    {renderPvpSection(data?.battleLeagueData)}
                                </TabsContent>
                                <TabsContent value="legendLeague" className="pt-2">
                                    {renderPvpSection(data?.legendLeagueData)}
                                </TabsContent>
                            </Tabs>
                        </section>

                        {/* 3. 主线冒险 */}
                        {data?.bossBattleData && (
                            <section className="space-y-2.5">
                                <h3 className="rounded bg-gradient-to-r from-muted to-transparent px-3 py-1 text-sm font-semibold">
                                    {t('WT_SECTION_MAIN_QUEST')}
                                </h3>
                                <div className="grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-4">
                                    <div className="space-y-4">
                                        {chapterEntries.length > 0 && (
                                            <div className="space-y-1.5">
                                                <div className="text-xs font-medium text-muted-foreground">
                                                    {t('WT_HIGH_CHAPTER_CLEAR')}
                                                </div>
                                                <div className="grid grid-cols-2 gap-1.5">
                                                    {chapterEntries.map((ce) => (
                                                        <div
                                                            key={ce.chapter}
                                                            className="flex items-center justify-between rounded-md border bg-card px-2.5 py-1 text-xs"
                                                        >
                                                            <span>{t('WT_CHAPTER', [ce.chapter])}</span>
                                                            <span className="font-semibold tabular-nums">
                                                                {t('WT_PEOPLE_COUNT', [ce.count])}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {renderUsageList(
                                            t('WT_FRONTLINE_USAGE'),
                                            data.bossBattleData.frontLineCharacterUsageRankingList
                                        )}
                                        {renderUsageList(
                                            t('WT_TOTAL_USAGE'),
                                            data.bossBattleData.totalCharacterUsageRankingList
                                        )}
                                    </div>

                                    <div className="space-y-2.5">
                                        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                                            <Trophy className="h-3.5 w-3.5 text-amber-500" />
                                            <span>{t('WT_HIGHLIGHTS')}</span>
                                        </div>
                                        {data.bossBattleData.highlightBossBattleDataList?.length ? (
                                            data.bossBattleData.highlightBossBattleDataList.map((b, i) => {
                                                const atkChars = b.attackerInfo?.userCharacterInfoList ?? [];
                                                const bosses = b.bossDisplayInfoList ?? [];
                                                const quest = questMap.get(b.questId);
                                                const stageLabel = quest?.memo || t('WT_STAGE_NUM', [b.questId]);
                                                const totalEnemyPower = bosses.reduce(
                                                    (sum, bs) => sum + (bossEnemyMap.get(bs.bossEnemyId)?.battlePower ?? 0),
                                                    0
                                                );
                                                return (
                                                    <div key={b.battleToken || i} className="rounded-lg border bg-card p-3 space-y-2.5">
                                                        <div className="rounded bg-gradient-to-r from-muted to-transparent px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                                            {stageLabel}
                                                        </div>
                                                        <div className="grid grid-cols-1 xl:grid-cols-[1fr_auto_1fr] items-center gap-3">
                                                            {/* Attacker */}
                                                            <div className="space-y-2 min-w-0">
                                                                <div className="min-w-0">
                                                                    <div className="truncate text-sm font-semibold">
                                                                        {b.attackerInfo?.playerInfo?.playerName}
                                                                    </div>
                                                                    <div className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                                                                        <Swords className="h-3 w-3 shrink-0" />
                                                                        <span>{formatPower(b.attackerInfo?.battlePower ?? b.attackerInfo?.playerInfo?.battlePower ?? 0)}</span>
                                                                    </div>
                                                                </div>
                                                                {atkChars.length > 0 && (
                                                                    <div className="flex flex-wrap gap-1.5">
                                                                        {atkChars.slice(0, 5).map((ch, ci) => (
                                                                            <CharacterIcon
                                                                                key={`${ch.characterId}-${ci}`}
                                                                                size={46}
                                                                                userCharacterInfo={ch}
                                                                            />
                                                                        ))}
                                                                    </div>
                                                                )}
                                                            </div>

                                                            <div className="flex justify-center">
                                                                <span className="text-sm font-bold tracking-wide text-muted-foreground">
                                                                    VS
                                                                </span>
                                                            </div>

                                                            {/* Stage / Bosses */}
                                                            <div className="space-y-2 min-w-0">
                                                                <div className="min-w-0">
                                                                    <div className="truncate text-sm font-semibold">
                                                                        {stageLabel}
                                                                    </div>
                                                                    <div className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                                                                        <Swords className="h-3 w-3 shrink-0" />
                                                                        <span>{formatPower(totalEnemyPower || quest?.baseBattlePower || 0)}</span>
                                                                    </div>
                                                                </div>
                                                                {bosses.length > 0 && (
                                                                    <div className="flex flex-wrap gap-1.5">
                                                                        {bosses.slice(0, 5).map((bs, bi) => {
                                                                            const enemy = bossEnemyMap.get(bs.bossEnemyId);
                                                                            const charId = enemy?.unitIconId ?? 0;
                                                                            return charId > 0 ? (
                                                                                <CharacterIcon
                                                                                    key={`${bs.bossEnemyId}-${bi}`}
                                                                                    size={46}
                                                                                    userCharacterInfo={{
                                                                                        characterId: charId,
                                                                                        guid: '',
                                                                                        level: enemy?.enemyRank ?? 0,
                                                                                        subLevel: 0,
                                                                                        exp: 0,
                                                                                        rarityFlags:
                                                                                            enemy?.characterRarityFlags ??
                                                                                            CharacterRarityFlags.LR,
                                                                                        playerId: 0,
                                                                                        isLocked: false,
                                                                                    }}
                                                                                />
                                                                            ) : (
                                                                                <Badge
                                                                                    key={`${bs.bossEnemyId}-${bi}`}
                                                                                    variant="outline"
                                                                                    className="font-normal"
                                                                                >
                                                                                    {bs.nameKey ? t(bs.nameKey) : `#${bs.bossEnemyId}`}
                                                                                </Badge>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })
                                        ) : (
                                            <div className="py-6 text-center text-sm text-muted-foreground">
                                                {t('WT_NO_HIGHLIGHTS')}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </section>
                        )}

                        {/* 4. 每周市集 */}
                        {shopItems.length > 0 && (
                            <section className="space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-1.5">
                                    <div className="flex items-center gap-1.5">
                                        <ShoppingBag className="h-4 w-4 text-muted-foreground" />
                                        <h3 className="text-sm font-semibold">{t('WT_SECTION_SHOP')}</h3>
                                    </div>
                                    {shopCountdown && (
                                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                            <CalendarClock className="h-3 w-3" />
                                            <span>{t('WT_SHOP_COUNTDOWN', [shopCountdown])}</span>
                                        </div>
                                    )}
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                                    {shopItems.map((item) => {
                                        const soldOut =
                                            item.limitTradeCount > 0 && item.tradeCount >= item.limitTradeCount;
                                        const isFree = !item.consumeItem1 || item.consumeItem1.itemCount <= 0;
                                        const remain = Math.max(0, item.limitTradeCount - item.tradeCount);
                                        return (
                                            <div
                                                key={item.tradeShopItemId}
                                                className={`flex flex-col justify-between gap-2 rounded-lg border p-3 text-center ${
                                                    soldOut ? 'bg-muted/40 opacity-65' : 'bg-card'
                                                }`}
                                            >
                                                <div className="space-y-1">
                                                    <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-md bg-muted/60">
                                                        <Gift className="h-4 w-4 text-amber-500" />
                                                    </div>
                                                    <div className="text-xs font-medium line-clamp-2 min-h-[2rem]">
                                                        {item.giveItem
                                                            ? `${getItemName(item.giveItem.itemType, item.giveItem.itemId)} ×${item.giveItem.itemCount.toLocaleString()}`
                                                            : '-'}
                                                    </div>
                                                    <div className="text-[11px] text-muted-foreground">
                                                        {t('WT_SHOP_LIMIT', [remain, item.limitTradeCount])}
                                                    </div>
                                                </div>

                                                {soldOut ? (
                                                    <Badge variant="outline" className="w-full justify-center">
                                                        SOLD OUT
                                                    </Badge>
                                                ) : (
                                                    <Button
                                                        size="sm"
                                                        variant={isFree ? 'default' : 'outline'}
                                                        disabled={buyingId !== null || item.disabled}
                                                        onClick={() => handleBuyShopItem(item)}
                                                        className="w-full h-7 text-xs"
                                                    >
                                                        {buyingId === item.tradeShopItemId ? (
                                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                        ) : isFree ? (
                                                            t('PANEL_MISSION_CLAIM')
                                                        ) : (
                                                            `${getItemName(item.consumeItem1.itemType, item.consumeItem1.itemId)} ${item.consumeItem1.itemCount.toLocaleString()}`
                                                        )}
                                                    </Button>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </section>
                        )}
                    </div>
                )}
            </DialogContent>
        </Dialog>

        <Dialog open={rankingElement !== null} onOpenChange={(v) => !v && setRankingElement(null)}>
            <DialogContent className="sm:max-w-[540px] max-h-[80vh] flex flex-col">
                <DialogHeader className="shrink-0">
                    <DialogTitle>
                        {rankingElement !== null
                            ? t('WT_ELEMENT_TOP20', [
                                  ELEMENT_KEYS[rankingElement]
                                      ? t(ELEMENT_KEYS[rankingElement])
                                      : t('WT_ELEMENT_FALLBACK', [rankingElement]),
                              ])
                            : t('WT_ELEMENT_RANKING')}
                    </DialogTitle>
                </DialogHeader>
                {rankingLoading ? (
                    <div className="flex items-center justify-center py-10">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                ) : (
                    <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
                        {(rankingData?.topRankingDataList ?? []).map((row) => (
                            <div
                                key={`${row.rank}-${row.playerInfo?.playerId}-${row.characterId}`}
                                className="flex items-center justify-between gap-3 rounded-md border bg-card px-3 py-2 text-sm"
                            >
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="w-6 shrink-0 text-xs font-semibold text-muted-foreground tabular-nums">
                                        #{row.rank}
                                    </span>
                                    <div className="min-w-0">
                                        <div className="truncate font-medium">{getCharName(row.characterId)}</div>
                                        <div className="truncate text-xs text-muted-foreground">
                                            {row.playerInfo?.playerName}
                                        </div>
                                    </div>
                                </div>
                                <span className="flex items-center gap-1 shrink-0 text-xs font-semibold tabular-nums">
                                    <Swords className="h-3 w-3" />
                                    {formatPower(row.characterDetailInfo?.battlePower ?? 0)}
                                </span>
                            </div>
                        ))}
                        {rankingData?.myRankingData && (
                            <div className="mt-2 flex items-center justify-between gap-3 rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-sm">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="w-6 shrink-0 text-xs font-semibold text-amber-600 tabular-nums">
                                        #{rankingData.myRankingData.rank}
                                    </span>
                                    <div className="min-w-0">
                                        <div className="truncate font-medium">
                                            {getCharName(rankingData.myRankingData.characterId)}
                                        </div>
                                        <div className="text-xs text-muted-foreground">{t('WT_MY_RANK')}</div>
                                    </div>
                                </div>
                                <span className="flex items-center gap-1 shrink-0 text-xs font-semibold tabular-nums">
                                    <Swords className="h-3 w-3" />
                                    {formatPower(rankingData.myRankingData.characterDetailInfo?.battlePower ?? 0)}
                                </span>
                            </div>
                        )}
                    </div>
                )}
            </DialogContent>
        </Dialog>
        </>
    );
}
