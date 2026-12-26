import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Loader2, CalendarClock, ChevronRight, Sparkles, Lock } from 'lucide-react';
import { rpcClient } from '@/api/rpc-client';
import { TransferSpotType } from '@/api/generated/transferSpotType';
import { useLocalizationStore } from '@/store/localization-store';
import { PanelMissionDialog } from './PanelMissionDialog';
import { LimitedLoginBonusDialog } from '@/components/loginBonus/LimitedLoginBonusDialog';

interface TransferDetailInfoDto {
    numberInfo1: number;
    numberInfo2: number;
    stringInfo: string | null;
    transferSpotType: TransferSpotType;
}

interface EventPortalBannerInfoDto {
    badgeType: number;
    bannerImageId: number;
    displayEndTimeStamp: number;
    endTimeStamp: number;
    eventBannerId: number;
    iconStringKey: string;
    isDisplayBadge: boolean;
    isOpen: boolean;
    sortOrder: number;
    startTimeStamp: number;
    transferDetailInfo: TransferDetailInfoDto | null;
    isRemainingDaysDisplayed: boolean;
    eventChallengeEndTimeStamp: number;
}

interface OutsideEventPortalBannerInfoDto {
    eventGroupId: number;
    eventPortalBannerInfo: EventPortalBannerInfoDto | null;
    titleImageId: number;
    titleTextKey: string;
}

interface GetEventPortalResponseDto {
    characterId: number;
    eventPortalId: number;
    gachaEventPortalBannerInfo: EventPortalBannerInfoDto | null;
    insideEventPortalBannerInfo: EventPortalBannerInfoDto[] | null;
    noticeEndTimeStamp: number;
    noticeGroupId: number;
    outsideEventPortalBannerInfo: OutsideEventPortalBannerInfoDto[] | null;
    titleKey: string;
    playVideoTotalCount: number;
    isDisplayBadgePlayVideo: boolean;
}

interface EventPortalDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    transferSpotType: TransferSpotType;
    onOpenBookSort?: () => void;
    onOpenMonthlyLoginBonus?: () => void;
}

function formatTimeBadge(banner: EventPortalBannerInfoDto, now: number): { label: string; upcoming: boolean } | null {
    if (banner.startTimeStamp > now) {
        const diffMs = banner.startTimeStamp - now;
        const days = Math.ceil(diffMs / 86_400_000);
        return {
            label: days >= 1 ? `${days} 天后开放` : `${Math.max(1, Math.ceil(diffMs / 3_600_000))} 小时后开放`,
            upcoming: true,
        };
    }
    if (banner.isRemainingDaysDisplayed && banner.endTimeStamp > now) {
        const diffMs = banner.endTimeStamp - now;
        const days = Math.floor(diffMs / 86_400_000);
        return {
            label: days >= 1 ? `剩余 ${days} 天` : `剩余 ${Math.max(1, Math.ceil(diffMs / 3_600_000))} 小时`,
            upcoming: false,
        };
    }
    return null;
}

