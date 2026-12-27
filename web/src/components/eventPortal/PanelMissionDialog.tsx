import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
    Loader2,
    Lock,
    Check,
    Gift,
    CalendarClock,
} from 'lucide-react';
import { ortegaApi } from '@/api/ortega-client';
import {
    BingoType,
    MissionGroupType,
    MissionInfo,
    MissionMB,
    MissionStatusType,
    MissionType,
    PanelMissionMB,
    PanelMissionSheetInfo,
    UserMissionDtoInfo,
} from '@/api/generated';
import { useMasterData, useMasterTable } from '@/hooks/useMasterData';
import { useItemName } from '@/hooks/useItemName';
import { useLocalizationStore } from '@/store/localization-store';
import { useToast } from '@/hooks/use-toast';

interface PanelMissionDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    panelMissionId?: number;
}

interface ParsedPanelMission {
    id: number;
    status: MissionStatusType;
    progress: number;
}

const SHEET_TYPES: MissionType[] = [
    MissionType.PanelSheet1,
    MissionType.PanelSheet2,
    MissionType.PanelSheet3,
];

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];

const BINGO_LINES: Record<BingoType, number[]> = {
    [BingoType.None]: [],
    [BingoType.UpperRow]: [0, 1, 2],
    [BingoType.CenterRow]: [3, 4, 5],
    [BingoType.LowerRow]: [6, 7, 8],
    [BingoType.LeftColumn]: [0, 3, 6],
    [BingoType.CenterColumn]: [1, 4, 7],
    [BingoType.RightColumn]: [2, 5, 8],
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

function getStatusPriority(status: MissionStatusType): number {
    if (status === MissionStatusType.NotReceived) return 0;
    if (status === MissionStatusType.Progress) return 1;
    if (status === MissionStatusType.Locked) return 2;
    return 3;
}

function parseSheetMissions(dtoList: UserMissionDtoInfo[] | undefined): Map<number, ParsedPanelMission> {
    const map = new Map<number, ParsedPanelMission>();
    if (!dtoList) return map;

    for (const dto of dtoList) {
        const history = dto.missionStatusHistory as Record<string | number, number[]> | undefined;
        if (!history) continue;

        const statuses: MissionStatusType[] = [
            MissionStatusType.Locked,
            MissionStatusType.Progress,
            MissionStatusType.NotReceived,
            MissionStatusType.Received,
        ];
        for (const st of statuses) {
            const ids = (history[st] as number[] | undefined) || (history[MissionStatusType[st]] as number[] | undefined) || [];
            for (const id of ids) {
                map.set(id, { id, status: st, progress: dto.progressCount });
            }
        }
    }
    return map;
}

export function PanelMissionDialog({
    open,
    onOpenChange,
    panelMissionId,
}: PanelMissionDialogProps) {
    const { t } = useLocalizationStore();
    const { toast } = useToast();
    const { getItemName } = useItemName();
    const { data: panelMb } = useMasterData<PanelMissionMB>('PanelMissionTable', panelMissionId);
    const { data: missionTable } = useMasterTable<MissionMB>('MissionTable');

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [missionInfo, setMissionInfo] = useState<MissionInfo | null>(null);
    const [activeSheetNo, setActiveSheetNo] = useState(1);
    const [claimingId, setClaimingId] = useState<number | null>(null);
    const [claimingBingo, setClaimingBingo] = useState<BingoType | null>(null);
    const [nowMs, setNowMs] = useState(() => Date.now());

    const fetchInfo = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const resp = await ortegaApi.mission.getMissionInfo({
                targetMissionGroupList: [MissionGroupType.Panel],
            });
            const info = (resp.missionInfoDict?.[MissionGroupType.Panel] as MissionInfo | undefined) ?? null;
            setMissionInfo(info);
        } catch (err) {
            console.error('Failed to fetch panel mission info:', err);
            setError(t('PANEL_MISSION_FETCH_FAILED'));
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

    const missionMapById = useMemo(() => {
        const m = new Map<number, MissionMB>();
        if (missionTable) {
            for (const row of missionTable) m.set(row.id, row);
        }
        return m;
    }, [missionTable]);

    const sheets: PanelMissionSheetInfo[] = useMemo(() => {
        if (panelMb?.panelMissionSheetInfoList?.length) {
            return [...panelMb.panelMissionSheetInfoList].sort((a, b) => a.sheetNo - b.sheetNo);
        }
        return [1, 2, 3]
            .filter((_, idx) => !!missionInfo?.userMissionDtoInfoDict?.[SHEET_TYPES[idx]])
            .map((sheetNo) => ({
                sheetNo,
                missionIdList: [],
                bingoRewardInfoList: [],
                panelMBId: panelMissionId ?? 0,
                x: 3,
                y: 3,
            }));
    }, [panelMb, missionInfo, panelMissionId]);

    const parsedBySheetNo = useMemo(() => {
        const res = new Map<number, Map<number, ParsedPanelMission>>();
        for (const sheet of sheets) {
            const mt = SHEET_TYPES[sheet.sheetNo - 1];
            const dtos = mt ? missionInfo?.userMissionDtoInfoDict?.[mt] : undefined;
            res.set(sheet.sheetNo, parseSheetMissions(dtos));
        }
        return res;
    }, [sheets, missionInfo]);

    const isSheetUnlocked = useCallback(
        (sheetNo: number): boolean => {
            if (sheetNo === 1) return true;
            const prev = parsedBySheetNo.get(sheetNo - 1);
            if (!prev || prev.size === 0) return false;
            return [...prev.values()].every((m) => m.status === MissionStatusType.Received);
        },
        [parsedBySheetNo]
    );

    const activeSheet = sheets.find((s) => s.sheetNo === activeSheetNo) ?? sheets[0];
    const activeParsedMap = activeSheet ? (parsedBySheetNo.get(activeSheet.sheetNo) ?? new Map()) : new Map();

    // 9格拼图 ID 顺序：优先使用 Master 的 missionIdList，否则按 ID 升序
    const cellMissions: ParsedPanelMission[] = useMemo(() => {
        if (!activeSheet) return [];
        if (activeSheet.missionIdList?.length) {
            return activeSheet.missionIdList.map((id) => {
                return activeParsedMap.get(id) ?? { id, status: MissionStatusType.Locked, progress: 0 };
            });
        }
        return [...activeParsedMap.values()].sort((a, b) => a.id - b.id);
    }, [activeSheet, activeParsedMap]);

    const sortedListMissions = useMemo(() => {
        return [...cellMissions].sort((a, b) => {
            const diff = getStatusPriority(a.status) - getStatusPriority(b.status);
            return diff !== 0 ? diff : a.id - b.id;
        });
    }, [cellMissions]);

    const receivedBingos = useMemo(() => {
        const entry = missionInfo?.userPanelMissionDtoInfoList?.find((x) => x.sheetNo === activeSheet?.sheetNo);
        return new Set<BingoType>(entry?.receivedBingoTypeList ?? []);
    }, [missionInfo, activeSheet]);

    const handleClaimMission = async (missionId: number) => {
        setClaimingId(missionId);
        try {
            await ortegaApi.mission.rewardMission({ targetMissionIdList: [missionId] });
            toast({ title: t('PANEL_MISSION_CLAIM_SUCCESS') });
            await fetchInfo();
        } catch (err) {
            console.error('Failed to claim panel mission:', err);
            toast({ title: t('PANEL_MISSION_CLAIM_FAILED'), variant: 'destructive' });
        } finally {
            setClaimingId(null);
        }
    };

    const handleClaimBingo = async (bingoType: BingoType) => {
        if (!activeSheet) return;
        setClaimingBingo(bingoType);
        try {
            await ortegaApi.mission.receivePanelMissionBingoReward({
                sheetNo: activeSheet.sheetNo,
                bingoType,
            });
            toast({ title: t('PANEL_MISSION_BINGO_CLAIM_SUCCESS') });
            await fetchInfo();
        } catch (err) {
            console.error('Failed to claim bingo reward:', err);
            toast({ title: t('PANEL_MISSION_BINGO_CLAIM_FAILED'), variant: 'destructive' });
        } finally {
            setClaimingBingo(null);
        }
    };

    const renderBingoChest = (bingoType: BingoType) => {
        const line = BINGO_LINES[bingoType];
        const claimed = receivedBingos.has(bingoType);
        const ready =
            !claimed &&
            line.length === 3 &&
            line.every((idx) => cellMissions[idx]?.status === MissionStatusType.Received);

        return (
            <button
                key={bingoType}
                type="button"
                disabled={!ready || claimingBingo !== null}
                onClick={() => ready && handleClaimBingo(bingoType)}
                className={`flex h-12 w-12 items-center justify-center rounded-md border transition-colors ${
                    claimed
                        ? 'border-border/50 bg-muted/50 text-muted-foreground'
                        : ready
                          ? 'cursor-pointer border-amber-500 bg-amber-500/15 text-amber-600 hover:bg-amber-500/25'
                          : 'border-border/60 bg-muted/30 text-muted-foreground/60'
                }`}
                title={
                    claimed
                        ? t('PANEL_MISSION_CLAIMED')
                        : ready
                          ? t('PANEL_MISSION_BINGO_READY_TIP')
                          : t('PANEL_MISSION_BINGO_LOCKED_TIP')
                }
            >
                {claimingBingo === bingoType ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                ) : claimed ? (
                    <Check className="h-4 w-4" />
                ) : (
                    <Gift className="h-5 w-5" />
                )}
            </button>
        );
    };

    const countdown = missionInfo?.missionExpirationTimeStamp
        ? formatCountdown(missionInfo.missionExpirationTimeStamp, nowMs, t)
        : null;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[920px] max-h-[85vh] flex flex-col">
                <DialogHeader className="shrink-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                        <DialogTitle>
                            {panelMb?.campaignTitleKey ? t(panelMb.campaignTitleKey) : t('PANEL_MISSION_TITLE')}
                        </DialogTitle>
                        {countdown && (
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <CalendarClock className="h-3.5 w-3.5" />
                                <span>{t('PANEL_MISSION_REMAINING_TIME', [countdown])}</span>
                            </div>
                        )}
                    </div>
                </DialogHeader>

                {loading && !missionInfo ? (
                    <div className="flex items-center justify-center py-16">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                ) : error ? (
                    <div className="py-10 text-center text-sm text-destructive">{error}</div>
                ) : !activeSheet ? (
                    <div className="py-10 text-center text-sm text-muted-foreground">{t('PANEL_MISSION_EMPTY')}</div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-[340px_1fr] gap-5 min-h-0 flex-1 overflow-hidden">
                        {/* 左侧 3x3 拼图 + 6 个连线宝箱 */}
                        <div className="flex flex-col items-center justify-center gap-2 rounded-lg border bg-muted/20 p-4">
                            {[0, 1, 2].map((row) => (
                                <div key={row} className="flex items-center gap-2">
                                    {renderBingoChest((row + 1) as BingoType)}
                                    {[0, 1, 2].map((col) => {
                                        const idx = row * 3 + col;
                                        const cell = cellMissions[idx];
                                        const status = cell?.status ?? MissionStatusType.Locked;
                                        const isDone = status === MissionStatusType.Received;
                                        const isReady = status === MissionStatusType.NotReceived;
                                        const mb = cell ? missionMapById.get(cell.id) : undefined;
                                        return (
                                            <button
                                                key={idx}
                                                type="button"
                                                disabled={!isReady || claimingId !== null}
                                                onClick={() => isReady && cell && handleClaimMission(cell.id)}
                                                className={`relative flex h-20 w-20 flex-col items-center justify-center rounded-md border text-center transition-colors ${
                                                    isDone
                                                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                        : isReady
                                                          ? 'cursor-pointer border-amber-500 bg-amber-500/20 text-amber-700 dark:text-amber-300 hover:bg-amber-500/30'
                                                          : status === MissionStatusType.Progress
                                                            ? 'border-border bg-card text-foreground'
                                                            : 'border-border/50 bg-muted/60 text-muted-foreground'
                                                }`}
                                            >
                                                <span className="text-lg font-bold tracking-wider">{ROMAN[idx]}</span>
                                                {isDone ? (
                                                    <Check className="mt-0.5 h-3.5 w-3.5" />
                                                ) : isReady ? (
                                                    <Badge variant="destructive" className="mt-0.5 h-4 px-1 text-[10px]">
                                                        {t('PANEL_MISSION_CLAIM')}
                                                    </Badge>
                                                ) : mb ? (
                                                    <span className="mt-0.5 text-[10px] text-muted-foreground">
                                                        {Math.min(cell.progress, mb.requireValue)}/{mb.requireValue}
                                                    </span>
                                                ) : null}
                                            </button>
                                        );
                                    })}
                                </div>
                            ))}
                            {/* 底部列宝箱 */}
                            <div className="flex items-center gap-2 pl-[56px]">
                                {[BingoType.LeftColumn, BingoType.CenterColumn, BingoType.RightColumn].map((bt) => (
                                    <div key={bt} className="flex w-20 justify-center">
                                        {renderBingoChest(bt)}
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* 右侧 版画标签 + 任务列表 */}
                        <div className="flex min-h-0 flex-col gap-3 overflow-hidden">
                            <div className="flex shrink-0 gap-2">
                                {sheets.map((sheet) => {
                                    const unlocked = isSheetUnlocked(sheet.sheetNo);
                                    const active = sheet.sheetNo === activeSheet.sheetNo;
                                    return (
                                        <Button
                                            key={sheet.sheetNo}
                                            size="sm"
                                            variant={active ? 'default' : 'outline'}
                                            disabled={!unlocked}
                                            onClick={() => setActiveSheetNo(sheet.sheetNo)}
                                            className="flex-1 gap-1.5"
                                        >
                                            {!unlocked && <Lock className="h-3.5 w-3.5" />}
                                            {t('PANEL_MISSION_SHEET', [sheet.sheetNo])}
                                        </Button>
                                    );
                                })}
                            </div>

                            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
                                {sortedListMissions.map((m) => {
                                    const mb = missionMapById.get(m.id);
                                    const required = mb?.requireValue || 1;
                                    const progress = Math.min(m.progress, required);
                                    const pct = Math.min(100, Math.round((progress / required) * 100));
                                    const isReady = m.status === MissionStatusType.NotReceived;
                                    const isDone = m.status === MissionStatusType.Received;
                                    const isLocked = m.status === MissionStatusType.Locked;

                                    return (
                                        <div
                                            key={m.id}
                                            className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-3 ${
                                                isDone ? 'border-border/50 bg-muted/30 opacity-70' : 'bg-card'
                                            }`}
                                        >
                                            <div className="min-w-0 flex-1 space-y-2">
                                                <div className="text-sm font-medium leading-snug">
                                                    {mb?.nameKey ? t(mb.nameKey) : t('PANEL_MISSION_FALLBACK_NAME', [m.id])}
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <Progress value={pct} className="h-2 flex-1" />
                                                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                                        {progress} / {required}
                                                    </span>
                                                </div>
                                                {mb?.rewardList?.length ? (
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {mb.rewardList.map((r, i) => (
                                                            <Badge key={i} variant="secondary" className="text-[11px] font-normal">
                                                                {getItemName(r.item.itemType, r.item.itemId)} ×{r.item.itemCount.toLocaleString()}
                                                            </Badge>
                                                        ))}
                                                    </div>
                                                ) : null}
                                            </div>
                                            <div className="shrink-0">
                                                {isReady ? (
                                                    <Button
                                                        size="sm"
                                                        disabled={claimingId !== null}
                                                        onClick={() => handleClaimMission(m.id)}
                                                    >
                                                        {claimingId === m.id && (
                                                            <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                                                        )}
                                                        {t('PANEL_MISSION_CLAIM')}
                                                    </Button>
                                                ) : isDone ? (
                                                    <Badge variant="outline" className="text-emerald-600">
                                                        {t('PANEL_MISSION_CLAIMED')}
                                                    </Badge>
                                                ) : isLocked ? (
                                                    <Badge variant="outline" className="text-muted-foreground">
                                                        {t('PANEL_MISSION_LOCKED')}
                                                    </Badge>
                                                ) : (
                                                    <Badge variant="secondary">{t('PANEL_MISSION_IN_PROGRESS')}</Badge>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
