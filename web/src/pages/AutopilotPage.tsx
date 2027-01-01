import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import {
    DndContext,
    KeyboardSensor,
    PointerSensor,
    TouchSensor,
    closestCenter,
    useSensor,
    useSensors,
    type DragEndEvent,
} from '@dnd-kit/core';
import {
    SortableContext,
    arrayMove,
    rectSortingStrategy,
    sortableKeyboardCoordinates,
    useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
    Activity,
    Copy,
    ExternalLink,
    GripVertical,
    HelpCircle,
    Loader2,
    Play,
    Plus,
    RefreshCcw,
    Save,
    SlidersHorizontal,
    Square,
    Trash2,
    UsersRound,
    X,
} from 'lucide-react';
import { useAccountStore } from '@/store/accountStore';
import { useToast } from '@/hooks/use-toast';
import { useTranslation } from '@/hooks/useTranslation';
import { autopilotApi, type AutopilotStepOptions, type GrowthEvent, type ProgressSnapshot } from '@/api/autopilot-service';
import {
    routinesApi,
    type AutomationRoutine,
    type AutomationRoutineSet,
    type RoutineActionCatalogItem,
    type RoutineTemplateInfo,
} from '@/api/routines-service';
import { jobsApi, type AccountExecutionInfo } from '@/api/jobs-service';
import { settingsApi } from '@/api/settings-service';
import type { ItemsConfig } from '@/api/generated/itemsConfig';
import { GrowthFeed } from '@/components/autopilot/GrowthFeed';
import { ProgressChart } from '@/components/autopilot/ProgressChart';
import { StepOptionsDialog } from '@/components/autopilot/StepOptionsDialog';
import { ActionOverrideDialog } from '@/components/autopilot/ActionOverrideDialog';
import { CronPicker } from '@/components/settings/CronPicker';
import { AccountPickerDialog } from '@/components/settings/AccountPickerDialog';
import { DEFAULT_STEP_OPTIONS, cloneStepOptions, optionKeyForStep } from '@/lib/autopilot-step-options';
import { cn } from '@/lib/utils';

const categoryBadgeStyle: Record<string, string> = {
    routine: 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400',
    growth: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    timed: 'border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-400',
    custom: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400',
};

const riskBadgeStyle: Record<string, string> = {
    safe: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    balanced: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400',
    risky: 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-400',
};

interface SortableActionRowProps {
    sortableId: string;
    actionKey: string;
    label: string;
    note?: string;
    sourceBadge?: { text: string; overridden?: boolean };
    index: number;
    hasOptions: boolean;
    supportsOverride: boolean;
    settingsTab?: string | null;
    onOpenHelp: (key: string) => void;
    onOpenParams: (key: string) => void;
    onOpenOverride: (key: 'LocalRaid' | 'ArenaPvp' | 'LegendLeague') => void;
    onRunStep: (key: string) => void;
    onRemove: (index: number) => void;
}

function SortableActionRow({
    sortableId,
    actionKey,
    label,
    note,
    sourceBadge,
    index,
    hasOptions,
    supportsOverride,
    settingsTab,
    onOpenHelp,
    onOpenParams,
    onOpenOverride,
    onRunStep,
    onRemove,
}: SortableActionRowProps) {
    const { t } = useTranslation();
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: sortableId });
    const style = { transform: CSS.Transform.toString(transform), transition };

    return (
        <li
            ref={setNodeRef}
            style={style}
            className={cn(
                'flex items-center gap-2 rounded-lg border bg-card p-2 transition-shadow',
                isDragging && 'z-20 opacity-80 shadow-lg ring-2 ring-primary/60',
            )}
        >
            <button
                type="button"
                className="flex h-7 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground hover:text-foreground active:cursor-grabbing"
                aria-label={t('AP_DRAG_HANDLE')}
                {...attributes}
                {...listeners}
            >
                <GripVertical className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="w-5 shrink-0 text-xs tabular-nums text-muted-foreground">{index + 1}</span>
            <div className="min-w-0 flex-1 leading-tight">
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-medium">{label}</span>
                    {sourceBadge && (
                        <span className={cn(
                            'rounded-[3px] border px-1 py-0.2 text-[10px]',
                            sourceBadge.overridden
                                ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400'
                                : 'border-border bg-muted/60 text-muted-foreground',
                        )}>
                            {sourceBadge.text}
                        </span>
                    )}
                </div>
                {note && <span className="block text-xs text-amber-600 dark:text-amber-400">{note}</span>}
            </div>
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground" onClick={() => onOpenHelp(actionKey)} title={t('RT_ACTION_HELP')} aria-label={t('RT_ACTION_HELP')}>
                <HelpCircle className="h-3.5 w-3.5" />
            </Button>
            {hasOptions && (
                <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => onOpenParams(actionKey)} title={t('AP_PARAMS')}>
                    <SlidersHorizontal className="h-4 w-4" />
                </Button>
            )}
            {!hasOptions && supportsOverride && (
                <Button
                    variant="ghost"
                    size="icon"
                    className={cn('h-8 w-8 shrink-0', sourceBadge?.overridden && 'text-amber-600 dark:text-amber-400')}
                    onClick={() => onOpenOverride(actionKey as 'LocalRaid' | 'ArenaPvp' | 'LegendLeague')}
                    title={t('RT_OVERRIDE_ENABLE')}
                >
                    <SlidersHorizontal className="h-4 w-4" />
                </Button>
            )}
            {!hasOptions && !supportsOverride && settingsTab && (
                <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground" asChild title={t('RT_GO_TO_DEFAULT_SETTINGS')}>
                    <Link to={`/settings?tab=${settingsTab}`}>
                        <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                </Button>
            )}
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => onRunStep(actionKey)} title={t('AP_RUN_STEP')}>
                <Play className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive" onClick={() => onRemove(index)} title={t('RT_REMOVE_ACTION')}>
                <X className="h-4 w-4" />
            </Button>
        </li>
    );
}

