import { useCallback, useEffect, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { Link } from 'react-router-dom';
import { AlertCircle, Clock, Loader2, Play, RefreshCcw } from 'lucide-react';
import { useAccountStore } from '@/store/accountStore';
import { jobsApi, type EffectiveAutomationPlan } from '@/api/jobs-service';
import { JobStatusDto } from '@/api/generated/jobStatusDto';
import { useToast } from '@/hooks/use-toast';
import { useTranslation } from '@/hooks/useTranslation';
import { cn } from '@/lib/utils';

const REFRESH_INTERVAL_MS = 30000;

function formatJobBadge(jobType: string): string {
    return jobType.replace(/^RoutineJob-/i, '');
}

/** 当前账户的活跃自动化任务：下次运行时间 + 立即触发 */
export function ActiveTasksCard() {
    const currentAccountId = useAccountStore((state) => state.currentAccountId);
    const { t } = useTranslation();
    const { toast } = useToast();
    const [status, setStatus] = useState<JobStatusDto[]>([]);
    const [plan, setPlan] = useState<EffectiveAutomationPlan | null>(null);
    const [loading, setLoading] = useState(false);
    const [triggering, setTriggering] = useState<string | null>(null);
    const requestSeq = useRef(0);

    const load = useCallback(async (userId: number, showLoading = false) => {
        const seq = ++requestSeq.current;
        if (showLoading) setLoading(true);
        try {
            const [data, effectivePlan] = await Promise.all([
                jobsApi.getStatus(userId),
                jobsApi.getEffectivePlan(userId).catch(() => null),
            ]);
            if (seq === requestSeq.current) {
                setStatus(data);
                setPlan(effectivePlan);
            }
        } catch (error) {
            console.error('Failed to fetch task status:', error);
        } finally {
            if (showLoading && seq === requestSeq.current) setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!currentAccountId) {
            setStatus([]);
            setPlan(null);
            return;
        }
        setStatus([]);
        setPlan(null);
        load(currentAccountId, true);
        const timer = window.setInterval(() => {
            load(currentAccountId);
        }, REFRESH_INTERVAL_MS);
        return () => {
            // 丢弃切换账户前还在路上的请求
            requestSeq.current += 1;
            window.clearInterval(timer);
        };
    }, [currentAccountId, load]);

    const handleTrigger = async (jobType: string) => {
        const accountId = currentAccountId;
        if (!accountId || triggering) return;
        setTriggering(jobType);
        try {
            await jobsApi.triggerJob(accountId, jobType);
            toast({
                title: t('AUTOMATION_TASK_TRIGGERED'),
                description: t('AUTOMATION_TASK_TRIGGERED_DESC', [formatJobBadge(jobType)]),
            });
            // 触发期间可能已经切了账户, 只刷新仍在查看的账户
            if (useAccountStore.getState().currentAccountId === accountId) {
                await load(accountId);
            }
        } catch (error) {
            console.error('Failed to trigger job:', error);
            toast({
                variant: 'destructive',
                title: t('AUTOMATION_TRIGGER_FAILED'),
                description: t('AUTOMATION_TRIGGER_FAILED_DESC'),
            });
        } finally {
            setTriggering(null);
        }
    };

    if (!currentAccountId) return null;

    return (
        <section className="paper-pane overflow-hidden rounded-[4px]">
            <header className="pane-head flex items-center justify-between gap-3 border-b px-4 py-3">
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-base font-semibold text-foreground">{t('AUTOMATION_ACTIVE_TASKS')}</h2>
                        {plan?.runningTask && (
                            <span className="inline-flex items-center gap-1 rounded-[3px] border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">
                                <Loader2 className="h-3 w-3 animate-spin" />
                                {plan.runningTask.operation}
                            </span>
                        )}
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">{t('AUTOMATION_ACTIVE_TASKS_DESC')}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                    <Link
                        to="/autopilot"
                        className="rounded-[3px] border border-border bg-card/70 px-2 py-0.5 text-[11.5px] text-primary transition-colors hover:bg-accent"
                    >
                        {t('SIDEBAR_AUTOPILOT')}
                    </Link>
                    <button
                        type="button"
                        onClick={() => load(currentAccountId, true)}
                        disabled={loading}
                        title={t('AP_REFRESH')}
                        aria-label={t('AP_REFRESH')}
                        className="rounded-[3px] p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
                    >
                        <RefreshCcw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
                    </button>
                </div>
            </header>
            {status.length === 0 ? (
                <div className="flex items-center justify-center gap-2 px-4 py-5 text-center text-sm text-muted-foreground">
                    {loading ? (
                        <span>{t('COMMON_LOADING')}</span>
                    ) : plan?.blockReason ? (
                        <>
                            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                            <span>{t('HOME_AUTOPILOT_BLOCKED')}</span>
                        </>
                    ) : (
                        <span>{t('AUTOMATION_NO_ACTIVE_TASKS')}</span>
                    )}
                </div>
            ) : (
                <div className="grid gap-px bg-border/60 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {status.map((job) => {
                        const badge = formatJobBadge(job.jobType);
                        return (
                            <div key={job.jobType} className="flex flex-col gap-2.5 bg-card px-3.5 py-3">
                                <div className="flex items-start justify-between gap-2">
                                    <span className="min-w-0 truncate text-[13px] font-medium text-foreground" title={job.description}>
                                        {job.description}
                                    </span>
                                    <span
                                        className="max-w-[96px] shrink-0 truncate rounded-[3px] border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground"
                                        title={badge}
                                    >
                                        {badge}
                                    </span>
                                </div>
                                <div className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                                    <Clock className="h-3 w-3 shrink-0" />
                                    <span className="truncate">
                                        {t('AUTOMATION_NEXT_RUN')}: {job.nextRunTime ? dayjs(job.nextRunTime).format('MM-DD HH:mm') : t('AUTOMATION_NOT_SCHEDULED')}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => handleTrigger(job.jobType)}
                                    disabled={triggering !== null}
                                    className="mt-auto inline-flex items-center justify-center gap-1 rounded-[3px] border border-border px-2 py-1 text-[11.5px] text-primary transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                    {triggering === job.jobType ? (
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                        <Play className="h-3 w-3" />
                                    )}
                                    {t('AUTOMATION_EXECUTE')}
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
