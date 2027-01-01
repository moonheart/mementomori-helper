import { useEffect, useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useTranslation } from '@/hooks/useTranslation';
import { useToast } from '@/hooks/use-toast';
import type { AutopilotStepOptions } from '@/api/autopilot-service';
import { settingsApi } from '@/api/settings-service';
import type { ItemsConfig } from '@/api/generated/itemsConfig';
import { AutoUseItemType } from '@/api/generated/autoUseItemType';
import { ALL_ITEM_TYPES, optionKeyForStep } from '@/lib/autopilot-step-options';

interface StepOptionsDialogProps {
    userId?: number | null;
    stepKey: string;
    stepName: string;
    options: AutopilotStepOptions;
    onChange: (next: AutopilotStepOptions) => void;
    onReset: () => void;
    onClose: () => void;
}

function NumberField({ label, value, min = 0, max, step = 1, hint, onChange }: {
    label: string;
    value: number;
    min?: number;
    max?: number;
    step?: number;
    hint?: string;
    onChange: (value: number) => void;
}) {
    // 保留本地输入草稿，允许清空重输，在失焦时统一 clamp
    const [draft, setDraft] = useState(String(value));

    useEffect(() => {
        setDraft(String(value));
    }, [value]);

    const commit = (raw: string) => {
        const parsed = Number(raw);
        if (raw.trim() === '' || Number.isNaN(parsed)) {
            setDraft(String(value));
            return;
        }
        const clamped = Math.min(max ?? Number.MAX_SAFE_INTEGER, Math.max(min, parsed));
        setDraft(String(clamped));
        if (clamped !== value) onChange(clamped);
    };

    return (
        <div className="space-y-1.5">
            <Label className="text-sm">{label}</Label>
            <Input
                type="number"
                min={min}
                max={max}
                step={step}
                value={draft}
                onChange={(e) => {
                    const next = e.target.value;
                    setDraft(next);
                    if (next.trim() === '') return;
                    const parsed = Number(next);
                    if (!Number.isNaN(parsed) && parsed >= min && (max === undefined || parsed <= max)) {
                        onChange(parsed);
                    }
                }}
                onBlur={() => commit(draft)}
            />
            {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
    );
}

function ToggleField({ label, checked, hint, onChange }: {
    label: string;
    checked: boolean;
    hint?: string;
    onChange: (checked: boolean) => void;
}) {
    return (
        <div className="flex items-start gap-3 rounded-lg border p-3">
            <Switch checked={checked} onCheckedChange={onChange} />
            <div className="min-w-0">
                <Label className="leading-tight">{label}</Label>
                {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
            </div>
        </div>
    );
}

function MultiField({ label, values, labels, hint, onChange }: {
    label: string;
    values: string[];
    labels?: Record<string, string>;
    hint?: string;
    onChange: (values: string[]) => void;
}) {
    const toggle = (value: string, checked: boolean) => {
        onChange(checked ? [...new Set([...values, value])] : values.filter((v) => v !== value));
    };
    const entries: [string, string][] = labels
        ? Object.entries(labels)
        : values.map((v) => [v, v]);
    return (
        <div className="space-y-1.5">
            <Label className="text-sm">{label}</Label>
            {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
            <div className="grid grid-cols-2 gap-2 rounded-lg border p-3 sm:grid-cols-3">
                {entries.map(([value, text]) => (
                    <div key={value} className="flex items-center gap-2">
                        <Checkbox
                            id={`opt-${label}-${value}`}
                            checked={values.includes(value)}
                            onCheckedChange={(checked) => toggle(value, checked === true)}
                        />
                        <Label htmlFor={`opt-${label}-${value}`} className="text-sm font-normal leading-tight">
                            {text}
                        </Label>
                    </div>
                ))}
            </div>
        </div>
    );
}

export function StepOptionsDialog({ userId, stepKey, stepName, options, onChange, onReset, onClose }: StepOptionsDialogProps) {
    const { t } = useTranslation();
    const { toast } = useToast();
    const [sharedItems, setSharedItems] = useState<ItemsConfig | null>(null);

    useEffect(() => {
        if (stepKey !== 'AutoUseItems' || !userId) return;
        let cancelled = false;
        settingsApi.getSetting<ItemsConfig>(userId, 'items')
            .then((cfg) => { if (!cancelled) setSharedItems(cfg ?? { autoUseItemTypes: [] }); })
            .catch(() => { if (!cancelled) setSharedItems({ autoUseItemTypes: [] }); });
        return () => { cancelled = true; };
    }, [stepKey, userId]);

    const optionKey = optionKeyForStep(stepKey);
    if (!optionKey) return null;
    const current = options[optionKey] as unknown as Record<string, unknown>;
    const patch = (values: Record<string, unknown>) => {
        onChange({ ...options, [optionKey]: { ...current, ...values } } as unknown as AutopilotStepOptions);
    };

    const deckLabels = {
        Boss: t('AP_DECK_BOSS'),
        Auto: t('AP_DECK_AUTO'),
        Infinite: t('AP_DECK_INFINITE'),
    };
    const towerLabels = {
        Infinite: t('AUTO_TOWER_INFINITE'),
        Blue: t('AUTO_TOWER_BLUE'),
        Red: t('AUTO_TOWER_RED'),
        Green: t('AUTO_TOWER_GREEN'),
        Yellow: t('AUTO_TOWER_YELLOW'),
    };
    const kindLabels = {
        Legend: t('ACTION_LegendInheritance'),
        Matchless: t('ACTION_MatchlessInheritance'),
    };

    const itemTypeLabels = Object.fromEntries(
        ALL_ITEM_TYPES.map((name) => {
            const localized = t(`ITEM_TYPE_${name}`);
            return [name, localized !== `ITEM_TYPE_${name}` ? localized : name];
        }),
    );

    const selectedItemTypeNames = (sharedItems?.autoUseItemTypes ?? [])
        .map((enumVal) => AutoUseItemType[enumVal])
        .filter((name): name is string => Boolean(name) && name !== 'Others');

    const updateSharedItemTypes = async (names: string[]) => {
        if (!userId || sharedItems === null) return;
        const enumValues = names
            .map((name) => AutoUseItemType[name as keyof typeof AutoUseItemType])
            .filter((v): v is AutoUseItemType => typeof v === 'number');
        const next: ItemsConfig = { ...sharedItems, autoUseItemTypes: enumValues };
        setSharedItems(next);
        try {
            await settingsApi.saveSetting(userId, 'items', next);
        } catch (e) {
            toast({ title: t('AP_SAVE_FAILED'), description: String(e), variant: 'destructive' });
        }
    };

    return (
        <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[560px]">
                <DialogHeader>
                    <DialogTitle>{stepName} · {t('AP_PARAMS')}</DialogTitle>
                    <DialogDescription>{t('AP_PARAM_SAVED_HINT')}</DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-1">
                    {stepKey === 'AutoUseItems' && (
                        <>
                            {sharedItems === null ? (
                                <div className="rounded-lg border p-3 text-xs text-muted-foreground">...</div>
                            ) : (
                                <MultiField
                                    label={t('AP_P_ITEM_TYPES')}
                                    hint={t('RESOURCE_ITEMS_SHARED_AUTOPILOT_HINT')}
                                    values={selectedItemTypeNames}
                                    labels={itemTypeLabels}
                                    onChange={(v) => void updateSharedItemTypes(v)}
                                />
                            )}
                            <NumberField label={t('AP_P_MAX_ITERATIONS')} value={current.maxIterations as number} min={1} max={200}
                                onChange={(v) => patch({ maxIterations: v })} />
                        </>
                    )}

                    {stepKey === 'AutoPullGacha' && (
                        <>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <ToggleField label={t('AP_P_USE_TICKETS')} checked={current.useTickets as boolean}
                                    onChange={(v) => patch({ useTickets: v })} />
                                <ToggleField label={t('AP_SPEND_DIAMONDS')} hint={t('AP_SPEND_DIAMONDS_HINT')}
                                    checked={current.spendFreeDiamonds as boolean}
                                    onChange={(v) => patch({ spendFreeDiamonds: v })} />
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <NumberField label={t('AP_DIAMOND_RESERVE')} value={current.diamondReserve as number} min={0} step={500}
                                    hint={t('AP_DIAMOND_RESERVE_HINT')} onChange={(v) => patch({ diamondReserve: v })} />
                                <NumberField label={t('AP_MIN_PICKUP_TIER')} value={current.minPickupTier as number} min={0} max={5}
                                    hint="0-5 (3=A, 4=S, 5=SS)" onChange={(v) => patch({ minPickupTier: v })} />
                                <NumberField label={t('AP_SURPLUS')} value={current.surplusAbove as number} min={0} step={1000}
                                    hint={t('AP_SURPLUS_HINT')} onChange={(v) => patch({ surplusAbove: v })} />
                                <NumberField label={t('AP_P_MAX_DRAWS')} value={current.maxDraws as number} min={1} max={200}
                                    onChange={(v) => patch({ maxDraws: v })} />
                            </div>
                        </>
                    )}

                    {stepKey === 'SmartRankUp' && (
                        <div className="grid gap-3 sm:grid-cols-2">
                            <ToggleField label={t('AP_RANKUP_FODDER')} hint={t('AP_RANKUP_FODDER_HINT')}
                                checked={current.allowElementFodder as boolean}
                                onChange={(v) => patch({ allowElementFodder: v })} />
                            <NumberField label={t('AP_P_MAX_RANKUPS')} value={current.maxRankUps as number} min={1} max={500}
                                onChange={(v) => patch({ maxRankUps: v })} />
                        </div>
                    )}

                    {stepKey === 'AutoBuildTeam' && (
                        <MultiField label={t('AP_P_DECKS')} values={current.decks as string[]} labels={deckLabels}
                            onChange={(v) => patch({ decks: v })} />
                    )}

                    {stepKey === 'AutoFillLevelLink' && (
                        <div className="grid gap-3 sm:grid-cols-2">
                            <ToggleField label={t('AP_P_ALLOW_EVICT')} checked={current.allowEvict as boolean}
                                onChange={(v) => patch({ allowEvict: v })} />
                            <NumberField label={t('AP_P_MAX_EVICTIONS')} value={current.maxEvictions as number} min={0} max={50}
                                onChange={(v) => patch({ maxEvictions: v })} />
                        </div>
                    )}

                    {stepKey === 'AutoLevelUp' && (
                        <div className="grid gap-3 sm:grid-cols-2">
                            <ToggleField label={t('AP_REWARD_TICKETS')} hint={t('AP_REWARD_TICKETS_HINT')}
                                checked={current.useRewardTickets as boolean}
                                onChange={(v) => patch({ useRewardTickets: v })} />
                            <NumberField label={t('AP_P_MAX_TICKETS')} value={current.maxTickets as number} min={0} max={1000}
                                onChange={(v) => patch({ maxTickets: v })} />
                            <NumberField label={t('AP_P_GOLD_RESERVE')} value={current.goldReserve as number} min={0} step={100000}
                                onChange={(v) => patch({ goldReserve: v })} />
                        </div>
                    )}

                    {stepKey === 'AutoEquipBest' && (
                        <NumberField label={t('AP_P_MIN_POWER_GAIN')} value={current.minPowerGainPercent as number} min={0} max={100}
                            onChange={(v) => patch({ minPowerGainPercent: v })} />
                    )}

                    {stepKey === 'AutoReinforceTeam' && (
                        <div className="grid gap-3 sm:grid-cols-2">
                            <NumberField label={t('AP_P_MAX_ACTIONS')} value={current.maxActions as number} min={0} max={5000}
                                onChange={(v) => patch({ maxActions: v })} />
                            <NumberField label={t('AP_P_GOLD_RESERVE')} value={current.goldReserve as number} min={0} step={100000}
                                onChange={(v) => patch({ goldReserve: v })} />
                        </div>
                    )}

                    {stepKey === 'AutoInheritance' && (
                        <MultiField label={t('AP_P_INHERIT_KINDS')} values={current.kinds as string[]} labels={kindLabels}
                            onChange={(v) => patch({ kinds: v })} />
                    )}

                    {stepKey === 'AutoSphere' && (
                        <>
                            <div className="grid gap-3 sm:grid-cols-3">
                                <ToggleField label={t('AP_P_COMBINE_SPHERES')} checked={current.combine as boolean}
                                    onChange={(v) => patch({ combine: v })} />
                                <ToggleField label={t('AP_P_UNLOCK_SLOTS')} checked={current.unlockSlots as boolean}
                                    onChange={(v) => patch({ unlockSlots: v })} />
                                <ToggleField label={t('AP_P_SOCKET_SPHERES')} checked={current.socket as boolean}
                                    onChange={(v) => patch({ socket: v })} />
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <NumberField label={t('AP_P_COMPOSE_GOLD_RESERVE')} value={current.composeGoldReserve as number} min={0} step={100000}
                                    onChange={(v) => patch({ composeGoldReserve: v })} />
                                <NumberField label={t('AP_P_MAX_COMPOSE_LEVEL')} value={current.maxComposeLevel as number} min={1} max={15}
                                    onChange={(v) => patch({ maxComposeLevel: v })} />
                            </div>
                        </>
                    )}

                    {stepKey === 'AutoClimbQuest' && (
                        <>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <NumberField label={t('AP_P_MAX_FIGHTS')} value={current.maxFights as number} min={1} max={500}
                                    onChange={(v) => patch({ maxFights: v })} />
                                <NumberField label={t('AP_P_MAX_LOSSES')} value={current.maxLosses as number} min={1} max={100}
                                    onChange={(v) => patch({ maxLosses: v })} />
                                <NumberField label={t('AP_P_FIGHT_DELAY')} value={current.fightDelayMs as number} min={0} max={60000} step={100}
                                    onChange={(v) => patch({ fightDelayMs: v })} />
                                <NumberField label={t('AP_P_TARGET_QUEST')} value={current.targetQuestId as number} min={0}
                                    onChange={(v) => patch({ targetQuestId: v })} />
                            </div>
                            <ToggleField label={t('AP_UPLOAD_CLEARS')} hint={t('AP_UPLOAD_CLEARS_HINT')}
                                checked={current.uploadClears as boolean}
                                onChange={(v) => patch({ uploadClears: v })} />
                        </>
                    )}

                    {stepKey === 'AutoClimbTower' && (
                        <>
                            <MultiField label={t('AP_P_TOWER_TYPES')} values={current.towerTypes as string[]} labels={towerLabels}
                                onChange={(v) => patch({ towerTypes: v })} />
                            <div className="grid gap-3 sm:grid-cols-2">
                                <NumberField label={t('AP_P_MAX_FIGHTS')} value={current.maxFights as number} min={1} max={500}
                                    onChange={(v) => patch({ maxFights: v })} />
                                <NumberField label={t('AP_P_MAX_LOSSES')} value={current.maxLosses as number} min={1} max={100}
                                    onChange={(v) => patch({ maxLosses: v })} />
                                <NumberField label={t('AP_P_FIGHT_DELAY')} value={current.fightDelayMs as number} min={0} max={60000} step={100}
                                    onChange={(v) => patch({ fightDelayMs: v })} />
                                <NumberField label={t('AP_P_ELEMENT_DAILY_LIMIT')} value={current.elementDailyLimit as number} min={1} max={10}
                                    onChange={(v) => patch({ elementDailyLimit: v })} />
                                <NumberField label={t('AP_P_TARGET_FLOOR')} value={current.targetFloor as number} min={0}
                                    onChange={(v) => patch({ targetFloor: v })} />
                            </div>
                        </>
                    )}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={onReset}>{t('AP_PARAM_RESET')}</Button>
                    <Button onClick={onClose}>{t('AP_PARAM_CLOSE')}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
