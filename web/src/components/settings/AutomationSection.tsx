import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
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
import { Play, Loader2, Activity, ChevronRight } from 'lucide-react';
import { AutoJobModel } from '@/api/generated/autoJobModel';
import { useLocalizationStore } from '@/store/localization-store';
import { useAccountStore } from '@/store/accountStore';
import { jobsApi, type EffectiveAutomationPlan } from '@/api/jobs-service';
import { routinesApi, type AutomationRoutine, type AutomationRoutineSet } from '@/api/routines-service';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

interface AutomationSectionProps {
    /** 设置页正在显示的账户 (可能不是当前账户) */
    accountId?: number;
    config: AutoJobModel;
    onChange: (config: AutoJobModel) => void;
    onResetCron: (key: keyof AutoJobModel) => void;
}

const categoryBadgeStyle: Record<string, string> = {
    routine: 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400',
    growth: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    timed: 'border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-400',
    custom: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400',
};

export function AutomationSection({ accountId, config, onChange }: AutomationSectionProps) {
    const { t } = useLocalizationStore();
    const currentAccountId = useAccountStore().currentAccountId;
    const runAccountId = accountId ?? currentAccountId;
    const { toast } = useToast();
    const [running, setRunning] = useState<string | null>(null);
    const [routineSet, setRoutineSet] = useState<AutomationRoutineSet | null>(null);
    const [effectivePlan, setEffectivePlan] = useState<EffectiveAutomationPlan | null>(null);
    const [savingRoutines, setSavingRoutines] = useState(false);
    const [pausedConfirmAction, setPausedConfirmAction] = useState<string | null>(null);

    const refresh = useCallback(async () => {
        if (!runAccountId) return;
        const [set, plan] = await Promise.all([
            routinesApi.getRoutines(runAccountId).catch(() => null),
            jobsApi.getEffectivePlan(runAccountId).catch(() => null),
        ]);
        if (set) setRoutineSet(set);
        if (plan) setEffectivePlan(plan);
    }, [runAccountId]);

    useEffect(() => {
        setRoutineSet(null);
        setEffectivePlan(null);
        void refresh();
    }, [refresh]);

    const routineTitle = (r: AutomationRoutine) => {
        if (r.name && r.name.trim().length > 0) return r.name;
        if (r.nameKey) {
            const val = t(r.nameKey);
            if (val !== r.nameKey) return val;
        }
        return r.id;
    };

    const toggleRoutine = async (routineId: string, enabled: boolean) => {
        if (!runAccountId || !routineSet || savingRoutines) return;
        const prev = routineSet;
        const next: AutomationRoutineSet = {
            ...routineSet,
            routines: routineSet.routines.map((r) => (r.id === routineId ? { ...r, enabled } : r)),
        };
        setRoutineSet(next);
        setSavingRoutines(true);
        try {
            const saved = await routinesApi.saveRoutines(runAccountId, next);
            setRoutineSet(saved);
            toast({ title: t('AP_SAVED') });
        } catch (error) {
            setRoutineSet(prev);
            toast({ variant: 'destructive', title: t('AP_SAVE_FAILED'), description: String(error) });
        } finally {
            setSavingRoutines(false);
        }
    };

    const runManualNow = async (actionKey: string, force = false) => {
        if (!runAccountId || running) return;
        setRunning(actionKey);
        try {
            await jobsApi.runAction(runAccountId, actionKey, force);
            toast({ title: t('AUTO_RUN_NOW_DONE', [t(`ACTION_${actionKey}`)]) });
            await refresh();
        } catch (error) {
            const resp = (error as { response?: { status?: number; data?: { code?: string; running?: string } } })?.response;
            if (resp?.status === 409 && resp.data?.code === 'paused' && !force) {
                setPausedConfirmAction(actionKey);
            } else if (resp?.status === 409 && resp.data?.code === 'busy') {
                toast({
                    variant: 'destructive',
                    title: t('AUTO_ACCOUNT_BUSY'),
                    description: t('AUTO_ACCOUNT_BUSY_DESC', [resp.data.running || '...']),
                });
            } else {
                console.error('Run action failed:', error);
                toast({ variant: 'destructive', title: t('AUTOMATION_TRIGGER_FAILED'), description: t('AUTOMATION_TRIGGER_FAILED_DESC') });
            }
        } finally {
            setRunning(null);
        }
    };

    const manualActions = effectivePlan?.manualActions ?? ['BountyQuestRemake', 'LegendInheritance', 'MatchlessInheritance', 'UseFriendCode'];

    return (
        <div className="space-y-6">
            {effectivePlan?.runningTask && (
                <div className="flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm">
                    <Activity className="h-4 w-4 animate-pulse text-primary" />
                    <span>{t('AUTO_RUNNING_TASK', [effectivePlan.runningTask.operation])}</span>
                </div>
            )}

            {/* 全局总开关 */}
            <Card>
                <CardHeader>
                    <CardTitle>{t('AUTO_CONFIG_TITLE')}</CardTitle>
                    <CardDescription>{t('RT_SETTINGS_BRIDGE_DESC')}</CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="flex items-center justify-between rounded-lg border p-3">
                        <Label htmlFor="disableAll" className="min-w-0 flex-1">
                            <span className="block font-medium">{t('AUTO_SIMPLE_DISABLE_ALL')}</span>
                            <span className="block text-xs font-normal text-muted-foreground">{t('RT_DISABLE_ALL_HINT')}</span>
                        </Label>
                        <Switch
                            id="disableAll"
                            checked={config.disableAll}
                            onCheckedChange={(checked) => onChange({ ...config, disableAll: checked })}
                        />
                    </div>
                </CardContent>
            </Card>

            {/* 统一自动化策略总览 */}
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                    <div>
                        <CardTitle>{t('RT_PAGE_TITLE')}</CardTitle>
                        <CardDescription>{t('RT_LIST_DESC')}</CardDescription>
                    </div>
                    <Button size="sm" asChild>
                        <Link to="/autopilot">
                            {t('RT_OPEN_STUDIO')}
                            <ChevronRight className="ml-1 h-4 w-4" />
                        </Link>
                    </Button>
                </CardHeader>
                <CardContent>
                    {!routineSet ? (
                        <div className="flex justify-center py-6">
                            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                        </div>
                    ) : (
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {routineSet.routines.map((r) => (
                                <div key={r.id} className={cn(
                                    'flex items-center justify-between gap-2 rounded-lg border p-3',
                                    !r.enabled && 'opacity-70',
                                )}>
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
                                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                                            <code className="rounded bg-muted px-1 py-0.5">{r.cron}</code>
                                            <span>{r.steps.length} {t('RT_STEPS_UNIT')}</span>
                                        </div>
                                    </div>
                                    <Switch
                                        checked={r.enabled}
                                        disabled={savingRoutines || config.disableAll}
                                        onCheckedChange={(v) => void toggleRoutine(r.id, v)}
                                    />
                                </div>
                            ))}
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* 手动一次性工具 */}
            <Card>
                <CardHeader>
                    <CardTitle>{t('AUTO_MANUAL_ACTIONS_TITLE')}</CardTitle>
                    <CardDescription>{t('AUTO_MANUAL_ACTIONS_DESC')}</CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                        {manualActions.map((actionKey) => (
                            <div key={actionKey} className="flex items-center justify-between space-x-2 rounded-lg border p-2.5">
                                <span className="min-w-0 text-sm [overflow-wrap:anywhere]">{t(`ACTION_${actionKey}`)}</span>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7 shrink-0"
                                    title={t('AUTO_RUN_NOW')}
                                    disabled={!runAccountId || running !== null}
                                    onClick={() => void runManualNow(actionKey)}
                                >
                                    {running === actionKey ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                                </Button>
                            </div>
                        ))}
                    </div>
                </CardContent>
            </Card>

            <AlertDialog open={pausedConfirmAction !== null} onOpenChange={(open) => { if (!open) setPausedConfirmAction(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t('AUTO_PAUSED_RUN_TITLE')}</AlertDialogTitle>
                        <AlertDialogDescription>{t('AUTO_PAUSED_RUN_DESC')}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>{t('COMMON_CANCEL')}</AlertDialogCancel>
                        <AlertDialogAction onClick={() => {
                            const key = pausedConfirmAction;
                            setPausedConfirmAction(null);
                            if (key) void runManualNow(key, true);
                        }}>
                            {t('AUTO_PAUSED_RUN_CONFIRM')}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
