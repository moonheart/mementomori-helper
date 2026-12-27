import { useEffect, useMemo, useRef, useState } from 'react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Loader2, Play } from 'lucide-react';
import { ortegaApi } from '@/api/ortega-client';
import { PanelMB, PanelTabType } from '@/api/generated';
import { useMasterTable } from '@/hooks/useMasterData';
import { useLocalizationStore } from '@/store/localization-store';
import { BASE_URL, BASE_URL_RAW } from '@/lib/asset-constants';
import { formatGameText } from '@/lib/game-text';

function getPanelImageUrl(panel: PanelMB): string {
    const padded = String(panel.panelImageId).padStart(6, '0');
    const prefix = panel.tabType === PanelTabType.Title ? 'TITLE' : 'EVENT';
    return `${BASE_URL}/UI/PanelPictureBook/${prefix}_${padded}.png`;
}

function getPanelVideoUrl(panel: PanelMB): string {
    const padded = String(panel.panelMovieId || panel.panelImageId).padStart(6, '0');
    const prefix = panel.tabType === PanelTabType.Title ? 'TITLE' : 'EVENT';
    return `${BASE_URL_RAW}/PanelPictureBook/${prefix}_${padded}.mp4`;
}

export function PanelBookTab() {
    const { t } = useLocalizationStore();
    const { data: panelTable, loading } = useMasterTable<PanelMB>('PanelTable');
    const [tab, setTab] = useState<'event' | 'title'>('event');
    const [selected, setSelected] = useState<PanelMB | null>(null);
    const [videoFailed, setVideoFailed] = useState(false);
    const transitionedRef = useRef(false);

    useEffect(() => {
        if (transitionedRef.current) return;
        transitionedRef.current = true;
        ortegaApi.pictureBook.transitionPanelPictureBook({}).catch(() => {
            // Non-blocking: master gallery still renders even if API call fails.
        });
    }, []);

    const eventGroups = useMemo(() => {
        const list = (panelTable ?? [])
            .filter((p) => p.tabType === PanelTabType.Event)
            .sort((a, b) => a.eventGroupId - b.eventGroupId || a.sortOrder - b.sortOrder);
        const m = new Map<number, { title: string; items: PanelMB[] }>();
        for (const p of list) {
            if (!m.has(p.eventGroupId)) {
                m.set(p.eventGroupId, {
                    title: p.groupTitleKey ? t(p.groupTitleKey) : `#${p.eventGroupId}`,
                    items: [],
                });
            }
            m.get(p.eventGroupId)!.items.push(p);
        }
        return [...m.values()];
    }, [panelTable, t]);

    const titlePanels = useMemo(() => {
        return (panelTable ?? [])
            .filter((p) => p.tabType === PanelTabType.Title)
            .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    }, [panelTable]);

    if (loading) {
        return (
            <div className="flex justify-center py-16">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <Tabs value={tab} onValueChange={(v) => setTab(v as 'event' | 'title')}>
                <TabsList>
                    <TabsTrigger value="event">{t('PB_PANEL_EVENT')}</TabsTrigger>
                    <TabsTrigger value="title">{t('PB_PANEL_TITLE')}</TabsTrigger>
                </TabsList>
            </Tabs>

            {tab === 'event' ? (
                <div className="space-y-6">
                    {eventGroups.map((g, gi) => (
                        <section key={`${g.title}-${gi}`} className="space-y-2.5">
                            <h3 className="border-b pb-1 text-sm font-semibold">{g.title}</h3>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                {g.items.map((p) => (
                                    <button
                                        key={p.id}
                                        type="button"
                                        onClick={() => {
                                            setVideoFailed(false);
                                            setSelected(p);
                                        }}
                                        className="group overflow-hidden rounded-lg border bg-card text-left transition-colors hover:bg-accent/40"
                                    >
                                        <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted">
                                            <img
                                                src={getPanelImageUrl(p)}
                                                alt={p.scenarioTitleKey ? t(p.scenarioTitleKey) : ''}
                                                loading="lazy"
                                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                            />
                                        </div>
                                        {p.scenarioTitleKey && (
                                            <div className="truncate px-3 py-2 text-xs font-medium">
                                                {t(p.scenarioTitleKey)}
                                            </div>
                                        )}
                                    </button>
                                ))}
                            </div>
                        </section>
                    ))}
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="overflow-hidden rounded-lg border bg-card">
                        <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted">
                            <img
                                src={`${BASE_URL}/UI/PanelPictureBook/TITLE_OpeningMovie.png`}
                                alt={t('PB_OPENING_MOVIE')}
                                loading="lazy"
                                className="h-full w-full object-cover"
                            />
                            <span className="absolute left-2 top-2 rounded bg-black/65 px-2 py-0.5 text-[11px] text-white">
                                {t('PB_OPENING_MOVIE')}
                            </span>
                        </div>
                    </div>
                    {titlePanels.map((p) => (
                        <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                                setVideoFailed(false);
                                setSelected(p);
                            }}
                            className="group overflow-hidden rounded-lg border bg-card text-left transition-colors hover:bg-accent/40"
                        >
                            <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted">
                                <img
                                    src={getPanelImageUrl(p)}
                                    alt={p.scenarioTitleKey ? t(p.scenarioTitleKey) : ''}
                                    loading="lazy"
                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                />
                                <span className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white">
                                    <Play className="h-3.5 w-3.5 fill-current" />
                                </span>
                            </div>
                        </button>
                    ))}
                </div>
            )}

            <Dialog open={selected !== null} onOpenChange={(v) => !v && setSelected(null)}>
                <DialogContent className="sm:max-w-[920px] max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden">
                    {selected && (
                        <>
                            <div className="shrink-0 bg-black">
                                {videoFailed ? (
                                    <img
                                        src={getPanelImageUrl(selected)}
                                        alt=""
                                        className="block w-full h-auto max-h-[58vh] object-contain"
                                    />
                                ) : (
                                    <video
                                        key={selected.id}
                                        src={getPanelVideoUrl(selected)}
                                        poster={getPanelImageUrl(selected)}
                                        controls
                                        autoPlay
                                        loop
                                        playsInline
                                        onError={() => setVideoFailed(true)}
                                        className="block w-full h-auto max-h-[58vh] object-contain"
                                    />
                                )}
                            </div>
                            <div className="min-h-0 flex-1 overflow-y-auto p-5 space-y-3">
                                <DialogHeader>
                                    <DialogTitle>
                                        {selected.scenarioTitleKey
                                            ? t(selected.scenarioTitleKey)
                                            : selected.groupTitleKey
                                              ? t(selected.groupTitleKey)
                                              : t('PB_TAB_PANEL')}
                                    </DialogTitle>
                                </DialogHeader>
                                {selected.scenarioTextKey && (
                                    <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                                        {formatGameText(t(selected.scenarioTextKey))}
                                    </p>
                                )}
                            </div>
                        </>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}
