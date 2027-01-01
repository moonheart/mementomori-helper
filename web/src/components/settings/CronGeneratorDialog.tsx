import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CheckCircle2, AlertCircle, Loader2, Clock } from 'lucide-react';
import { useTranslation } from '@/hooks/useTranslation';
import { useAccountStore } from '@/store/accountStore';
import { jobsApi, type CronPreviewResult } from '@/api/jobs-service';
import { CRON_PRESETS, DAYS, parseCron } from '@/lib/cron';
import { cn } from '@/lib/utils';

interface CronGeneratorDialogProps {
    open: boolean;
    value: string;
    accountId?: number | null;
    onApply: (cron: string) => void;
    onClose: () => void;
}

const INTERVAL_OPTIONS = [1, 2, 3, 4, 6, 8, 12];
const HOURS_24 = Array.from({ length: 24 }, (_, i) => i);

export function CronGeneratorDialog({ open, value, accountId, onApply, onClose }: CronGeneratorDialogProps) {
    const { t } = useTranslation();
    const currentAccountId = useAccountStore((s) => s.currentAccountId);
    const effectiveAccountId = accountId ?? currentAccountId;

    const [draft, setDraft] = useState(value);
    const [tab, setTab] = useState<'presets' | 'interval' | 'daily' | 'weekly' | 'custom'>('presets');

    // Interval state
    const [intervalHours, setIntervalHours] = useState(2);
    const [intervalStart, setIntervalStart] = useState(0);
    const [intervalMinute, setIntervalMinute] = useState(30);

    // Daily state
    const [dailyHours, setDailyHours] = useState<number[]>([4]);
    const [dailyMinute, setDailyMinute] = useState(50);

    // Weekly state
    const [weeklyDays, setWeeklyDays] = useState<string[]>(['MON']);
    const [weeklyHour, setWeeklyHour] = useState(4);
    const [weeklyMinute, setWeeklyMinute] = useState(40);

    // Server-side Quartz preview
    const [preview, setPreview] = useState<CronPreviewResult | null>(null);
    const [checking, setChecking] = useState(false);

    useEffect(() => {
        if (!open) return;
        setDraft(value);
        const p = parseCron(value);
        if (p.mode === 'hourly') {
            setIntervalHours(1);
            setIntervalStart(0);
            setIntervalMinute(p.minute);
            setTab('interval');
        } else if (p.mode === 'daily') {
            setDailyHours(p.hours.length > 0 ? p.hours : [4]);
            setDailyMinute(p.minute);
            setTab('daily');
        } else if (p.mode === 'weekly') {
            setWeeklyDays(p.days && p.days.length > 0 ? p.days : [p.day]);
            setWeeklyHour(p.hours[0] ?? 4);
            setWeeklyMinute(p.minute);
            setTab('weekly');
        } else {
            setTab('custom');
        }
    }, [open, value]);

    useEffect(() => {
        if (!open) return;
        const trimmed = draft.trim();
        if (!trimmed) {
            setPreview({ valid: false, error: t('CRON_GEN_EMPTY'), nextFireTimes: [] });
            return;
        }
        let cancelled = false;
        const timer = window.setTimeout(async () => {
            setChecking(true);
            try {
                const res = await jobsApi.previewCron(trimmed, effectiveAccountId, 5);
                if (!cancelled) setPreview(res);
            } catch (e) {
                if (!cancelled) setPreview({ valid: false, error: String(e), nextFireTimes: [] });
            } finally {
                if (!cancelled) setChecking(false);
            }
        }, 220);
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [open, draft, effectiveAccountId, t]);

    const updateInterval = (hours: number, start: number, minute: number) => {
        setIntervalHours(hours);
        setIntervalStart(start);
        setIntervalMinute(minute);
        const hExpr = hours <= 1 ? '*' : `${start}/${hours}`;
        setDraft(`0 ${minute} ${hExpr} ? * *`);
    };

    const toggleDailyHour = (h: number) => {
        const next = dailyHours.includes(h)
            ? dailyHours.filter((x) => x !== h)
            : [...dailyHours, h].sort((a, b) => a - b);
        const safe = next.length > 0 ? next : [h];
        setDailyHours(safe);
        setDraft(`0 ${dailyMinute} ${safe.join(',')} ? * *`);
    };

    const updateDailyMinute = (m: number) => {
        const clamped = Math.min(59, Math.max(0, m));
        setDailyMinute(clamped);
        setDraft(`0 ${clamped} ${dailyHours.join(',')} ? * *`);
    };

    const toggleWeeklyDay = (d: string) => {
        const next = weeklyDays.includes(d)
            ? weeklyDays.filter((x) => x !== d)
            : DAYS.filter((day) => weeklyDays.includes(day) || day === d);
        const safe = next.length > 0 ? next : [d];
        setWeeklyDays(safe);
        setDraft(`0 ${weeklyMinute} ${weeklyHour} ? * ${safe.join(',')}`);
    };

    const updateWeeklyTime = (h: number, m: number) => {
        const ch = Math.min(23, Math.max(0, h));
        const cm = Math.min(59, Math.max(0, m));
        setWeeklyHour(ch);
        setWeeklyMinute(cm);
        setDraft(`0 ${cm} ${ch} ? * ${weeklyDays.join(',')}`);
    };

    return (
        <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
            <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-[580px]">
                <DialogHeader>
                    <DialogTitle>{t('CRON_GEN_TITLE')}</DialogTitle>
                    <DialogDescription>{t('CRON_GEN_DESC')}</DialogDescription>
                </DialogHeader>

                <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="w-full">
                    <TabsList className="grid w-full grid-cols-5">
                        <TabsTrigger value="presets">{t('CRON_GEN_TAB_PRESETS')}</TabsTrigger>
                        <TabsTrigger value="interval">{t('CRON_GEN_TAB_INTERVAL')}</TabsTrigger>
                        <TabsTrigger value="daily">{t('CRON_DAILY')}</TabsTrigger>
                        <TabsTrigger value="weekly">{t('CRON_WEEKLY')}</TabsTrigger>
                        <TabsTrigger value="custom">{t('CRON_CUSTOM')}</TabsTrigger>
                    </TabsList>

                    <TabsContent value="presets" className="mt-3">
                        <div className="grid gap-2 sm:grid-cols-2">
                            {CRON_PRESETS.map((p) => (
                                <Button
                                    key={p.cron}
                                    type="button"
                                    variant={draft.trim() === p.cron ? 'default' : 'outline'}
                                    className="h-auto justify-between px-3 py-2 text-left"
                                    onClick={() => setDraft(p.cron)}
                                >
                                    <span className="text-xs font-medium">{t(p.labelKey)}</span>
                                    <code className="ml-2 text-[11px] opacity-80">{p.cron}</code>
                                </Button>
                            ))}
                        </div>
                    </TabsContent>

                    <TabsContent value="interval" className="mt-3 space-y-3">
                        <div className="grid gap-3 sm:grid-cols-3">
                            <div className="space-y-1.5">
                                <Label className="text-xs">{t('CRON_GEN_EVERY_N_HOURS')}</Label>
                                <Select
                                    value={String(intervalHours)}
                                    onValueChange={(v) => updateInterval(Number(v), intervalStart, intervalMinute)}
                                >
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {INTERVAL_OPTIONS.map((n) => (
                                            <SelectItem key={n} value={String(n)}>{n}h</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs">{t('CRON_GEN_START_HOUR')}</Label>
                                <Input
                                    type="number"
                                    min={0}
                                    max={23}
                                    disabled={intervalHours <= 1}
                                    value={intervalStart}
                                    onChange={(e) => updateInterval(intervalHours, Math.min(23, Math.max(0, Number(e.target.value) || 0)), intervalMinute)}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs">{t('CRON_AT_MINUTE')}</Label>
                                <Input
                                    type="number"
                                    min={0}
                                    max={59}
                                    value={intervalMinute}
                                    onChange={(e) => updateInterval(intervalHours, intervalStart, Math.min(59, Math.max(0, Number(e.target.value) || 0)))}
                                />
                            </div>
                        </div>
                    </TabsContent>

                    <TabsContent value="daily" className="mt-3 space-y-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs">{t('CRON_GEN_PICK_HOURS')}</Label>
                            <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
                                {HOURS_24.map((h) => {
                                    const active = dailyHours.includes(h);
                                    return (
                                        <Button
                                            key={h}
                                            type="button"
                                            size="sm"
                                            variant={active ? 'default' : 'outline'}
                                            className="h-8 px-0 text-xs tabular-nums"
                                            onClick={() => toggleDailyHour(h)}
                                        >
                                            {String(h).padStart(2, '0')}
                                        </Button>
                                    );
                                })}
                            </div>
                        </div>
                        <div className="flex items-center gap-3">
                            <Label className="text-xs">{t('CRON_AT_MINUTE')}</Label>
                            <Input
                                type="number"
                                min={0}
                                max={59}
                                className="h-8 w-24"
                                value={dailyMinute}
                                onChange={(e) => updateDailyMinute(Number(e.target.value) || 0)}
                            />
                        </div>
                    </TabsContent>

                    <TabsContent value="weekly" className="mt-3 space-y-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs">{t('CRON_GEN_PICK_DAYS')}</Label>
                            <div className="flex flex-wrap gap-1.5">
                                {DAYS.map((d) => {
                                    const active = weeklyDays.includes(d);
                                    return (
                                        <Button
                                            key={d}
                                            type="button"
                                            size="sm"
                                            variant={active ? 'default' : 'outline'}
                                            onClick={() => toggleWeeklyDay(d)}
                                        >
                                            {t(`CRON_DAY_${d}`)}
                                        </Button>
                                    );
                                })}
                            </div>
                        </div>
                        <div className="flex items-center gap-3">
                            <Label className="text-xs">{t('CRON_TIME')}</Label>
                            <Input
                                type="time"
                                className="h-9 w-32"
                                value={`${String(weeklyHour).padStart(2, '0')}:${String(weeklyMinute).padStart(2, '0')}`}
                                onChange={(e) => {
                                    const [h, m] = e.target.value.split(':').map(Number);
                                    if (!Number.isNaN(h) && !Number.isNaN(m)) updateWeeklyTime(h, m);
                                }}
                            />
                        </div>
                    </TabsContent>

                    <TabsContent value="custom" className="mt-3 space-y-2">
                        <Label className="text-xs">{t('CRON_GEN_EXPR_LABEL')}</Label>
                        <Input
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            className="font-mono text-sm"
                            placeholder="0 30 4 ? * *"
                        />
                        <p className="text-xs text-muted-foreground">{t('CRON_GEN_FORMAT_HINT')}</p>
                    </TabsContent>
                </Tabs>

                <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-muted-foreground">{t('CRON_GEN_CURRENT_EXPR')}</span>
                        <code className="rounded bg-background px-2 py-0.5 text-xs font-semibold">{draft.trim() || '-'}</code>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs">
                        {checking ? (
                            <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                                <span className="text-muted-foreground">{t('CRON_GEN_VALIDATING')}</span>
                            </>
                        ) : preview?.valid ? (
                            <>
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span className="text-emerald-700 dark:text-emerald-400">{t('CRON_GEN_VALID')}</span>
                            </>
                        ) : (
                            <>
                                <AlertCircle className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                                <span className="text-rose-600 dark:text-rose-400">{preview?.error || t('CRON_GEN_INVALID')}</span>
                            </>
                        )}
                    </div>
                    {preview?.valid && preview.nextFireTimes.length > 0 && (
                        <div className="space-y-1 pt-1">
                            <div className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                                <Clock className="h-3 w-3" />
                                <span>{t('CRON_GEN_NEXT_RUNS')}</span>
                            </div>
                            <ul className={cn('grid gap-1 text-xs tabular-nums text-muted-foreground sm:grid-cols-2')}>
                                {preview.nextFireTimes.map((ts, idx) => (
                                    <li key={idx} className="rounded bg-background/80 px-2 py-0.5">{ts}</li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>{t('COMMON_CANCEL')}</Button>
                    <Button
                        disabled={!preview?.valid || checking}
                        onClick={() => {
                            onApply(draft.trim());
                            onClose();
                        }}
                    >
                        {t('CRON_GEN_APPLY')}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
