import { useMemo, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, Eye, EyeOff, Loader2 } from 'lucide-react';
import { StateMB } from '@/api/generated';
import { useMasterTable } from '@/hooks/useMasterData';
import { useLocalizationStore } from '@/store/localization-store';
import { BASE_URL } from '@/lib/asset-constants';
import { formatGameText } from '@/lib/game-text';

const getStateBgUrl = (id: number) => `${BASE_URL}/UI/MapState/StateBackground_${id}.png`;
const getStateIconUrl = (id: number) => `${BASE_URL}/Icon/MapState/StateIcon_${id}.png`;

export function StateBookTab() {
    const { t } = useLocalizationStore();
    const { data: stateTable, loading } = useMasterTable<StateMB>('StateTable');
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const [hideOverlay, setHideOverlay] = useState(false);
    const [missingBgIds, setMissingBgIds] = useState<Set<number>>(new Set());

    const ordered = useMemo(() => {
        return [...(stateTable ?? [])]
            .filter((s) => !missingBgIds.has(s.id))
            .sort((a, b) => a.continentId - b.continentId || a.id - b.id);
    }, [stateTable, missingBgIds]);

    const grouped = useMemo(() => {
        const m = new Map<number, StateMB[]>();
        for (const s of ordered) {
            if (!m.has(s.continentId)) m.set(s.continentId, []);
            m.get(s.continentId)!.push(s);
        }
        return [...m.entries()].sort((a, b) => a[0] - b[0]);
    }, [ordered]);

    const selectedIdx = selectedId !== null ? ordered.findIndex((s) => s.id === selectedId) : -1;
    const selected = selectedIdx >= 0 ? ordered[selectedIdx] : null;

    if (loading) {
        return (
            <div className="flex justify-center py-16">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {grouped.map(([continentId, list]) => (
                <section key={continentId} className="space-y-3">
                    <h3 className="border-b pb-1.5 text-sm font-semibold">
                        {t('PB_CONTINENT', [continentId])}
                    </h3>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {list.map((st) => (
                            <button
                                key={st.id}
                                type="button"
                                onClick={() => setSelectedId(st.id)}
                                className="group overflow-hidden rounded-lg border bg-card text-left transition-colors hover:bg-accent/40"
                            >
                                <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted">
                                    <img
                                        src={getStateBgUrl(st.id)}
                                        alt={t(st.nameKey)}
                                        loading="lazy"
                                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                        onError={() =>
                                            setMissingBgIds((prev) => {
                                                if (prev.has(st.id)) return prev;
                                                const next = new Set(prev);
                                                next.add(st.id);
                                                return next;
                                            })
                                        }
                                    />
                                </div>
                                <div className="flex items-center gap-2.5 p-3">
                                    <img
                                        src={getStateIconUrl(st.id)}
                                        alt=""
                                        loading="lazy"
                                        className="h-9 w-9 shrink-0 object-contain"
                                        onError={(e) => {
                                            (e.target as HTMLImageElement).style.display = 'none';
                                        }}
                                    />
                                    <div className="min-w-0">
                                        {st.subNameKey && (
                                            <div className="truncate text-xs text-muted-foreground">
                                                {t(st.subNameKey)}
                                            </div>
                                        )}
                                        <div className="truncate font-semibold text-sm">{t(st.nameKey)}</div>
                                    </div>
                                </div>
                            </button>
                        ))}
                    </div>
                </section>
            ))}

            <Dialog open={selected !== null} onOpenChange={(v) => !v && setSelectedId(null)}>
                <DialogContent className="sm:max-w-[920px] p-0 overflow-hidden bg-slate-950 text-white border-slate-800">
                    {selected && (
                        <div className="relative">
                            <img
                                src={getStateBgUrl(selected.id)}
                                alt={t(selected.nameKey)}
                                className={`block w-full h-auto transition-opacity ${hideOverlay ? 'opacity-100' : 'opacity-85'}`}
                            />
                            {!hideOverlay && (
                                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/15" />
                            )}
                            <div className="absolute inset-0 z-10 flex flex-col justify-between p-6">
                                <div className="flex items-center justify-between gap-2 pr-8">
                                    <DialogTitle className="sr-only">{t(selected.nameKey)}</DialogTitle>
                                    <div className="flex items-center gap-2 ml-auto">
                                        <Button
                                            size="icon"
                                            variant="secondary"
                                            className="h-8 w-8 bg-black/50 text-white hover:bg-black/70"
                                            onClick={() => setHideOverlay((v) => !v)}
                                            aria-label={hideOverlay ? 'Show overlay' : 'Hide overlay'}
                                        >
                                            {hideOverlay ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                                        </Button>
                                        <Button
                                            size="icon"
                                            variant="secondary"
                                            className="h-8 w-8 bg-black/50 text-white hover:bg-black/70"
                                            disabled={selectedIdx <= 0}
                                            onClick={() => setSelectedId(ordered[selectedIdx - 1]?.id ?? null)}
                                        >
                                            <ChevronLeft className="h-4 w-4" />
                                        </Button>
                                        <Button
                                            size="icon"
                                            variant="secondary"
                                            className="h-8 w-8 bg-black/50 text-white hover:bg-black/70"
                                            disabled={selectedIdx >= ordered.length - 1}
                                            onClick={() => setSelectedId(ordered[selectedIdx + 1]?.id ?? null)}
                                        >
                                            <ChevronRight className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                                {!hideOverlay && (
                                    <div className="grid grid-cols-1 gap-6 md:grid-cols-[1fr_320px] md:items-end">
                                        <div className="flex items-center gap-4">
                                            <img
                                                src={getStateIconUrl(selected.id)}
                                                alt=""
                                                className="h-20 w-20 shrink-0 object-contain drop-shadow-lg"
                                                onError={(e) => {
                                                    (e.target as HTMLImageElement).style.display = 'none';
                                                }}
                                            />
                                            <div>
                                                {selected.subNameKey && (
                                                    <div className="text-sm text-slate-200">{t(selected.subNameKey)}</div>
                                                )}
                                                <div className="text-2xl font-bold">{t(selected.nameKey)}</div>
                                            </div>
                                        </div>
                                        {selected.textKey && (
                                            <p className="whitespace-pre-line rounded-lg bg-black/45 p-4 text-sm leading-relaxed text-slate-100 backdrop-blur-sm">
                                                {formatGameText(t(selected.textKey))}
                                            </p>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}
