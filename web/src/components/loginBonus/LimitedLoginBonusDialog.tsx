import { useCallback, useEffect, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Loader2, Check, Gift, CalendarClock, Sparkles } from 'lucide-react';
import { ortegaApi } from '@/api/ortega-client';
import {
    LimitedLoginBonusMB,
    LimitedLoginBonusRewardListMB,
    LoginBonusGetLimitedLoginBonusInfoResponse,
} from '@/api/generated';
import { useMasterData } from '@/hooks/useMasterData';
import { useItemName } from '@/hooks/useItemName';
import { useLocalizationStore } from '@/store/localization-store';
import { useToast } from '@/hooks/use-toast';

interface LimitedLoginBonusDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    limitedLoginBonusId?: number;
}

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

export function LimitedLoginBonusDialog({
    open,
    onOpenChange,
    limitedLoginBonusId,
}: LimitedLoginBonusDialogProps) {
    const { t } = useLocalizationStore();
    const { toast } = useToast();
    const { getItemName } = useItemName();

    const { data: bonusMb } = useMasterData<LimitedLoginBonusMB>(
        'LimitedLoginBonusTable',
        limitedLoginBonusId
    );
    const { data: rewardListMb } = useMasterData<LimitedLoginBonusRewardListMB>(
        'LimitedLoginBonusRewardListTable',
        bonusMb?.rewardListId ?? limitedLoginBonusId
    );

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [info, setInfo] = useState<LoginBonusGetLimitedLoginBonusInfoResponse | null>(null);
    const [claimingDate, setClaimingDate] = useState<number | null>(null);
    const [claimingSpecial, setClaimingSpecial] = useState(false);
    const [nowMs, setNowMs] = useState(() => Date.now());

    const fetchInfo = useCallback(async () => {
        if (!limitedLoginBonusId) return;
        setLoading(true);
        setError(null);
        try {
            const resp = await ortegaApi.loginBonus.getLimitedLoginBonusInfo({
                limitedLoginBonusId,
            });
            setInfo(resp);
        } catch (err) {
            console.error('Failed to fetch limited login bonus info:', err);
            setError(t('LIMITED_LOGIN_FETCH_FAILED'));
        } finally {
            setLoading(false);
        }
    }, [limitedLoginBonusId, t]);

    useEffect(() => {
        if (!open || !limitedLoginBonusId) return;
        fetchInfo();
    }, [open, limitedLoginBonusId, fetchInfo]);

    useEffect(() => {
        if (!open) return;
        const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [open]);

    const handleClaimDaily = async (date: number) => {
        if (!limitedLoginBonusId) return;
        setClaimingDate(date);
        try {
            const resp = await ortegaApi.loginBonus.receiveDailyLimitedLoginBonus({
                limitedLoginBonusId,
                receiveDate: date,
            });
            const rewardText = (resp.rewardItemList ?? [])
                .map((r) => `${getItemName(r.item.itemType, r.item.itemId)}×${r.item.itemCount.toLocaleString()}`)
                .join(', ');
            toast({ title: t('PANEL_MISSION_CLAIM_SUCCESS'), description: rewardText || undefined });
            await fetchInfo();
        } catch (err) {
            console.error('Failed to claim daily limited login bonus:', err);
            toast({ title: t('PANEL_MISSION_CLAIM_FAILED'), variant: 'destructive' });
        } finally {
            setClaimingDate(null);
        }
    };

    const handleClaimSpecial = async () => {
        if (!limitedLoginBonusId) return;
        setClaimingSpecial(true);
        try {
            const resp = await ortegaApi.loginBonus.receiveSpecialLimitedLoginBonus({
                limitedLoginBonusId,
            });
            const rewardText = (resp.rewardItemList ?? [])
                .map((r) => `${getItemName(r.item.itemType, r.item.itemId)}×${r.item.itemCount.toLocaleString()}`)
                .join(', ');
            toast({ title: t('LIMITED_LOGIN_SPECIAL_CLAIM_SUCCESS'), description: rewardText || undefined });
            await fetchInfo();
        } catch (err) {
            console.error('Failed to claim special limited login bonus:', err);
            toast({ title: t('LIMITED_LOGIN_SPECIAL_CLAIM_FAILED'), variant: 'destructive' });
        } finally {
            setClaimingSpecial(false);
        }
    };

    const dailyList = [...(rewardListMb?.dailyRewardList ?? [])].sort((a, b) => a.date - b.date);
    const receivedDates = new Set<number>(info?.receivedDateList ?? []);
    const totalLoginCount = info?.totalLoginCount ?? 0;
    const totalDays = dailyList.length || 1;
    const countdown = info?.endLocalTimeStamp ? formatCountdown(info.endLocalTimeStamp, nowMs, t) : null;

    const special = rewardListMb?.existSpecialReward ? rewardListMb.specialRewardItem : null;
    const specialReceived = info?.isReceivedSpecialReward ?? false;
    const specialReady = !!special && !specialReceived && totalLoginCount >= special.date;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[680px]">
                <DialogHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                        <DialogTitle>
                            {bonusMb?.titleTextKey ? t(bonusMb.titleTextKey) : t('LIMITED_LOGIN_TITLE')}
                        </DialogTitle>
                        {countdown && (
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <CalendarClock className="h-3.5 w-3.5" />
                                <span>{t('LIMITED_LOGIN_PERIOD', [countdown])}</span>
                            </div>
                        )}
                    </div>
                </DialogHeader>

                {loading && !info ? (
                    <div className="flex items-center justify-center py-12">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                ) : error ? (
                    <div className="py-8 text-center text-sm text-destructive">{error}</div>
                ) : (
                    <div className="space-y-4">
                        {/* 进度条 */}
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span>{t('LIMITED_LOGIN_TOTAL_DAYS_LABEL')}</span>
                                <span className="tabular-nums font-medium text-foreground">
                                    {t('LIMITED_LOGIN_DAYS_PROGRESS', [totalLoginCount, special?.date ?? totalDays])}
                                </span>
                            </div>
                            <Progress
                                value={Math.min(100, Math.round((totalLoginCount / (special?.date ?? totalDays)) * 100))}
                                className="h-2"
                            />
                        </div>

                        {/* 每日奖励网格 */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5 max-h-[300px] overflow-y-auto pr-1">
                            {dailyList.map((entry) => {
                                const received = receivedDates.has(entry.date);
                                const canClaim = !received && totalLoginCount >= entry.date;
                                const reward = entry.dailyRewardItem;
                                return (
                                    <button
                                        key={entry.date}
                                        type="button"
                                        disabled={!canClaim || claimingDate !== null}
                                        onClick={() => canClaim && handleClaimDaily(entry.date)}
                                        className={`relative flex flex-col items-center justify-between gap-1.5 rounded-lg border p-2.5 text-center transition-colors ${
                                            received
                                                ? 'border-emerald-500/40 bg-emerald-500/10 opacity-75'
                                                : canClaim
                                                  ? 'cursor-pointer border-amber-500 bg-amber-500/15 hover:bg-amber-500/25'
                                                  : 'border-border bg-card opacity-70'
                                        }`}
                                    >
                                        <span className="text-[11px] font-medium text-muted-foreground">
                                            {t('LIMITED_LOGIN_DAY', [entry.date])}
                                        </span>
                                        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-background/70">
                                            {claimingDate === entry.date ? (
                                                <Loader2 className="h-4 w-4 animate-spin" />
                                            ) : received ? (
                                                <Check className="h-4 w-4 text-emerald-600" />
                                            ) : (
                                                <Gift className={`h-4 w-4 ${canClaim ? 'text-amber-600' : 'text-muted-foreground'}`} />
                                            )}
                                        </div>
                                        {reward && (
                                            <span className="line-clamp-2 text-[11px] leading-tight">
                                                {getItemName(reward.itemType, reward.itemId)} ×{reward.itemCount.toLocaleString()}
                                            </span>
                                        )}
                                        {canClaim && (
                                            <Badge variant="destructive" className="h-4 px-1.5 text-[10px]">
                                                {t('PANEL_MISSION_CLAIM')}
                                            </Badge>
                                        )}
                                    </button>
                                );
                            })}
                        </div>

                        {/* 累计签到特别奖励 */}
                        {special && (
                            <div
                                className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 ${
                                    specialReady
                                        ? 'border-amber-500/60 bg-amber-500/10'
                                        : 'border-border bg-muted/30'
                                }`}
                            >
                                <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="flex items-center gap-2 text-sm font-medium">
                                        <Sparkles className="h-4 w-4 shrink-0 text-amber-500" />
                                        <span>{t('LIMITED_LOGIN_SPECIAL_GOAL', [special.date])}</span>
                                    </div>
                                    <div className="text-xs text-muted-foreground">
                                        {special.specialRewardItem
                                            ? `${getItemName(
                                                  special.specialRewardItem.itemType,
                                                  special.specialRewardItem.itemId
                                              )} ×${special.specialRewardItem.itemCount.toLocaleString()}`
                                            : ''}
                                        {t('LIMITED_LOGIN_SPECIAL_PROGRESS', [totalLoginCount, special.date])}
                                    </div>
                                </div>
                                {specialReceived ? (
                                    <Badge variant="outline" className="shrink-0 text-emerald-600">
                                        {t('PANEL_MISSION_CLAIMED')}
                                    </Badge>
                                ) : (
                                    <Button
                                        size="sm"
                                        disabled={!specialReady || claimingSpecial}
                                        onClick={handleClaimSpecial}
                                        className="shrink-0"
                                    >
                                        {claimingSpecial && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                                        {t('PANEL_MISSION_CLAIM')}
                                    </Button>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
