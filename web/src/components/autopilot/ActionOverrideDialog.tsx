import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ExternalLink, Loader2 } from 'lucide-react';
import { useTranslation } from '@/hooks/useTranslation';
import { settingsApi } from '@/api/settings-service';
import type { RoutineActionOverrides } from '@/api/routines-service';
import { LocalRaidConfig } from '@/api/generated/localRaidConfig';
import { PvpOption } from '@/api/generated/pvpOption';
import { TargetSelectStrategy } from '@/api/generated/targetSelectStrategy';

interface ActionOverrideDialogProps {
    userId: number | null;
    actionKey: 'LocalRaid' | 'ArenaPvp' | 'LegendLeague';
    actionName: string;
    overrides: RoutineActionOverrides | null | undefined;
    onChange: (next: RoutineActionOverrides | null) => void;
    onClose: () => void;
}

export function ActionOverrideDialog({
    userId,
    actionKey,
    actionName,
    overrides,
    onChange,
    onClose,
}: ActionOverrideDialogProps) {
    const { t } = useTranslation();
    const [loadingDefault, setLoadingDefault] = useState(false);

    const fieldKey = actionKey === 'LocalRaid' ? 'localRaid' : actionKey === 'ArenaPvp' ? 'arenaPvp' : 'legendLeague';
    const settingsTab = actionKey === 'LocalRaid' ? 'social' : 'battle';
    const settingApiKey = actionKey === 'LocalRaid' ? 'localraid' : actionKey === 'ArenaPvp' ? 'battleleague' : 'legendleague';

    const currentOverride = overrides?.[fieldKey] ?? null;
    const isOverriding = currentOverride != null;

    const updateOverride = (value: LocalRaidConfig | PvpOption | null) => {
        const next: RoutineActionOverrides = { ...(overrides ?? {}), [fieldKey]: value };
        const hasAny = next.localRaid != null || next.arenaPvp != null || next.legendLeague != null;
        onChange(hasAny ? next : null);
    };

    const toggleOverride = async (enable: boolean) => {
        if (!enable) {
            updateOverride(null);
            return;
        }
        if (!userId) return;
        setLoadingDefault(true);
        try {
            const base = await settingsApi.getSetting<LocalRaidConfig | PvpOption>(userId, settingApiKey);
            const cloned = base
                ? (JSON.parse(JSON.stringify(base)) as LocalRaidConfig | PvpOption)
                : actionKey === 'LocalRaid' ? { ...new LocalRaidConfig() } : { ...new PvpOption() };
            updateOverride(cloned);
        } catch {
            updateOverride(actionKey === 'LocalRaid' ? { ...new LocalRaidConfig() } : { ...new PvpOption() });
        } finally {
            setLoadingDefault(false);
        }
    };

    // 防止用户切换 actionKey 时残留 loading 状态
    useEffect(() => {
        setLoadingDefault(false);
    }, [actionKey]);

    const raid = actionKey === 'LocalRaid' ? (currentOverride as LocalRaidConfig | null) : null;
    const pvp = actionKey !== 'LocalRaid' ? (currentOverride as PvpOption | null) : null;

    return (
        <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[560px]">
                <DialogHeader>
                    <DialogTitle>{actionName} · {t('AP_PARAMS')}</DialogTitle>
                    <DialogDescription>{t('RT_OVERRIDE_DESC')}</DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-1">
                    <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                        <div className="min-w-0">
                            <Label htmlFor="override-toggle" className="font-medium">{t('RT_OVERRIDE_ENABLE')}</Label>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                                {isOverriding ? t('RT_OVERRIDE_ON_HINT') : t('RT_OVERRIDE_OFF_HINT')}
                            </p>
                        </div>
                        {loadingDefault ? (
                            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                        ) : (
                            <Switch
                                id="override-toggle"
                                checked={isOverriding}
                                onCheckedChange={(v) => void toggleOverride(v)}
                            />
                        )}
                    </div>

                    {!isOverriding && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed bg-muted/30 p-3 text-xs text-muted-foreground">
                            <span>{t('RT_USING_DEFAULT_DETAIL')}</span>
                            <Button variant="outline" size="sm" asChild onClick={onClose}>
                                <Link to={`/settings?tab=${settingsTab}`}>
                                    {t('RT_GO_TO_DEFAULT_SETTINGS')}
                                    <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                                </Link>
                            </Button>
                        </div>
                    )}

                    {isOverriding && raid && (
                        <div className="space-y-3">
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="flex items-center justify-between rounded-lg border p-2.5">
                                    <Label className="text-xs">{t('RT_OV_SELF_CREATE')}</Label>
                                    <Switch
                                        checked={raid.selfCreateRoom}
                                        onCheckedChange={(v) => updateOverride({ ...raid, selfCreateRoom: v })}
                                    />
                                </div>
                                <div className="flex items-center justify-between rounded-lg border p-2.5">
                                    <Label className="text-xs">{t('RT_OV_HOST_WHEN_NO_ROOM')}</Label>
                                    <Switch
                                        checked={raid.hostWhenNoRoom}
                                        onCheckedChange={(v) => updateOverride({ ...raid, hostWhenNoRoom: v })}
                                    />
                                </div>
                                <div className="flex items-center justify-between rounded-lg border p-2.5">
                                    <Label className="text-xs">{t('RT_OV_DROP_LOWER')}</Label>
                                    <Switch
                                        checked={raid.dropToLowerQuest}
                                        onCheckedChange={(v) => updateOverride({ ...raid, dropToLowerQuest: v })}
                                    />
                                </div>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-1">
                                    <Label className="text-xs">{t('RT_OV_QUEST_LEVEL')}</Label>
                                    <Input
                                        type="number"
                                        min={0}
                                        value={raid.questLevel}
                                        onChange={(e) => updateOverride({ ...raid, questLevel: Math.max(0, Number(e.target.value) || 0) })}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">{t('RT_OV_WAIT_SECONDS')}</Label>
                                    <Input
                                        type="number"
                                        min={0}
                                        value={raid.waitSeconds}
                                        onChange={(e) => updateOverride({ ...raid, waitSeconds: Math.max(0, Number(e.target.value) || 0) })}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">{t('RT_OV_JOIN_WAIT')}</Label>
                                    <Input
                                        type="number"
                                        min={1}
                                        value={raid.joinWaitMinutes}
                                        onChange={(e) => updateOverride({ ...raid, joinWaitMinutes: Math.max(1, Number(e.target.value) || 1) })}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">{t('RT_OV_MAX_SOLO_LOSSES')}</Label>
                                    <Input
                                        type="number"
                                        min={0}
                                        value={raid.maxSoloLosses}
                                        onChange={(e) => updateOverride({ ...raid, maxSoloLosses: Math.max(0, Number(e.target.value) || 0) })}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">{t('RT_OV_MAX_TASK_MINUTES')}</Label>
                                    <Input
                                        type="number"
                                        min={1}
                                        value={raid.maxTaskMinutes}
                                        onChange={(e) => updateOverride({ ...raid, maxTaskMinutes: Math.max(1, Number(e.target.value) || 1) })}
                                    />
                                </div>
                            </div>
                            <p className="text-xs text-muted-foreground">{t('RT_OVERRIDE_INHERIT_LIST_NOTE')}</p>
                        </div>
                    )}

                    {isOverriding && pvp && (
                        <div className="space-y-3">
                            <div className="space-y-1.5">
                                <Label className="text-sm">{t('RT_OV_PVP_STRATEGY')}</Label>
                                <Select
                                    value={String(pvp.selectStrategy ?? TargetSelectStrategy.Random)}
                                    onValueChange={(v) => updateOverride({ ...pvp, selectStrategy: Number(v) as TargetSelectStrategy })}
                                >
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={String(TargetSelectStrategy.Random)}>{t('SETTINGS_BATTLE_STRATEGY_RANDOM')}</SelectItem>
                                        <SelectItem value={String(TargetSelectStrategy.LowestBattlePower)}>{t('SETTINGS_BATTLE_STRATEGY_LOWEST_BP')}</SelectItem>
                                        <SelectItem value={String(TargetSelectStrategy.HighestBattlePower)}>{t('SETTINGS_BATTLE_STRATEGY_HIGHEST_BP')}</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <p className="text-xs text-muted-foreground">{t('RT_OVERRIDE_INHERIT_LIST_NOTE')}</p>
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button onClick={onClose}>{t('AP_PARAM_CLOSE')}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
