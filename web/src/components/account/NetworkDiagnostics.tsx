import { useCallback, useEffect, useState } from 'react';
import { accountApi, type NetworkDiagProbe, type NetworkDiagReport } from '@/api/account-service';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { useTranslation } from '@/hooks/useTranslation';
import { Activity, Copy, Download, Loader2, RefreshCw } from 'lucide-react';

// Panel labels follow the UI language (i18n keys); the report payload itself
// (probe kinds, hints, text report) is English from the backend on purpose,
// since reports are meant to be shared with the developer.

function statusClass(probe: NetworkDiagProbe): string {
    if (probe.statusCode == null) return 'text-destructive';
    if (probe.statusCode >= 200 && probe.statusCode < 300) return 'text-emerald-600 dark:text-emerald-400';
    if (probe.statusCode === 403) return 'text-destructive';
    return 'text-amber-600 dark:text-amber-400';
}

export function NetworkDiagnostics({ userId }: { userId: number | null }) {
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [report, setReport] = useState<NetworkDiagReport | null>(null);
    const [failed, setFailed] = useState(false);
    const { toast } = useToast();
    const { t } = useTranslation();

    const run = useCallback(async () => {
        setLoading(true);
        setFailed(false);
        try {
            setReport(await accountApi.runNetworkDiagnostics(userId));
        } catch {
            setFailed(true);
        } finally {
            setLoading(false);
        }
    }, [userId]);

    useEffect(() => {
        if (open && !report && !loading) void run();
        // Auto-run once on first open; afterwards use the "Run again" button.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const copyReport = async () => {
        if (!report) return;
        try {
            await navigator.clipboard.writeText(report.textReport);
            toast({ title: t('NETWORK_DIAG_COPIED') });
        } catch { /* clipboard unavailable: ignore */ }
    };

    const downloadReport = () => {
        if (!report) return;
        const url = URL.createObjectURL(new Blob([report.textReport], { type: 'text/plain;charset=utf-8' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'mementomori-network-diag.txt';
        a.click();
        URL.revokeObjectURL(url);
    };

    const env = report?.environment;
    const tlsProbes = report?.probes.filter(p => p.kind === 'TLS handshake') ?? [];
    const httpProbes = report?.probes.filter(p => p.kind !== 'TLS handshake') ?? [];

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button variant="outline">
                    <Activity className="mr-2 h-4 w-4" />
                    {t('NETWORK_DIAG_TITLE')}
                </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[85vh] w-[min(96vw,72rem)] max-w-none overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{t('NETWORK_DIAG_TITLE')}</DialogTitle>
                    <DialogDescription>{t('NETWORK_DIAG_DESC')}</DialogDescription>
                </DialogHeader>

                {loading && (
                    <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {t('NETWORK_DIAG_RUNNING')}
                    </div>
                )}

                {!loading && failed && (
                    <p className="py-6 text-sm text-destructive">{t('NETWORK_DIAG_FAILED')}</p>
                )}

                {!loading && report && (
                    <div className="space-y-4 text-sm">
                        {env && (
                            <p className="break-words text-xs text-muted-foreground">
                                {env.osDescription} ({env.architecture}) · {env.frameworkDescription}
                                {env.runningInContainer ? ' · ' + t('NETWORK_DIAG_CONTAINER') : ''}
                                {' · '}{t('NETWORK_DIAG_TOOL_VERSION')} {env.toolVersion}/{env.gameAppVersion}
                                {' · '}{t('NETWORK_DIAG_PROXY')}: {env.effectiveProxyForAuth}
                                {' · '}{t('NETWORK_DIAG_MASTER')}: {env.masterDataReady ? t('NETWORK_DIAG_READY') : t('NETWORK_DIAG_NOT_READY')}
                            </p>
                        )}

                        {report.hints.length > 0 && (
                            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3">
                                <ul className="list-disc space-y-1 pl-5">
                                    {report.hints.map(hint => (
                                        <li key={hint}>{hint}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <div>
                            <h3 className="mb-1 font-medium">DNS</h3>
                            <ul className="space-y-0.5 font-mono text-xs">
                                {report.dns.map(d => (
                                    <li key={d.host} className="break-all">
                                        {d.host}: {d.error ? <span className="text-destructive">{d.error}</span> : d.addresses.join(', ')}
                                        <span className="text-muted-foreground"> ({d.resolveMs}ms)</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        {tlsProbes.length > 0 && (
                            <div>
                                <h3 className="mb-1 font-medium">TLS handshake</h3>
                                <ul className="space-y-1.5">
                                    {tlsProbes.map((p, i) => (
                                        <li key={`${p.target}-${p.request}-${i}`} className="break-words text-xs">
                                            <span className="font-medium">{p.target} {p.request}</span>
                                            {p.error
                                                ? <span className="text-destructive"> — {p.error}</span>
                                                : <span className="text-muted-foreground"> — {p.tlsProtocol} {p.cipher} ALPN={p.alpn ?? '-'} TCP={p.tcpMs}ms TLS={p.tlsMs}ms{p.note ? ` · ${p.note}` : ''}</span>}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[640px] text-left text-xs">
                                <thead>
                                    <tr className="border-b text-muted-foreground">
                                        <th className="py-1 pr-2 font-medium">{t('NETWORK_DIAG_COL_TARGET')}</th>
                                        <th className="py-1 pr-2 font-medium">{t('NETWORK_DIAG_COL_REQUEST')}</th>
                                        <th className="py-1 pr-2 font-medium">{t('NETWORK_DIAG_COL_STATUS')}</th>
                                        <th className="py-1 pr-2 font-medium">{t('NETWORK_DIAG_COL_TIME')}</th>
                                        <th className="py-1 pr-2 font-medium">{t('NETWORK_DIAG_COL_SERVER')}</th>
                                        <th className="py-1 font-medium">{t('NETWORK_DIAG_COL_NOTE')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {httpProbes.map((p, i) => (
                                        <tr key={`${p.target}-${p.kind}-${p.request}-${i}`} className="border-b border-border/50 align-top">
                                            <td className="py-1 pr-2 font-medium">{p.target}<span className="block font-normal text-muted-foreground">{p.kind}</span></td>
                                            <td className="py-1 pr-2">{p.request}<span className="block text-muted-foreground">{p.actualVersion ?? ''}</span></td>
                                            <td className={`py-1 pr-2 font-semibold ${statusClass(p)}`}>{p.statusCode ?? 'ERR'}</td>
                                            <td className="py-1 pr-2">{p.elapsedMs}ms</td>
                                            <td className="py-1 pr-2 text-muted-foreground">{p.server ?? '-'}{p.cfRay ? <span className="block">{p.cfRay}</span> : null}</td>
                                            <td className={`py-1 break-words ${p.error ? 'text-destructive' : 'text-muted-foreground'}`}>{p.error ?? p.note ?? ''}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                <div className="flex flex-wrap justify-end gap-2">
                    <Button variant="outline" onClick={() => void run()} disabled={loading}>
                        {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                        {t('NETWORK_DIAG_RERUN')}
                    </Button>
                    <Button variant="outline" onClick={downloadReport} disabled={!report}>
                        <Download className="mr-2 h-4 w-4" />
                        {t('NETWORK_DIAG_DOWNLOAD')}
                    </Button>
                    <Button onClick={() => void copyReport()} disabled={!report}>
                        <Copy className="mr-2 h-4 w-4" />
                        {t('NETWORK_DIAG_COPY')}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
