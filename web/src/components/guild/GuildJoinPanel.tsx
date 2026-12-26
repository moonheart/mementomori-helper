import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, Search, Users, Swords, Trophy, RefreshCw } from 'lucide-react';
import { rpcClient } from '@/api/rpc-client';
import { useToast } from '@/hooks/use-toast';

interface GuildOverViewDto {
    guildName: string;
    guildDescription: string;
    guildMemberLimit?: number;
    isRequireApproval?: boolean;
    requireBattlePower?: number;
}

interface GuildInfoDto {
    guildId: number;
    guildLevel: number;
    guildMemberCount: number;
    guildFame: number;
    guildOverView?: GuildOverViewDto | null;
    leaderPlayerInfo?: { playerName?: string } | null;
}

interface RecommendationGuildDto {
    guildInfo: GuildInfoDto;
    isApplying: boolean;
}

interface GuildRankDto {
    rank: number;
    battlePower: number;
    guildInfo: GuildInfoDto;
    isApplying: boolean;
}

interface SearchGuildResultDto {
    guildInfo: GuildInfoDto;
    isApplying: boolean;
    isRecruit: boolean;
}

interface GuildJoinPanelProps {
    onJoined: () => void;
}

export function GuildJoinPanel({ onJoined }: GuildJoinPanelProps) {
    const { toast } = useToast();
    const [loading, setLoading] = useState(true);
    const [applyingCount, setApplyingCount] = useState(0);
    const [recommendations, setRecommendations] = useState<RecommendationGuildDto[]>([]);
    const [rankings, setRankings] = useState<GuildRankDto[]>([]);
    const [searchInput, setSearchInput] = useState('');
    const [searching, setSearching] = useState(false);
    const [searchResult, setSearchResult] = useState<SearchGuildResultDto | null>(null);
    const [searchEmpty, setSearchEmpty] = useState(false);
    const [joiningId, setJoiningId] = useState<number | null>(null);

    const loadLists = useCallback(async () => {
        setLoading(true);
        try {
            const [recRes, rankRes] = await Promise.all([
                rpcClient.call<{
                    guildApplyingCount: number;
                    recommendationGuildInfos: RecommendationGuildDto[];
                }>('guildInfo/getRecommendationGuildInfoList', {}),
                rpcClient.call<{
                    guildApplyingCount: number;
                    guildRankList: GuildRankDto[];
                }>('guild/getGuildRanking', {}),
            ]);
            setRecommendations(recRes.recommendationGuildInfos ?? []);
            setRankings(rankRes.guildRankList ?? []);
            setApplyingCount(recRes.guildApplyingCount ?? rankRes.guildApplyingCount ?? 0);
        } catch (err) {
            console.error('Failed to load guild lists:', err);
            toast({ variant: 'destructive', title: '加载公会列表失败' });
        } finally {
            setLoading(false);
        }
    }, [toast]);

    useEffect(() => {
        loadLists();
    }, [loadLists]);

    const handleSearch = async () => {
        const guildId = Number(searchInput.trim());
        if (!guildId || Number.isNaN(guildId)) {
            toast({ variant: 'destructive', title: '请输入有效的公会 ID' });
            return;
        }
        setSearching(true);
        setSearchEmpty(false);
        setSearchResult(null);
        try {
            const res = await rpcClient.call<{
                guildApplyingCount: number;
                searchResult: SearchGuildResultDto | null;
            }>('guild/searchGuildId', { guildId });
            setApplyingCount(res.guildApplyingCount ?? applyingCount);
            if (res.searchResult?.guildInfo) {
                setSearchResult(res.searchResult);
            } else {
                setSearchEmpty(true);
            }
        } catch (err) {
            console.error('Failed to search guild:', err);
            toast({ variant: 'destructive', title: '搜索公会失败' });
        } finally {
            setSearching(false);
        }
    };

    const handleJoin = async (guildId: number) => {
        setJoiningId(guildId);
        try {
            const res = await rpcClient.call<{ guildSyncData?: { guildInfo?: { guildId?: number } } | null }>(
                'guild/joinGuild',
                { guildId }
            );
            if (res?.guildSyncData?.guildInfo?.guildId) {
                toast({ title: '已加入公会' });
                onJoined();
                return;
            }
            toast({ title: '已发送加入申请' });
            await loadLists();
            if (searchResult?.guildInfo.guildId === guildId) {
                setSearchResult({ ...searchResult, isApplying: true });
            }
        } catch (err) {
            console.error('Failed to join guild:', err);
            toast({ variant: 'destructive', title: '加入/申请失败' });
        } finally {
            setJoiningId(null);
        }
    };

    const renderGuildRow = (
        info: GuildInfoDto,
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
                        {info.guildOverView?.guildName || `公会 #${info.guildId}`}
                    </span>
                    <Badge variant="outline" className="text-[11px]">
                        Lv.{info.guildLevel}
                    </Badge>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Users className="h-3 w-3" />
                        {info.guildMemberCount}
                        {info.guildOverView?.guildMemberLimit ? `/${info.guildOverView.guildMemberLimit}` : ''}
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
                    {info.leaderPlayerInfo?.playerName && <span>会长: {info.leaderPlayerInfo.playerName}</span>}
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
                        已申请
                    </Badge>
                ) : (
                    <Button
                        size="sm"
                        disabled={joiningId !== null}
                        onClick={() => handleJoin(info.guildId)}
                    >
                        {joiningId === info.guildId && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                        {info.guildOverView?.isRequireApproval ? '申请加入' : '加入'}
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
                        <CardTitle className="text-lg">尚未加入公会</CardTitle>
                        <div className="flex items-center gap-2">
                            {applyingCount > 0 && (
                                <Badge variant="secondary">已申请: {applyingCount}</Badge>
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
                            placeholder="输入公会 ID 搜索"
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                        />
                        <Button onClick={handleSearch} disabled={searching}>
                            {searching ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Search className="mr-1 h-4 w-4" />}
                            搜索
                        </Button>
                    </div>
                    {searchResult && renderGuildRow(searchResult.guildInfo, searchResult.isApplying)}
                    {searchEmpty && (
                        <div className="text-sm text-muted-foreground">未找到对应公会</div>
                    )}
                </CardContent>
            </Card>

            <Tabs defaultValue="recommend">
                <TabsList>
                    <TabsTrigger value="recommend">推荐公会</TabsTrigger>
                    <TabsTrigger value="ranking" className="gap-1">
                        <Trophy className="h-3.5 w-3.5" />
                        公会排行
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="recommend" className="space-y-2.5 pt-2">
                    {loading ? (
                        <div className="flex justify-center py-10">
                            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                    ) : recommendations.length === 0 ? (
                        <div className="py-8 text-center text-sm text-muted-foreground">暂无推荐公会</div>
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
                        <div className="py-8 text-center text-sm text-muted-foreground">暂无排行数据</div>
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
