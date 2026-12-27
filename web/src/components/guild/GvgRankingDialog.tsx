import { useCallback, useEffect, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Loader2, Swords, Users } from 'lucide-react';
import { ortegaApi } from '@/api/ortega-client';
import { GuildRank } from '@/api/generated';
import { useLocalizationStore } from '@/store/localization-store';

interface GvgRankingDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

function formatWorldFromId(id?: number): string {
    if (!id) return '';
    return `W${id % 1000}`;
}

export function GvgRankingDialog({ open, onOpenChange }: GvgRankingDialogProps) {
    const { t } = useLocalizationStore();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [todayList, setTodayList] = useState<GuildRank[]>([]);
    const [matchingList, setMatchingList] = useState<GuildRank[]>([]);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await ortegaApi.globalGvg.getGlobalGvgRanking({});
            setTodayList(res.todayGuildRankList ?? []);
            setMatchingList(res.matchingGuildRankList ?? []);
        } catch (err) {
            console.error('Failed to load global GvG ranking:', err);
            setError(t('GVG_RANKING_LOAD_FAILED'));
        } finally {
            setLoading(false);
        }
    }, [t]);

    useEffect(() => {
        if (!open) return;
        load();
    }, [open, load]);

    const renderList = (list: GuildRank[]) => {
        if (list.length === 0) {
            return <div className="py-8 text-center text-sm text-muted-foreground">{t('GVG_RANKING_EMPTY')}</div>;
        }
        return (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[55vh] overflow-y-auto pr-1">
                {list.map((entry) => {
                    const info = entry.guildInfo;
                    const world = formatWorldFromId(info?.guildId);
                    return (
                        <div
                            key={`${entry.rank}-${info?.guildId}`}
                            className="rounded-lg border bg-card px-3.5 py-2.5 space-y-1.5"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                    <Badge variant="secondary" className="shrink-0 tabular-nums">
                                        {entry.rank}
                                    </Badge>
                                    {world && (
                                        <span className="shrink-0 text-[11px] text-muted-foreground">
                                            {world}
                                        </span>
                                    )}
                                    <span className="truncate font-semibold text-sm">
                                        {info?.guildOverView?.guildName || `#${info?.guildId}`}
                                    </span>
                                </div>
                                <span className="flex items-center gap-1 shrink-0 text-xs text-muted-foreground">
                                    <Users className="h-3 w-3" />
                                    {info?.guildMemberCount ?? 0}/50
                                </span>
                            </div>
                            <div className="flex items-center justify-between text-xs">
                                <span className="text-muted-foreground">{t('GVG_RANKING_POWER')}</span>
                                <span className="flex items-center gap-1 font-semibold tabular-nums">
                                    <Swords className="h-3 w-3" />
                                    {entry.battlePower.toLocaleString()}
                                </span>
                            </div>
                        </div>
                    );
                })}
            </div>
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[780px] max-h-[85vh] flex flex-col">
                <DialogHeader className="shrink-0">
                    <DialogTitle>{t('GVG_RANKING_TITLE')}</DialogTitle>
                </DialogHeader>

                {loading ? (
                    <div className="flex items-center justify-center py-14">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                ) : error ? (
                    <div className="py-10 text-center text-sm text-destructive">{error}</div>
                ) : (
                    <Tabs defaultValue="today" className="flex flex-col min-h-0 flex-1">
                        <TabsList className="shrink-0 w-fit">
                            <TabsTrigger value="today">{t('GVG_RANKING_LATEST')}</TabsTrigger>
                            <TabsTrigger value="matching">{t('GVG_RANKING_INITIAL')}</TabsTrigger>
                        </TabsList>
                        <TabsContent value="today" className="pt-2">
                            {renderList(todayList)}
                        </TabsContent>
                        <TabsContent value="matching" className="pt-2">
                            {renderList(matchingList)}
                        </TabsContent>
                    </Tabs>
                )}
            </DialogContent>
        </Dialog>
    );
}