export function AutopilotPage() {
    const { t } = useTranslation();
    const { toast } = useToast();
    const { currentAccountId: userId, accounts } = useAccountStore();

    const [routineSet, setRoutineSet] = useState<AutomationRoutineSet | null>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [catalog, setCatalog] = useState<RoutineActionCatalogItem[]>([]);
    const [templates, setTemplates] = useState<RoutineTemplateInfo[]>([]);
    const [events, setEvents] = useState<GrowthEvent[]>([]);
    const [snapshots, setSnapshots] = useState<ProgressSnapshot[]>([]);
    const [runningTask, setRunningTask] = useState<AccountExecutionInfo | null>(null);
    const [nextRunMap, setNextRunMap] = useState<Record<string, string>>({});
    const [itemsWhitelistCount, setItemsWhitelistCount] = useState<number | null>(null);

    const [dirty, setDirty] = useState(false);
    const [saving, setSaving] = useState(false);
    const [stopping, setStopping] = useState(false);
    const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
    const [actionPickerOpen, setActionPickerOpen] = useState(false);
    const [helpActionKey, setHelpActionKey] = useState<string | null>(null);
    const [paramStepKey, setParamStepKey] = useState<string | null>(null);
    const [overrideActionKey, setOverrideActionKey] = useState<'LocalRaid' | 'ArenaPvp' | 'LegendLeague' | null>(null);
    const [forceRunTarget, setForceRunTarget] = useState<{ routineId: string; step?: string } | null>(null);
    const [syncMode, setSyncMode] = useState<'all' | 'one' | null>(null);

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );

    const catalogMap = useMemo(() => new Map(catalog.map((c) => [c.key, c])), [catalog]);

    const actionLabel = useCallback((key: string) => {
        const apKey = `AP_STEP_${key}`;
        const apVal = t(apKey);
        if (apVal !== apKey) return apVal;
        const actKey = `ACTION_${key}`;
        const actVal = t(actKey);
        return actVal !== actKey ? actVal : key;
    }, [t]);

    const actionDesc = useCallback((key: string) => {
        const descKey = `ACT_DESC_${key}`;
        const val = t(descKey);
        return val !== descKey ? val : '';
    }, [t]);

    const routineTitle = useCallback((r: AutomationRoutine) => {
        if (r.name && r.name.trim().length > 0) return r.name;
        if (r.nameKey) {
            const val = t(r.nameKey);
            if (val !== r.nameKey) return val;
        }
        return r.id;
    }, [t]);

    const loadItemsCount = useCallback(async () => {
        if (!userId) return;
        try {
            const cfg = await settingsApi.getSetting<ItemsConfig>(userId, 'items');
            setItemsWhitelistCount((cfg?.autoUseItemTypes ?? []).filter((x) => x !== 0).length);
        } catch {
            setItemsWhitelistCount(null);
        }
    }, [userId]);

    const loadHistory = useCallback(async () => {
        if (!userId) return;
        const [e, s, plan, statuses] = await Promise.all([
            autopilotApi.getEvents(userId),
            autopilotApi.getSnapshots(userId),
            jobsApi.getEffectivePlan(userId).catch(() => null),
            jobsApi.getStatus(userId).catch(() => []),
        ]);
        setEvents(e);
        setSnapshots(s);
        setRunningTask(plan?.runningTask ?? null);
        const map: Record<string, string> = {};
        for (const st of statuses) {
            if (st.jobType?.startsWith('RoutineJob-') && st.nextRunTime) {
                map[st.jobType.slice('RoutineJob-'.length)] = String(st.nextRunTime);
            }
        }
        setNextRunMap(map);
    }, [userId]);

    useEffect(() => {
        if (!userId) return;
        let cancelled = false;
        Promise.all([
            routinesApi.getCatalog().catch(() => []),
            routinesApi.getTemplates().catch(() => []),
            routinesApi.getRoutines(userId),
        ]).then(([cat, tpls, set]) => {
            if (cancelled) return;
            setCatalog(cat);
            setTemplates(tpls);
            setRoutineSet(set);
            setSelectedId((prev) =>
                prev && set.routines.some((r) => r.id === prev)
                    ? prev
                    : (set.routines.find((r) => r.category === 'growth')?.id ?? set.routines[0]?.id ?? null),
            );
            setDirty(false);
        });
        void loadItemsCount();
        void loadHistory();
        return () => { cancelled = true; };
    }, [userId, loadHistory, loadItemsCount]);

    useEffect(() => {
        const id = setInterval(() => { void loadHistory(); }, 15000);
        return () => clearInterval(id);
    }, [loadHistory]);

    const selected = routineSet?.routines.find((r) => r.id === selectedId) ?? routineSet?.routines[0] ?? null;

    const patchRoutine = (id: string, patch: Partial<AutomationRoutine>) => {
        setRoutineSet((prev) => {
            if (!prev) return prev;
            return {
                ...prev,
                routines: prev.routines.map((r) => (r.id === id ? { ...r, ...patch } : r)),
            };
        });
        setDirty(true);
    };

    const addRoutineFromTemplate = (tpl: RoutineTemplateInfo) => {
        const id = `${tpl.id}-${Math.random().toString(36).slice(2, 6)}`;
        const created: AutomationRoutine = {
            id,
            name: '',
            nameKey: tpl.nameKey,
            category: tpl.category,
            enabled: true,
            cron: tpl.defaultCron,
            steps: [...tpl.steps],
            repeatAfterClimb: [...tpl.repeatAfterClimb],
            recordSnapshot: tpl.recordSnapshot,
            stepOptions: cloneStepOptions(tpl.stepOptions ?? DEFAULT_STEP_OPTIONS),
            templateId: tpl.id,
        };
        setRoutineSet((prev) => prev ? { ...prev, routines: [...prev.routines, created] } : prev);
        setSelectedId(id);
        setDirty(true);
        setTemplateDialogOpen(false);
    };

    const addBlankRoutine = () => {
        const id = `custom-${Math.random().toString(36).slice(2, 8)}`;
        const created: AutomationRoutine = {
            id,
            name: t('RT_NEW_CUSTOM_NAME'),
            nameKey: null,
            category: 'custom',
            enabled: true,
            cron: '0 30 * ? * *',
            steps: [],
            repeatAfterClimb: [],
            recordSnapshot: false,
            stepOptions: cloneStepOptions(DEFAULT_STEP_OPTIONS),
            templateId: null,
        };
        setRoutineSet((prev) => prev ? { ...prev, routines: [...prev.routines, created] } : prev);
        setSelectedId(id);
        setDirty(true);
        setTemplateDialogOpen(false);
    };

    const duplicateRoutine = (r: AutomationRoutine) => {
        const id = `${r.id}-copy-${Math.random().toString(36).slice(2, 5)}`;
        const copy: AutomationRoutine = {
            ...r,
            id,
            name: `${routineTitle(r)} (${t('RT_COPY_SUFFIX')})`,
            nameKey: null,
            steps: [...r.steps],
            repeatAfterClimb: [...r.repeatAfterClimb],
            stepOptions: cloneStepOptions(r.stepOptions ?? DEFAULT_STEP_OPTIONS),
            actionOverrides: r.actionOverrides ? JSON.parse(JSON.stringify(r.actionOverrides)) : null,
        };
        setRoutineSet((prev) => prev ? { ...prev, routines: [...prev.routines, copy] } : prev);
        setSelectedId(id);
        setDirty(true);
    };

    const deleteRoutine = (id: string) => {
        setRoutineSet((prev) => {
            if (!prev) return prev;
            const next = prev.routines.filter((r) => r.id !== id);
            if (selectedId === id) setSelectedId(next[0]?.id ?? null);
            return { ...prev, routines: next };
        });
        setDirty(true);
    };

    const saveAll = async (): Promise<boolean> => {
        if (!userId || !routineSet || saving) return false;
        setSaving(true);
        try {
            const saved = await routinesApi.saveRoutines(userId, routineSet);
            setRoutineSet(saved);
            setDirty(false);
            toast({ title: t('AP_SAVED') });
            void loadHistory();
            return true;
        } catch (e) {
            const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? String(e);
            toast({ title: t('AP_SAVE_FAILED'), description: msg, variant: 'destructive' });
            return false;
        } finally {
            setSaving(false);
        }
    };

    const runRoutine = async (routineId: string, step?: string, force = false) => {
        if (!userId) return;
        if (dirty) {
            const savedOk = await saveAll();
            if (!savedOk) return;
        }
        try {
            await routinesApi.runRoutine(userId, routineId, step, force);
            toast({ title: t('AP_STARTED'), description: t('AP_STARTED_DESC') });
            window.setTimeout(() => { void loadHistory(); }, 800);
        } catch (e) {
            const status = (e as { response?: { status?: number } })?.response?.status;
            if (status === 409 && !force) {
                setForceRunTarget({ routineId, step });
                return;
            }
            toast({ title: t('AP_RUN_FAILED'), description: String(e), variant: 'destructive' });
        }
    };

    const syncToAccounts = async (targetIds: number[]) => {
        if (!routineSet || targetIds.length === 0) return;
        try {
            if (syncMode === 'all') {
                await Promise.all(targetIds.map((id) => routinesApi.saveRoutines(id, routineSet)));
            } else if (syncMode === 'one' && selected) {
                const cloned: AutomationRoutine = JSON.parse(JSON.stringify(selected));
                await Promise.all(targetIds.map(async (id) => {
                    const targetSet = await routinesApi.getRoutines(id);
                    const exists = targetSet.routines.some((r) => r.id === cloned.id);
                    const nextRoutines = exists
                        ? targetSet.routines.map((r) => (r.id === cloned.id ? cloned : r))
                        : [...targetSet.routines, cloned];
                    await routinesApi.saveRoutines(id, { ...targetSet, routines: nextRoutines });
                }));
            }
            toast({ title: t('RT_SYNC_SUCCESS', [targetIds.length]) });
        } catch (e) {
            toast({ title: t('AP_SAVE_FAILED'), description: String(e), variant: 'destructive' });
        }
    };

    const formatNextRun = (iso?: string) => {
        if (!iso) return null;
        const d = dayjs(iso);
        if (!d.isValid()) return null;
        return d.isSame(dayjs(), 'day') ? d.format('HH:mm') : d.format('MM-DD HH:mm');
    };

    const stopAll = async () => {
        if (!userId || stopping) return;
        setStopping(true);
        try {
            const res = await routinesApi.stopRoutines(userId);
            toast({ title: res.stopped ? t('AP_STOPPED') : t('AP_NOT_RUNNING') });
            window.setTimeout(() => { void loadHistory(); }, 600);
        } catch (e) {
            toast({ title: t('AP_RUN_FAILED'), description: String(e), variant: 'destructive' });
        } finally {
            setStopping(false);
        }
    };

    const handleDragEnd = (event: DragEndEvent) => {
        if (!selected) return;
        const { active, over } = event;
        if (!over || active.id === over.id) return;
        const oldIdx = Number(String(active.id).replace('step-', ''));
        const newIdx = Number(String(over.id).replace('step-', ''));
        if (Number.isNaN(oldIdx) || Number.isNaN(newIdx) || oldIdx < 0 || newIdx < 0 || oldIdx === newIdx) return;
        patchRoutine(selected.id, { steps: arrayMove(selected.steps, oldIdx, newIdx) });
    };

    const appendActionToSelected = (actionKey: string) => {
        if (!selected) return;
        patchRoutine(selected.id, { steps: [...selected.steps, actionKey] });
    };

    const removeActionAt = (index: number) => {
        if (!selected) return;
        patchRoutine(selected.id, { steps: selected.steps.filter((_, i) => i !== index) });
    };

    if (!routineSet) {
        return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
    }

    const isRunningRoutine = runningTask?.operation === 'RoutineJob' || runningTask?.operation === 'AutopilotJob';

    return (
        <div className="mx-auto max-w-[1400px] space-y-4">
            <PageHeader title={t('RT_PAGE_TITLE')} />

            {runningTask && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm">
                    <div className="flex items-center gap-2">
                        <Activity className="h-4 w-4 animate-pulse text-primary" />
                        <span>{t('AUTO_RUNNING_TASK', [runningTask.operation])}</span>
                    </div>
                    {isRunningRoutine && (
                        <Button size="sm" variant="destructive" disabled={stopping} onClick={() => void stopAll()}>
                            {stopping ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Square className="mr-1.5 h-3.5 w-3.5" />}
                            {t('AP_STOP_NOW')}
                        </Button>
                    )}
                </div>
            )}

            <div className="grid gap-4 lg:grid-cols-12">
                {/* 左侧: 统一策略列表 */}
                <Card className="lg:col-span-4">
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                        <div>
                            <CardTitle className="text-base">{t('RT_LIST_TITLE')}</CardTitle>
                            <CardDescription className="text-xs">{t('RT_LIST_DESC')}</CardDescription>
                        </div>
                        <div className="flex shrink-0 gap-1.5">
                            {accounts.length > 1 && (
                                <Button size="sm" variant="outline" onClick={() => setSyncMode('all')} title={t('RT_SYNC_ALL_TITLE')}>
                                    <UsersRound className="h-4 w-4" />
                                </Button>
                            )}
                            <Button size="sm" variant="outline" onClick={() => setTemplateDialogOpen(true)}>
                                <Plus className="mr-1 h-4 w-4" />{t('RT_ADD_BTN')}
                            </Button>
                            <Button size="sm" onClick={() => void saveAll()} disabled={!dirty || saving}>
                                {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />}
                                {t('AP_SAVE')}
                            </Button>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-2">
                        {routineSet.routines.map((r) => {
                            const active = selected?.id === r.id;
                            return (
                                <div
                                    key={r.id}
                                    onClick={() => setSelectedId(r.id)}
                                    className={cn(
                                        'flex cursor-pointer items-center justify-between gap-2 rounded-lg border p-2.5 transition-colors',
                                        active ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/40',
                                        !r.enabled && 'opacity-70',
                                    )}
                                >
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="truncate text-sm font-medium">{routineTitle(r)}</span>
                                            <span className={cn(
                                                'rounded-[3px] border px-1.5 py-0.5 text-[10px]',
                                                categoryBadgeStyle[r.category] ?? categoryBadgeStyle.custom,
                                            )}>
                                                {t(`RT_CAT_${r.category.toUpperCase()}`)}
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                                            <code className="rounded bg-muted px-1 py-0.5">{r.cron}</code>
                                            <span>{r.steps.length} {t('RT_STEPS_UNIT')}</span>
                                            {r.enabled && formatNextRun(nextRunMap[r.id]) && (
                                                <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                                                    {t('RT_NEXT_RUN', [formatNextRun(nextRunMap[r.id])!])}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-7 w-7"
                                            title={t('AP_RUN_NOW')}
                                            onClick={() => void runRoutine(r.id)}
                                        >
                                            <Play className="h-3.5 w-3.5" />
                                        </Button>
                                        <Switch
                                            checked={r.enabled}
                                            onCheckedChange={(v) => patchRoutine(r.id, { enabled: v })}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                        {routineSet.routines.length === 0 && (
                            <p className="py-8 text-center text-sm text-muted-foreground">{t('RT_EMPTY_LIST')}</p>
                        )}
                    </CardContent>
                </Card>

                {/* 右侧: 当前选中策略编辑器 */}
                <Card className="lg:col-span-8">
                    {selected ? (
                        <>
                            <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
                                <div className="space-y-1">
                                    <CardTitle className="text-base">{routineTitle(selected)}</CardTitle>
                                    <CardDescription className="text-xs">{t('RT_EDITOR_DESC')}</CardDescription>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                    <Button size="sm" variant="outline" onClick={() => void runRoutine(selected.id)}>
                                        <Play className="mr-1.5 h-3.5 w-3.5" />{t('AP_RUN_NOW')}
                                    </Button>
                                    {accounts.length > 1 && (
                                        <Button size="sm" variant="outline" onClick={() => setSyncMode('one')} title={t('RT_SYNC_ONE_TITLE')}>
                                            <UsersRound className="mr-1.5 h-3.5 w-3.5" />{t('RT_SYNC_BTN')}
                                        </Button>
                                    )}
                                    <Button size="sm" variant="outline" onClick={() => duplicateRoutine(selected)} title={t('RT_DUPLICATE')}>
                                        <Copy className="mr-1.5 h-3.5 w-3.5" />{t('RT_DUPLICATE')}
                                    </Button>
                                    <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" onClick={() => deleteRoutine(selected.id)}>
                                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />{t('RT_DELETE')}
                                    </Button>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-5">
                                <div className="grid gap-3 sm:grid-cols-3">
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label className="text-xs">{t('RT_NAME_LABEL')}</Label>
                                        <Input
                                            value={selected.name || routineTitle(selected)}
                                            onChange={(e) => patchRoutine(selected.id, { name: e.target.value, nameKey: null })}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-xs">{t('RT_CATEGORY_LABEL')}</Label>
                                        <Select
                                            value={selected.category}
                                            onValueChange={(v) => patchRoutine(selected.id, { category: v })}
                                        >
                                            <SelectTrigger><SelectValue /></SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="routine">{t('RT_CAT_ROUTINE')}</SelectItem>
                                                <SelectItem value="growth">{t('RT_CAT_GROWTH')}</SelectItem>
                                                <SelectItem value="timed">{t('RT_CAT_TIMED')}</SelectItem>
                                                <SelectItem value="custom">{t('RT_CAT_CUSTOM')}</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <div className="space-y-2 rounded-lg border p-3">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex items-center gap-2">
                                            <Switch
                                                id="selected-routine-enabled"
                                                checked={selected.enabled}
                                                onCheckedChange={(v) => patchRoutine(selected.id, { enabled: v })}
                                            />
                                            <Label htmlFor="selected-routine-enabled" className="text-sm">{t('AP_ENABLED')}</Label>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Switch
                                                id="selected-routine-snapshot"
                                                checked={selected.recordSnapshot}
                                                onCheckedChange={(v) => patchRoutine(selected.id, { recordSnapshot: v })}
                                            />
                                            <Label htmlFor="selected-routine-snapshot" className="text-xs text-muted-foreground">
                                                {t('RT_RECORD_SNAPSHOT')}
                                            </Label>
                                        </div>
                                    </div>
                                    <div className="pt-1">
                                        <CronPicker
                                            value={selected.cron}
                                            onChange={(cron) => patchRoutine(selected.id, { cron })}
                                            accountId={userId}
                                        />
                                    </div>
                                </div>

                                <Separator />

                                <div className="space-y-3">
                                    <div className="flex items-center justify-between">
                                        <h4 className="text-sm font-semibold text-muted-foreground">
                                            {t('AP_STEPS')} ({selected.steps.length})
                                        </h4>
                                        <Button size="sm" variant="secondary" onClick={() => setActionPickerOpen(true)}>
                                            <Plus className="mr-1 h-4 w-4" />{t('RT_ADD_ACTION')}
                                        </Button>
                                    </div>

                                    {selected.steps.length === 0 ? (
                                        <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
                                            {t('RT_NO_ACTIONS')}
                                        </p>
                                    ) : (
                                        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                                            <SortableContext items={selected.steps.map((_, i) => `step-${i}`)} strategy={rectSortingStrategy}>
                                                <ol className="grid gap-2 sm:grid-cols-2">
                                                    {selected.steps.map((key, idx) => {
                                                        const meta = catalogMap.get(key);
                                                        let note: string | undefined;
                                                        if (meta?.risky) {
                                                            const noteKey = `AP_STEP_${key}_NOTE`;
                                                            const noteVal = t(noteKey);
                                                            if (noteVal !== noteKey) note = noteVal;
                                                        }
                                                        if (key === 'AutoUseItems' && itemsWhitelistCount === 0) {
                                                            note = t('AP_USE_ITEMS_EMPTY_WARN');
                                                        }
                                                        const hasOverride =
                                                            (key === 'LocalRaid' && selected.actionOverrides?.localRaid != null)
                                                            || (key === 'ArenaPvp' && selected.actionOverrides?.arenaPvp != null)
                                                            || (key === 'LegendLeague' && selected.actionOverrides?.legendLeague != null);
                                                        const sourceBadge = meta?.supportsOverride
                                                            ? { text: hasOverride ? t('RT_BADGE_OVERRIDE') : t('RT_BADGE_DEFAULT'), overridden: hasOverride }
                                                            : (!meta?.hasOptions && meta?.settingsTab
                                                                ? { text: t('RT_BADGE_DEFAULT'), overridden: false }
                                                                : undefined);
                                                        const sortableId = `step-${idx}`;
                                                        return (
                                                            <SortableActionRow
                                                                key={sortableId}
                                                                sortableId={sortableId}
                                                                actionKey={key}
                                                                label={actionLabel(key)}
                                                                note={note}
                                                                sourceBadge={sourceBadge}
                                                                index={idx}
                                                                hasOptions={Boolean(meta?.hasOptions)}
                                                                supportsOverride={Boolean(meta?.supportsOverride)}
                                                                settingsTab={meta?.settingsTab}
                                                                onOpenHelp={setHelpActionKey}
                                                                onOpenParams={setParamStepKey}
                                                                onOpenOverride={setOverrideActionKey}
                                                                onRunStep={(k) => void runRoutine(selected.id, k)}
                                                                onRemove={removeActionAt}
                                                            />
                                                        );
                                                    })}
                                                </ol>
                                            </SortableContext>
                                        </DndContext>
                                    )}
                                </div>
                            </CardContent>
                        </>
                    ) : (
                        <CardContent className="py-12 text-center text-sm text-muted-foreground">
                            {t('RT_SELECT_HINT')}
                        </CardContent>
                    )}
                </Card>
            </div>

            {/* 成长曲线 & 成长记录 */}
            <div className="grid gap-6 lg:grid-cols-5">
                <Card className="lg:col-span-2">
                    <CardHeader>
                        <CardTitle className="text-base">{t('AP_PROGRESS')}</CardTitle>
                        <CardDescription>{t('AP_PROGRESS_DESC')}</CardDescription>
                    </CardHeader>
                    <CardContent><ProgressChart snapshots={snapshots} /></CardContent>
                </Card>
                <Card className="lg:col-span-3">
                    <CardHeader className="flex flex-row items-center justify-between space-y-0">
                        <div className="space-y-1">
                            <CardTitle className="text-base">{t('AP_HISTORY')}</CardTitle>
                            <CardDescription>{t('AP_HISTORY_DESC')}</CardDescription>
                        </div>
                        <Button variant="ghost" size="icon" onClick={() => void loadHistory()} aria-label={t('AP_REFRESH')}>
                            <RefreshCcw className="h-4 w-4" />
                        </Button>
                    </CardHeader>
                    <CardContent className="max-h-[480px] overflow-y-auto">
                        <GrowthFeed events={events} />
                    </CardContent>
                </Card>
            </div>

            {/* 本策略独立的步骤参数弹窗 */}
            {selected && paramStepKey && (() => {
                const optionKey = optionKeyForStep(paramStepKey);
                if (!optionKey) return null;
                const currentOptions = selected.stepOptions ?? cloneStepOptions(DEFAULT_STEP_OPTIONS);
                return (
                    <StepOptionsDialog
                        userId={userId}
                        stepKey={paramStepKey}
                        stepName={actionLabel(paramStepKey)}
                        options={currentOptions}
                        onChange={(next: AutopilotStepOptions) => patchRoutine(selected.id, { stepOptions: next })}
                        onReset={() => {
                            const defaults = cloneStepOptions(DEFAULT_STEP_OPTIONS);
                            patchRoutine(selected.id, {
                                stepOptions: {
                                    ...currentOptions,
                                    [optionKey]: defaults[optionKey],
                                } as AutopilotStepOptions,
                            });
                        }}
                        onClose={() => {
                            const closedKey = paramStepKey;
                            setParamStepKey(null);
                            if (closedKey === 'AutoUseItems') void loadItemsCount();
                        }}
                    />
                );
            })()}

            {/* 策略级可选覆写弹窗 (LocalRaid / ArenaPvp / LegendLeague) */}
            {selected && overrideActionKey && (
                <ActionOverrideDialog
                    userId={userId}
                    actionKey={overrideActionKey}
                    actionName={actionLabel(overrideActionKey)}
                    overrides={selected.actionOverrides}
                    onChange={(next) => patchRoutine(selected.id, { actionOverrides: next })}
                    onClose={() => setOverrideActionKey(null)}
                />
            )}

            {/* 内置模板库弹窗 */}
            <Dialog open={templateDialogOpen} onOpenChange={setTemplateDialogOpen}>
                <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[760px]">
                    <DialogHeader>
                        <DialogTitle>{t('RT_TEMPLATE_GALLERY_TITLE')}</DialogTitle>
                        <DialogDescription>{t('RT_TEMPLATE_GALLERY_DESC')}</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                        <div className="flex justify-end">
                            <Button variant="outline" size="sm" onClick={addBlankRoutine}>
                                <Plus className="mr-1.5 h-4 w-4" />{t('RT_ADD_BLANK')}
                            </Button>
                        </div>
                        <Tabs defaultValue="growth">
                            <TabsList className="grid w-full grid-cols-3">
                                <TabsTrigger value="growth">{t('RT_CAT_GROWTH')}</TabsTrigger>
                                <TabsTrigger value="routine">{t('RT_CAT_ROUTINE')}</TabsTrigger>
                                <TabsTrigger value="timed">{t('RT_CAT_TIMED')}</TabsTrigger>
                            </TabsList>
                            {(['growth', 'routine', 'timed'] as const).map((cat) => (
                                <TabsContent key={cat} value={cat} className="mt-3">
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        {templates.filter((x) => x.category === cat).map((tpl) => (
                                            <div key={tpl.id} className="flex flex-col gap-2 rounded-lg border p-3">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="font-medium leading-tight">{t(tpl.nameKey)}</span>
                                                    <span className={cn(
                                                        'rounded-[3px] border px-1.5 py-0.5 text-[10px]',
                                                        riskBadgeStyle[tpl.risk] ?? riskBadgeStyle.safe,
                                                    )}>
                                                        {t(tpl.risk === 'risky' ? 'AP_RISK_RISKY' : tpl.risk === 'balanced' ? 'AP_RISK_BALANCED' : 'AP_RISK_SAFE')}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-muted-foreground">{t(tpl.descriptionKey)}</p>
                                                <div className="mt-auto flex items-center justify-between pt-1">
                                                    <code className="rounded bg-muted px-1.5 py-0.5 text-[11px]">{tpl.defaultCron}</code>
                                                    <Button size="sm" onClick={() => addRoutineFromTemplate(tpl)}>
                                                        <Plus className="mr-1 h-3.5 w-3.5" />{t('RT_USE_TEMPLATE')}
                                                    </Button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </TabsContent>
                            ))}
                        </Tabs>
                    </div>
                </DialogContent>
            </Dialog>

            {/* 添加动作弹窗 */}
            <Dialog open={actionPickerOpen} onOpenChange={setActionPickerOpen}>
                <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[680px]">
                    <DialogHeader>
                        <DialogTitle>{t('RT_ADD_ACTION')}</DialogTitle>
                        <DialogDescription>{t('RT_ADD_ACTION_DESC')}</DialogDescription>
                    </DialogHeader>
                    <Tabs defaultValue="growth">
                        <TabsList className="grid w-full grid-cols-4">
                            <TabsTrigger value="growth">{t('RT_CAT_GROWTH')}</TabsTrigger>
                            <TabsTrigger value="daily">{t('RT_CAT_ROUTINE')}</TabsTrigger>
                            <TabsTrigger value="timed">{t('RT_CAT_TIMED')}</TabsTrigger>
                            <TabsTrigger value="manual">{t('AUTO_MANUAL_ACTIONS_TITLE')}</TabsTrigger>
                        </TabsList>
                            {(['growth', 'daily', 'timed', 'manual'] as const).map((cat) => (
                                <TabsContent key={cat} value={cat} className="mt-3">
                                    <div className="grid gap-2 sm:grid-cols-2">
                                        {catalog.filter((item) => item.category === cat).map((item) => {
                                            const count = selected?.steps.filter((k) => k === item.key).length ?? 0;
                                            const added = count > 0;
                                            return (
                                                <div
                                                    key={item.key}
                                                    className={cn(
                                                        'flex items-center gap-1 rounded-lg border px-2.5 py-1.5 transition-colors',
                                                        added ? 'border-primary/60 bg-primary/10 text-foreground' : 'border-border bg-card hover:bg-muted/40',
                                                    )}
                                                >
                                                    <button
                                                        type="button"
                                                        className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                                                        onClick={() => appendActionToSelected(item.key)}
                                                    >
                                                        <span className="truncate text-xs font-medium">{actionLabel(item.key)}</span>
                                                        <span className="shrink-0 text-[10px] text-muted-foreground">
                                                            {count > 0 ? `+ ${t('RT_ACTION_ADD')} (×${count})` : t('RT_ACTION_ADD')}
                                                        </span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                                        title={t('RT_ACTION_HELP')}
                                                        aria-label={t('RT_ACTION_HELP')}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setHelpActionKey(item.key);
                                                        }}
                                                    >
                                                        <HelpCircle className="h-3.5 w-3.5" />
                                                    </button>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </TabsContent>
                            ))}
                    </Tabs>
                </DialogContent>
            </Dialog>

            {/* 动作详细说明弹窗（独立弹窗，避免列表展开抖动） */}
            {helpActionKey && (() => {
                const meta = catalogMap.get(helpActionKey);
                const noteKey = `AP_STEP_${helpActionKey}_NOTE`;
                const extraNote = t(noteKey) !== noteKey ? t(noteKey) : null;
                const configRule = meta?.hasOptions
                    ? t('RT_HELP_CFG_PER_ROUTINE')
                    : meta?.supportsOverride
                        ? t('RT_HELP_CFG_OVERRIDE')
                        : meta?.settingsTab
                            ? t('RT_HELP_CFG_DEFAULT_ONLY')
                            : t('RT_HELP_CFG_NONE');
                return (
                    <Dialog open onOpenChange={(open) => { if (!open) setHelpActionKey(null); }}>
                        <DialogContent className="sm:max-w-[480px]">
                            <DialogHeader>
                                <div className="flex flex-wrap items-center gap-2">
                                    <DialogTitle>{actionLabel(helpActionKey)}</DialogTitle>
                                    {meta && (
                                        <span className={cn(
                                            'rounded-[3px] border px-1.5 py-0.5 text-[10px]',
                                            categoryBadgeStyle[meta.category === 'daily' ? 'routine' : meta.category] ?? categoryBadgeStyle.custom,
                                        )}>
                                            {t(meta.category === 'daily' ? 'RT_CAT_ROUTINE' : meta.category === 'manual' ? 'AUTO_MANUAL_ACTIONS_TITLE' : `RT_CAT_${meta.category.toUpperCase()}`)}
                                        </span>
                                    )}
                                    {meta?.risky && (
                                        <span className={cn('rounded-[3px] border px-1.5 py-0.5 text-[10px]', riskBadgeStyle.risky)}>
                                            {t('AP_RISK_RISKY')}
                                        </span>
                                    )}
                                </div>
                                <DialogDescription className="font-mono text-xs">{helpActionKey}</DialogDescription>
                            </DialogHeader>

                            <div className="space-y-3 py-1 text-sm">
                                <div className="space-y-1">
                                    <div className="text-xs font-semibold text-muted-foreground">{t('RT_HELP_WHAT_IT_DOES')}</div>
                                    <p className="leading-relaxed">{actionDesc(helpActionKey)}</p>
                                </div>

                                {extraNote && (
                                    <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
                                        {extraNote}
                                    </div>
                                )}

                                <div className="space-y-1 rounded-lg border bg-muted/30 p-3">
                                    <div className="text-xs font-semibold text-muted-foreground">{t('RT_HELP_CONFIG_SOURCE')}</div>
                                    <p className="text-xs leading-relaxed text-muted-foreground">{configRule}</p>
                                    {meta?.settingsTab && (
                                        <div className="pt-1.5">
                                            <Button variant="outline" size="sm" asChild onClick={() => { setHelpActionKey(null); setActionPickerOpen(false); }}>
                                                <Link to={`/settings?tab=${meta.settingsTab}`}>
                                                    {t('RT_GO_TO_DEFAULT_SETTINGS')}
                                                    <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                                                </Link>
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <DialogFooter>
                                {selected && (
                                    <Button
                                        onClick={() => appendActionToSelected(helpActionKey)}
                                    >
                                        {t('RT_ADD_ACTION')}
                                    </Button>
                                )}
                                <Button variant="secondary" onClick={() => setHelpActionKey(null)}>
                                    {t('AP_PARAM_CLOSE')}
                                </Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>
                );
            })()}

            {/* 同步到其他账号弹窗 */}
            <AccountPickerDialog
                open={syncMode !== null}
                onOpenChange={(open) => { if (!open) setSyncMode(null); }}
                title={syncMode === 'all' ? t('RT_SYNC_ALL_TITLE') : t('RT_SYNC_ONE_TITLE')}
                description={syncMode === 'all'
                    ? t('RT_SYNC_ALL_DESC')
                    : t('RT_SYNC_ONE_DESC', [selected ? routineTitle(selected) : ''])}
                confirmLabel={t('RT_SYNC_CONFIRM')}
                accounts={accounts
                    .filter((a) => a.userId !== userId)
                    .map((a) => ({ userId: a.userId, name: a.name || t('SETTINGS_ACCOUNT_FALLBACK', [a.userId]) }))}
                initial={[]}
                onConfirm={(ids) => { void syncToAccounts(ids); }}
            />

            {/* 账号暂停/禁用时的强制运行确认弹窗 */}
            <AlertDialog open={forceRunTarget !== null} onOpenChange={(open) => { if (!open) setForceRunTarget(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t('AP_FORCE_RUN_TITLE')}</AlertDialogTitle>
                        <AlertDialogDescription>{t('AP_FORCE_RUN_DESC')}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>{t('COMMON_CANCEL')}</AlertDialogCancel>
                        <AlertDialogAction onClick={() => {
                            const target = forceRunTarget;
                            setForceRunTarget(null);
                            if (target) void runRoutine(target.routineId, target.step, true);
                        }}>
                            {t('AUTO_PAUSED_RUN_CONFIRM')}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