export function EventPortalDialog({
    open,
    onOpenChange,
    transferSpotType,
    onOpenBookSort,
    onOpenMonthlyLoginBonus,
}: EventPortalDialogProps) {
    const navigate = useNavigate();
    const { t } = useLocalizationStore();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [data, setData] = useState<GetEventPortalResponseDto | null>(null);
    const [panelMissionOpen, setPanelMissionOpen] = useState(false);
    const [panelMissionId, setPanelMissionId] = useState<number | undefined>(undefined);
    const [limitedBonusOpen, setLimitedBonusOpen] = useState(false);
    const [limitedBonusId, setLimitedBonusId] = useState<number | undefined>(undefined);

    useEffect(() => {
        if (!open) {
            return;
        }
        let cancelled = false;
        setLoading(true);
        setError(null);
        rpcClient
            .call<GetEventPortalResponseDto>('eventPortal/getEventPortal', { transferSpotType })
            .then((res) => {
                if (!cancelled) setData(res);
            })
            .catch((err) => {
                if (!cancelled) {
                    console.error('Failed to fetch event portal:', err);
                    setError('获取活动信息失败');
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [open, transferSpotType]);

    const now = Date.now();

    const getRouteTarget = (detail?: TransferDetailInfoDto | null): (() => void) | null => {
        const spot = detail?.transferSpotType;
        if (spot === undefined) return null;
        if (spot === TransferSpotType.PanelMission) {
            return () => {
                setPanelMissionId(detail?.numberInfo1 || undefined);
                setPanelMissionOpen(true);
            };
        }
        if (spot === TransferSpotType.LimitedLoginBonus) {
            return () => {
                setLimitedBonusId(detail?.numberInfo1 || undefined);
                setLimitedBonusOpen(true);
            };
        }
        if (
            spot === TransferSpotType.EventMission ||
            spot === TransferSpotType.CollabMission ||
            spot === TransferSpotType.NewCharacterMission
        ) {
            return () => {
                onOpenChange(false);
                navigate('/missions');
            };
        }
        if (spot === TransferSpotType.GachaCase) {
            return () => {
                onOpenChange(false);
                navigate('/gacha');
            };
        }
        if (spot === TransferSpotType.TradeShop) {
            return () => {
                onOpenChange(false);
                navigate('/shop');
            };
        }
        if (spot === TransferSpotType.BookSort && onOpenBookSort) {
            return () => {
                onOpenChange(false);
                onOpenBookSort();
            };
        }
        if (spot === TransferSpotType.MonthlyLoginBonus && onOpenMonthlyLoginBonus) {
            return () => {
                onOpenChange(false);
                onOpenMonthlyLoginBonus();
            };
        }
        return null;
    };

    const renderBannerRow = (banner: EventPortalBannerInfoDto, titleOverride?: string) => {
        const timeInfo = formatTimeBadge(banner, now);
        const isLocked = !banner.isOpen || (timeInfo?.upcoming ?? false);
        const label = titleOverride || (banner.iconStringKey ? t(banner.iconStringKey) : `#${banner.eventBannerId}`);
        const onClick = !isLocked ? getRouteTarget(banner.transferDetailInfo) : null;

        return (
            <div
                key={`${banner.eventBannerId}-${banner.sortOrder}`}
                className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 transition-colors ${
                    isLocked
                        ? 'border-border/60 bg-muted/40 opacity-70'
                        : onClick
                          ? 'cursor-pointer border-border bg-card hover:bg-accent/50'
                          : 'border-border bg-card'
                }`}
                onClick={() => onClick?.()}
            >
                <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                        <span className="truncate font-medium text-sm">{label}</span>
                        {banner.isDisplayBadge && !isLocked && (
                            <span className="inline-flex h-2 w-2 shrink-0 rounded-full bg-red-500" />
                        )}
                        {isLocked && <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                    </div>
                    {timeInfo && (
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <CalendarClock className="h-3 w-3" />
                            <span>{timeInfo.label}</span>
                        </div>
                    )}
                </div>
                {onClick && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
            </div>
        );
    };

    const insideBanners = [...(data?.insideEventPortalBannerInfo ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
    const outsideBanners = data?.outsideEventPortalBannerInfo ?? [];
    const gachaBanner = data?.gachaEventPortalBannerInfo ?? null;
    const gachaTime = gachaBanner ? formatTimeBadge(gachaBanner, now) : null;

    return (
        <>
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[460px]">
                <DialogHeader>
                    <DialogTitle>
                        {data?.titleKey ? t(data.titleKey) : t('[MyPageButtonEventPortalLabel]')}
                    </DialogTitle>
                </DialogHeader>

                {loading ? (
                    <div className="flex items-center justify-center py-10">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                ) : error ? (
                    <div className="py-6 text-center text-sm text-destructive">{error}</div>
                ) : (
                    <div className="space-y-4">
                        {insideBanners.length > 0 && (
                            <div className="space-y-2">
                                {insideBanners.map((banner) => renderBannerRow(banner))}
                            </div>
                        )}

                        {outsideBanners.length > 0 && (
                            <div className="space-y-2">
                                {outsideBanners.map((outside) =>
                                    outside.eventPortalBannerInfo
                                        ? renderBannerRow(
                                              outside.eventPortalBannerInfo,
                                              outside.titleTextKey ? t(outside.titleTextKey) : undefined
                                          )
                                        : null
                                )}
                            </div>
                        )}

                        {gachaBanner && (
                            <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3">
                                <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex items-center gap-2">
                                        <Sparkles className="h-4 w-4 shrink-0 text-amber-500" />
                                        <span className="truncate text-sm font-medium">
                                            {gachaBanner.iconStringKey
                                                ? t(gachaBanner.iconStringKey)
                                                : t('[CommonHeaderGachaLabel]')}
                                        </span>
                                        {gachaBanner.isDisplayBadge && (
                                            <Badge variant="destructive" className="h-4 px-1.5 text-[10px]">
                                                NEW
                                            </Badge>
                                        )}
                                    </div>
                                    {gachaTime && (
                                        <div className="text-xs text-muted-foreground">{gachaTime.label}</div>
                                    )}
                                </div>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                        onOpenChange(false);
                                        navigate('/gacha');
                                    }}
                                >
                                    {t('[CommonHeaderGachaLabel]')}
                                </Button>
                            </div>
                        )}

                        {insideBanners.length === 0 && outsideBanners.length === 0 && !gachaBanner && (
                            <div className="py-6 text-center text-sm text-muted-foreground">暂无活动</div>
                        )}
                    </div>
                )}
            </DialogContent>
        </Dialog>
        <PanelMissionDialog
            open={panelMissionOpen}
            onOpenChange={setPanelMissionOpen}
            panelMissionId={panelMissionId}
        />
        <LimitedLoginBonusDialog
            open={limitedBonusOpen}
            onOpenChange={setLimitedBonusOpen}
            limitedLoginBonusId={limitedBonusId}
        />
        </>
    );
}
