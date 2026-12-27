import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Loader2, RefreshCw, Swords, Shield } from 'lucide-react';
import { ortegaApi } from '@/api/ortega-client';
import { useTranslation } from '@/hooks/useTranslation';
import { parseOrtegaError } from '@/lib/errorHandler';
import { reportApiError } from '@/lib/api-error-reporter';
import { BattleLogModal } from '@/components/battle-log';
import type {
    BattleSimulationResult,
    LegendLeagueLogInfo,
    LegendLeagueRankingPlayerInfo,
    PvpBattleLogInfo,
    PvpRankingPlayerInfo,
} from '@/api/generated';

type TopRanker = PvpRankingPlayerInfo | LegendLeagueRankingPlayerInfo;
type Row = (PvpBattleLogInfo | LegendLeagueLogInfo) & { isAttack: boolean };

/** Read-only recent PvP / Legend League fights, with the game's own result detail on click. */
export function PvpBattleLogs({ kind, playerId }: { kind: 'pvp' | 'legend'; playerId?: number }) {
    const { t } = useTranslation();
    const [rows, setRows] = useState<Row[] | null>(null);
    const [top, setTop] = useState<TopRanker[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [opening, setOpening] = useState<string | null>(null);
    const [detail, setDetail] = useState<BattleSimulationResult | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const all: Row[] =
                kind === 'pvp'
                    ? await ortegaApi.battle.getPvpBattleLogs({}).then((res) => [
                          ...(res.attackPvpBattleLogInfoList ?? []).map((l) => ({ ...l, isAttack: true })),
                          ...(res.defensePvpBattleLogInfoList ?? []).map((l) => ({ ...l, isAttack: false })),
                      ])
                    : await ortegaApi.battle.getLegendLeagueLogs({}).then((res) => [
                          ...(res.attackLegendLeagueLogInfoList ?? []).map((l) => ({ ...l, isAttack: true })),
                          ...(res.defenseLegendLeagueLogInfoList ?? []).map((l) => ({ ...l, isAttack: false })),
                      ]);
            all.sort((a, b) => b.battleTime - a.battleTime);
            setRows(all);
            setError(null);
        } catch (e) {
            setError(parseOrtegaError(e).message);
        } finally {
            setLoading(false);
        }
        try {
            const res =
                kind === 'pvp'
                    ? await ortegaApi.battle.getPvpTopRanker({})
                    : await ortegaApi.battle.getLegendLeagueTopRanker({});
            setTop(res.topRankerList ?? []);
        } catch {
            setTop(null); // top rankers are a bonus; the logs error already covers "not unlocked"
        }
    }, [kind]);
    useEffect(() => { load(); }, [load]);

    const open = async (token: string) => {
        setOpening(token);
        try {
            const res =
                kind === 'pvp'
                    ? await ortegaApi.battle.getPvpBattleResultDetail({ battleToken: token })
                    : await ortegaApi.battle.getLegendLeagueResultDetail({ battleToken: token });
            setDetail(res.battleResult?.simulationResult ?? null);
        } catch (e) {
            reportApiError(e, { title: t('PVP_LOG_DETAIL_FAILED') });
        } finally {
            setOpening(null);
        }
    };

    // The winner set holds player ids; when we don't know ours, the rival's absence means we won.
    const isWin = (l: Row) => {
        const winners = l.battleEndInfo?.winPlayerIdSet ?? [];
        return playerId ? winners.includes(playerId) : !winners.includes(l.rivalPlayerInfo?.playerId);
    };

    return (
        <div className="space-y-4">
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                    <CardTitle className="text-base">{t('PVP_HISTORY')}</CardTitle>
                    <Button variant="outline" size="sm" onClick={load} disabled={loading}>
                        <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                    </Button>
                </CardHeader>
                <CardContent>
                    {error ? (
                        <p className="text-sm text-muted-foreground">{error}</p>
                    ) : !rows ? (
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    ) : rows.length === 0 ? (
                        <p className="py-8 text-center text-muted-foreground">{t('PVP_NO_HISTORY')}</p>
                    ) : (
                        <div className="space-y-2">
                            {rows.map((l) => {
                                const win = isWin(l);
                                const pvpRow = kind === 'pvp' ? (l as PvpBattleLogInfo) : null;
                                const legendRow = kind === 'legend' ? (l as LegendLeagueLogInfo) : null;
                                const rank = pvpRow && pvpRow.oldRank !== pvpRow.newRank ? `${pvpRow.oldRank} → ${pvpRow.newRank}` : null;
                                const points = legendRow && legendRow.getPoint ? `${legendRow.getPoint > 0 ? '+' : ''}${legendRow.getPoint}` : null;
                                return (
                                    <button key={l.battleToken} type="button" onClick={() => open(l.battleToken)} disabled={opening != null}
                                        className="flex w-full flex-wrap items-center gap-3 rounded-lg border bg-card p-3 text-left text-sm hover:bg-muted/50">
                                        <Badge className={win ? 'bg-green-600 hover:bg-green-600' : 'bg-red-600 hover:bg-red-600'}>
                                            {win ? t('PVP_LOG_WIN') : t('PVP_LOG_LOSE')}
                                        </Badge>
                                        <span className="flex items-center gap-1 text-muted-foreground" title={l.isAttack ? t('PVP_LOG_ATTACK') : t('PVP_LOG_DEFENSE')}>
                                            {l.isAttack ? <Swords className="h-4 w-4" /> : <Shield className="h-4 w-4" />}
                                        </span>
                                        <span className="min-w-0 flex-1 truncate font-medium">{l.rivalPlayerInfo?.playerName}</span>
                                        <span className="tabular-nums text-muted-foreground">
                                            {t('PVP_LOG_POWER', [l.attackBattlePower.toLocaleString(), l.defenseBattlePower.toLocaleString()])}
                                        </span>
                                        {rank && <span className="tabular-nums">{rank}</span>}
                                        {points && <span className="tabular-nums">{points}</span>}
                                        <span className="text-xs text-muted-foreground">{new Date(l.battleTime).toLocaleString()}</span>
                                        {opening === l.battleToken && <Loader2 className="h-4 w-4 animate-spin" />}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </CardContent>
            </Card>

            {top && top.length > 0 && (
                <Card>
                    <CardHeader><CardTitle className="text-base">{t('PVP_LOG_TOP')}</CardTitle></CardHeader>
                    <CardContent className="space-y-1 text-sm">
                        {top.map((r) => (
                            <div key={r.playerInfo.playerId} className="flex items-center gap-3">
                                <span className="w-8 tabular-nums text-muted-foreground">#{r.currentRank}</span>
                                <span className="flex-1 truncate">{r.playerInfo.playerName}</span>
                                {'currentPoint' in r && r.currentPoint != null && <span className="tabular-nums">{r.currentPoint.toLocaleString()}</span>}
                                <span className="tabular-nums text-muted-foreground">{r.playerInfo.battlePower.toLocaleString()}</span>
                            </div>
                        ))}
                    </CardContent>
                </Card>
            )}

            <BattleLogModal isOpen={detail != null} onClose={() => setDetail(null)} battleData={detail} />
        </div>
    );
}
