import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, Search, Users, Swords, Trophy, RefreshCw } from 'lucide-react';
import { ortegaApi } from '@/api/ortega-client';
import {
    GuildInfo,
    GuildRank,
    RecommendationGuildInfo,
    SearchGuildResultInfo,
} from '@/api/generated';
import { useToast } from '@/hooks/use-toast';
import { useLocalizationStore } from '@/store/localization-store';

interface GuildJoinPanelProps {
    onJoined: () => void;
}

export function GuildJoinPanel({ onJoined }: GuildJoinPanelProps) {
    const { t } = useLocalizationStore();
    const { toast } = useToast();
    const [loading, setLoading] = useState(true);
    const [applyingCount, setApplyingCount] = useState(0);
    const [recommendations, setRecommendations] = useState<RecommendationGuildInfo[]>([]);
    const [rankings, setRankings] = useState<GuildRank[]>([]);
    const [searchInput, setSearchInput] = useState('');
    const [searching, setSearching] = useState(false);
    const [searchResult, setSearchResult] = useState<SearchGuildResultInfo | null>(null);
    const [searchEmpty, setSearchEmpty] = useState(false);
    const [joiningId, setJoiningId] = useState<number | null>(null);

    const loadLists = useCallback(async () => {
        setLoading(true);
        try {
            const [recRes, rankRes] = await Promise.all([
                ortegaApi.guildInfo.getRecommendationGuildInfoList({}),
                ortegaApi.guild.getGuildRanking({}),
            ]);
            setRecommendations(recRes.recommendationGuildInfos ?? []);
            setRankings(rankRes.guildRankList ?? []);
            setApplyingCount(recRes.guildApplyingCount ?? rankRes.guildApplyingCount ?? 0);
        } catch (err) {
            console.error('Failed to load guild lists:', err);
            toast({ variant: 'destructive', title: t('GUILD_JOIN_LOAD_FAILED') });
        } finally {
            setLoading(false);
        }
    }, [toast, t]);

    useEffect(() => {
        loadLists();
    }, [loadLists]);

    const handleSearch = async () => {
        const guildId = Number(searchInput.trim());
        if (!guildId || Number.isNaN(guildId)) {
            toast({ variant: 'destructive', title: t('GUILD_JOIN_INVALID_ID') });
            return;
        }
        setSearching(true);
        setSearchEmpty(false);
        setSearchResult(null);
        try {
            const res = await ortegaApi.guild.searchGuildId({ guildId });
            setApplyingCount(res.guildApplyingCount ?? applyingCount);
            if (res.searchResult?.guildInfo) {
                setSearchResult(res.searchResult);
            } else {
                setSearchEmpty(true);
            }
        } catch (err) {
            console.error('Failed to search guild:', err);
            toast({ variant: 'destructive', title: t('GUILD_JOIN_SEARCH_FAILED') });
        } finally {
            setSearching(false);
        }
    };

    const handleJoin = async (guildId: number) => {
        setJoiningId(guildId);
        try {
            const res = await ortegaApi.guild.joinGuild({ guildId });
            if (res?.guildSyncData?.guildInfo?.guildId) {
                toast({ title: t('GUILD_JOIN_SUCCESS') });
                onJoined();
                return;
            }
            toast({ title: t('GUILD_JOIN_APPLIED') });
            await loadLists();
            if (searchResult?.guildInfo.guildId === guildId) {
                setSearchResult({ ...searchResult, isApplying: true });
            }
        } catch (err) {
            console.error('Failed to join guild:', err);
            toast({ variant: 'destructive', title: t('GUILD_JOIN_FAILED') });
        } finally {
            setJoiningId(null);
        }
    };

    const renderGuildRow = (
        info: GuildInfo,
        isApplying: boolean,
        extra?: { rank?: number; battlePower?: number }
    ) => (
        <div
            key={`${info.guildId}-${extra?.rank ?? 'r'}`}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border bg-card p-3.5"
        >
            <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                    {extra?.rank !== undefined && (
                        <Badge variant="secondary" className="tabular-nums">
                            #{extra.rank}
                        </Badge>
                    )}
                    <span className="font-semibold text-sm truncate">
                        {info.guildOverView?.guildName || t('GUILD_JOIN_FALLBACK_NAME', [info.guildId])}
                    </span>
                    <Badge variant="outline" className="text-[11px]">
                        Lv.{info.guildLevel}
                    </Badge>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Users className="h-3 w-3" />
                        {info.guildMemberCount}/50
                    </span>
                    {extra?.battlePower !== undefined && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                            <Swords className="h-3 w-3" />
                            {extra.battlePower.toLocaleString()}
                        </span>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <span>ID: {info.guildId}</span>
                    {info.leaderPlayerInfo?.playerName && (
                        <span>{t('GUILD_JOIN_LEADER', [info.leaderPlayerInfo.playerName])}</span>
                    )}
                </div>
                {info.guildOverView?.guildDescription && (
                    <p className="text-xs text-muted-foreground line-clamp-2">
                        {info.guildOverView.guildDescription}
                    </p>
                )}
            </div>
            <div className="shrink-0">
                {isApplying ? (
                    <Badge variant="outline" className="text-amber-600">
                        {t('GUILD_JOIN_STATUS_APPLIED')}
                    </Badge>
                ) : (
                    <Button
                        size="sm"
                        disabled={joiningId !== null}
                        onClick={() => handleJoin(info.guildId)}
                    >
                        {joiningId === info.guildId && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                        {info.guildOverView?.isFreeJoin === false
                            ? t('GUILD_JOIN_BTN_APPLY')
                            : t('GUILD_JOIN_BTN_JOIN')}
                    </Button>
                )}
            </div>
        </div>
    );

    return (
        <div className="space-y-4">
            <Card>
                <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <CardTitle className="text-lg">{t('GUILD_JOIN_NOT_JOINED')}</CardTitle>
                        <div className="flex items-center gap-2">
                            {applyingCount > 0 && (
                                <Badge variant="secondary">
                                    {t('GUILD_JOIN_STATUS_APPLIED_COUNT', [applyingCount])}
                                </Badge>
                            )}
                            <Button variant="ghost" size="icon" onClick={loadLists} disabled={loading}>
                                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                            </Button>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="space-y-3">
                    <div className="flex gap-2">
                        <Input
                            placeholder={t('GUILD_JOIN_SEARCH_PLACEHOLDER')}
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                        />
                        <Button onClick={handleSearch} disabled={searching}>
                            {searching ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Search className="mr-1 h-4 w-4" />}
                            {t('GUILD_JOIN_BTN_SEARCH')}
                        </Button>
                    </div>
                    {searchResult && renderGuildRow(searchResult.guildInfo, searchResult.isApplying)}
                    {searchEmpty && (
                        <div className="text-sm text-muted-foreground">{t('GUILD_JOIN_SEARCH_EMPTY')}</div>
                    )}
                </CardContent>
            </Card>

            <Tabs defaultValue="recommend">
                <TabsList>
                    <TabsTrigger value="recommend">{t('GUILD_JOIN_TAB_RECOMMEND')}</TabsTrigger>
                    <TabsTrigger value="ranking" className="gap-1">
                        <Trophy className="h-3.5 w-3.5" />
                        {t('GUILD_JOIN_TAB_RANKING')}
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="recommend" className="space-y-2.5 pt-2">
                    {loading ? (
                        <div className="flex justify-center py-10">
                            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                    ) : recommendations.length === 0 ? (
                        <div className="py-8 text-center text-sm text-muted-foreground">
                            {t('GUILD_JOIN_EMPTY_RECOMMEND')}
                        </div>
                    ) : (
                        recommendations.map((rec) => renderGuildRow(rec.guildInfo, rec.isApplying))
                    )}
                </TabsContent>

                <TabsContent value="ranking" className="space-y-2.5 pt-2">
                    {loading ? (
                        <div className="flex justify-center py-10">
                            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                    ) : rankings.length === 0 ? (
                        <div className="py-8 text-center text-sm text-muted-foreground">
                            {t('GUILD_JOIN_EMPTY_RANKING')}
                        </div>
                    ) : (
                        rankings.map((rank) =>
                            renderGuildRow(rank.guildInfo, rank.isApplying, {
                                rank: rank.rank,
                                battlePower: rank.battlePower,
                            })
                        )
                    )}
                </TabsContent>
            </Tabs>
        </div>
    );
}
