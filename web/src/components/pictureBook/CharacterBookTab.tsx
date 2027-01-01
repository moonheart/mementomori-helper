import { useEffect, useMemo, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, Search, Music2, Volume2, BookOpen, MessageSquare, Sparkles, ImageOff } from 'lucide-react';
import { ortegaApi } from '@/api/ortega-client';
import {
    BaseParameterType,
    BattleParameterType,
    ChangeParameterType,
    CharacterBloodType,
    CharacterCollectionLevelMB,
    CharacterCollectionMB,
    CharacterDetailVoiceMB,
    CharacterMB,
    CharacterProfileMB,
    CharacterRarityFlags,
    CharacterStoryMB,
    ElementType,
    JobFlags,
    MonologueMB,
} from '@/api/generated';
import { useMasterTable } from '@/hooks/useMasterData';
import { Live2DDialog } from '@/components/character/Live2DDialog';
import { useAccountStore } from '@/store/accountStore';
import { useLocalizationStore } from '@/store/localization-store';
import { CharacterIconManager } from '@/lib/asset-manager';
import { BASE_URL, BASE_URL_LOCAL } from '@/lib/asset-constants';
import { formatGameText } from '@/lib/game-text';

const ELEMENTS: { value: ElementType; key: string; icon: string }[] = [
    { value: ElementType.Blue, key: '[ElementTypeBlue]', icon: `${BASE_URL_LOCAL}/Atlas/icon_element_1.png` },
    { value: ElementType.Red, key: '[ElementTypeRed]', icon: `${BASE_URL_LOCAL}/Atlas/icon_element_2.png` },
    { value: ElementType.Green, key: '[ElementTypeGreen]', icon: `${BASE_URL_LOCAL}/Atlas/icon_element_3.png` },
    { value: ElementType.Yellow, key: '[ElementTypeYellow]', icon: `${BASE_URL_LOCAL}/Atlas/icon_element_4.png` },
    { value: ElementType.Light, key: '[ElementTypeLight]', icon: `${BASE_URL_LOCAL}/Atlas/icon_element_5.png` },
    { value: ElementType.Dark, key: '[ElementTypeDark]', icon: `${BASE_URL_LOCAL}/Atlas/icon_element_6.png` },
];

const JOBS: { value: JobFlags; key: string; icon: string }[] = [
    { value: JobFlags.Warrior, key: '[JobFlagsWarrior]', icon: `${BASE_URL_LOCAL}/Atlas/icon_job_warrior.png` },
    { value: JobFlags.Sniper, key: '[JobFlagsSniper]', icon: `${BASE_URL_LOCAL}/Atlas/icon_job_sniper.png` },
    { value: JobFlags.Sorcerer, key: '[JobFlagsSorcerer]', icon: `${BASE_URL_LOCAL}/Atlas/icon_job_sorcerer.png` },
];

const RARITY_LABELS: Partial<Record<CharacterRarityFlags, string>> = {
    [CharacterRarityFlags.N]: 'N',
    [CharacterRarityFlags.R]: 'R',
    [CharacterRarityFlags.RPlus]: 'R+',
    [CharacterRarityFlags.SR]: 'SR',
    [CharacterRarityFlags.SRPlus]: 'SR+',
    [CharacterRarityFlags.SSR]: 'SSR',
    [CharacterRarityFlags.SSRPlus]: 'SSR+',
    [CharacterRarityFlags.UR]: 'UR',
    [CharacterRarityFlags.URPlus]: 'UR+',
    [CharacterRarityFlags.LR]: 'LR',
    [CharacterRarityFlags.LRPlus]: 'LR+',
    [CharacterRarityFlags.LRPlus2]: 'LR+2',
    [CharacterRarityFlags.LRPlus3]: 'LR+3',
    [CharacterRarityFlags.LRPlus4]: 'LR+4',
    [CharacterRarityFlags.LRPlus5]: 'LR+5',
    [CharacterRarityFlags.LRPlus6]: 'LR+6',
    [CharacterRarityFlags.LRPlus7]: 'LR+7',
    [CharacterRarityFlags.LRPlus8]: 'LR+8',
    [CharacterRarityFlags.LRPlus9]: 'LR+9',
    [CharacterRarityFlags.LRPlus10]: 'LR+10',
};

function formatParamValue(changeType: ChangeParameterType, value: number): string {
    if (changeType === ChangeParameterType.AdditionPercent) {
        const pct = value / 100;
        return `+${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
    }
    if (changeType === ChangeParameterType.CharacterLevelConstantMultiplicationAddition) {
        return `+Lv×${value}`;
    }
    return `+${value.toLocaleString()}`;
}

const BLOOD_LABELS: Record<number, string> = {
    [CharacterBloodType.A]: 'A',
    [CharacterBloodType.B]: 'B',
    [CharacterBloodType.O]: 'O',
    [CharacterBloodType.AB]: 'AB',
};

function formatBirthday(b?: number): string {
    if (!b || b <= 0) return '-';
    const month = Math.floor(b / 100);
    const day = b % 100;
    return `${month}/${day}`;
}

function getCharacterSongUrl(charId: number, lang: 'JP' | 'US'): string {
    const pad = String(charId).padStart(6, '0');
    return `${BASE_URL}/CharacterSong/CHR_${pad}/CHR_${pad}_SONG_${lang}.wav`;
}

function getMonologueVoiceUrl(charId: number, lang: 'JP' | 'US'): string {
    const pad = String(charId).padStart(6, '0');
    return `${BASE_URL}/Voice/${lang}/Character/CHR_${pad}/Common/CV_${lang}_${pad}_Monologue_001.wav`;
}

function getMypageVoiceUrl(charId: number, timelineId: number, lang: 'JP' | 'US'): string {
    const pad = String(charId).padStart(6, '0');
    const tid = String(timelineId).padStart(3, '0');
    return `${BASE_URL}/Voice/${lang}/Character/CHR_${pad}/Common/CV_${lang}_${pad}_Mypage_${tid}.wav`;
}

function CharacterDetailPortrait({ characterId, alt }: { characterId: number; alt: string }) {
    const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');

    return (
        <div
            className="relative aspect-square overflow-hidden rounded-lg border bg-muted"
            aria-busy={status === 'loading'}
        >
            {status === 'loading' && (
                <div aria-hidden="true" className="absolute inset-0">
                    <img
                        src={CharacterIconManager.getWideUrl(characterId)}
                        alt=""
                        className="h-full w-full scale-110 object-cover opacity-60 blur-md"
                    />
                    <div className="absolute inset-0 animate-pulse bg-muted/50" />
                    <div className="absolute inset-0 flex items-center justify-center">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                </div>
            )}
            {status === 'error' ? (
                <div
                    role="img"
                    aria-label={alt}
                    className="flex h-full w-full items-center justify-center text-muted-foreground"
                >
                    <ImageOff className="h-8 w-8" />
                </div>
            ) : (
                <img
                    src={CharacterIconManager.getDetailUrl(characterId)}
                    alt={alt}
                    onLoad={() => setStatus('loaded')}
                    onError={() => setStatus('error')}
                    className={`h-full w-full object-cover transition-opacity duration-300 ${
                        status === 'loaded' ? 'opacity-100' : 'opacity-0'
                    }`}
                />
            )}
        </div>
    );
}

export function CharacterBookTab() {
    const { t } = useLocalizationStore();
    const { data: characterTable, loading: loadingChars } = useMasterTable<CharacterMB>('CharacterTable');
    const { data: profileTable } = useMasterTable<CharacterProfileMB>('CharacterProfileTable');
    const { data: storyTable } = useMasterTable<CharacterStoryMB>('CharacterStoryTable');
    const { data: voiceTable } = useMasterTable<CharacterDetailVoiceMB>('CharacterDetailVoiceTable');
    const { data: monologueTable } = useMasterTable<MonologueMB>('MonologueTable');
    const { data: collectionTable } = useMasterTable<CharacterCollectionMB>('CharacterCollectionTable');
    const { data: collectionLevelTable } = useMasterTable<CharacterCollectionLevelMB>('CharacterCollectionLevelTable');
    const getCurrentUserSyncData = useAccountStore((s) => s.getCurrentUserSyncData);

    const [elementFilter, setElementFilter] = useState<ElementType | 0>(0);
    const [jobFilter, setJobFilter] = useState<JobFlags | 0>(0);
    const [monologueOnly, setMonologueOnly] = useState(false);
    const [search, setSearch] = useState('');
    const [selected, setSelected] = useState<CharacterMB | null>(null);
    const [detailTab, setDetailTab] = useState<'profile' | 'memory' | 'voice' | 'arcana' | 'monologue' | 'song'>('profile');
    const [voiceLang, setVoiceLang] = useState<'JP' | 'US'>('JP');
    const [live2dOpen, setLive2dOpen] = useState(false);
    const [collaboIds, setCollaboIds] = useState<Set<number>>(new Set());

    useEffect(() => {
        let cancelled = false;
        ortegaApi.pictureBook
            .getCharacterPictureBookInfo({})
            .then((res) => {
                if (!cancelled && res.collaboGachaAvailableCharacterIdList) {
                    setCollaboIds(new Set(res.collaboGachaAvailableCharacterIdList));
                }
            })
            .catch(() => {
                // Ignore if offline or unsupported; master list still renders cleanly.
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const ownedIds = useMemo(() => {
        const set = new Set<number>();
        const sync = getCurrentUserSyncData();
        for (const c of sync?.userCharacterDtoInfos ?? []) {
            set.add(c.characterId);
        }
        return set;
    }, [getCurrentUserSyncData]);

    const profileMap = useMemo(() => {
        const m = new Map<number, CharacterProfileMB>();
        for (const p of profileTable ?? []) m.set(p.id, p);
        return m;
    }, [profileTable]);

    const monologueCharIds = useMemo(() => {
        const set = new Set<number>();
        for (const m of monologueTable ?? []) set.add(m.characterId);
        return set;
    }, [monologueTable]);

    const filtered = useMemo(() => {
        const list = (characterTable ?? []).filter((c) => {
            if (elementFilter !== 0 && c.elementType !== elementFilter) return false;
            if (jobFilter !== 0 && (c.jobFlags & jobFilter) === 0) return false;
            if (monologueOnly && !monologueCharIds.has(c.id)) return false;
            if (search.trim()) {
                const q = search.trim().toLowerCase();
                const name = t(c.nameKey).toLowerCase();
                const name2 = c.name2Key ? t(c.name2Key).toLowerCase() : '';
                if (!name.includes(q) && !name2.includes(q)) return false;
            }
            return true;
        });
        return list.sort(
            (a, b) => b.rarityFlags - a.rarityFlags || a.elementType - b.elementType || a.id - b.id
        );
    }, [characterTable, elementFilter, jobFilter, monologueOnly, monologueCharIds, search, t]);

    const groupedByRarity = useMemo(() => {
        const order: CharacterRarityFlags[] = [
            CharacterRarityFlags.LR,
            CharacterRarityFlags.UR,
            CharacterRarityFlags.SSR,
            CharacterRarityFlags.SR,
            CharacterRarityFlags.R,
            CharacterRarityFlags.N,
        ];
        const m = new Map<number, CharacterMB[]>();
        for (const c of filtered) {
            if (!m.has(c.rarityFlags)) m.set(c.rarityFlags, []);
            m.get(c.rarityFlags)!.push(c);
        }
        return order
            .filter((r) => m.has(r))
            .map((r) => ({ rarity: r, label: RARITY_LABELS[r] ?? '?', list: m.get(r)! }));
    }, [filtered]);

    const getElementIconUrl = (el: ElementType) => `${BASE_URL_LOCAL}/Atlas/icon_element_${el}.png`;
    const selectedProfile = selected ? profileMap.get(selected.id) : undefined;
    const selectedOwned = selected ? ownedIds.has(selected.id) : false;

    const selectedStories = useMemo(() => {
        if (!selected) return [];
        return (storyTable ?? [])
            .filter((s) => s.characterId === selected.id)
            .sort((a, b) => a.episodeId - b.episodeId || a.id - b.id);
    }, [storyTable, selected]);

    const selectedVoices = useMemo(() => {
        if (!selected) return [];
        return (voiceTable ?? [])
            .filter((v) => v.characterId === selected.id)
            .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    }, [voiceTable, selected]);

    const selectedMonologue = useMemo(() => {
        if (!selected) return undefined;
        return (monologueTable ?? []).find((m) => m.characterId === selected.id);
    }, [monologueTable, selected]);

    const charMapById = useMemo(() => {
        const m = new Map<number, CharacterMB>();
        for (const c of characterTable ?? []) m.set(c.id, c);
        return m;
    }, [characterTable]);

    const selectedArcanas = useMemo(() => {
        if (!selected) return [];
        const cols = (collectionTable ?? []).filter((c) =>
            (c.requiredCharacterIds ?? []).includes(selected.id)
        );
        return cols.map((col) => {
            const levels = (collectionLevelTable ?? [])
                .filter((lv) => lv.collectionId === col.id)
                .sort((a, b) => a.collectionLevel - b.collectionLevel);
            return { col, levels };
        });
    }, [collectionTable, collectionLevelTable, selected]);

    if (loadingChars) {
        return (
            <div className="flex justify-center py-16">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => {
                            setElementFilter(0);
                            setJobFilter(0);
                            setMonologueOnly(false);
                        }}
                        title={t('PB_FILTER_ALL')}
                        className={`flex h-9 w-9 items-center justify-center rounded-full border-2 text-[11px] font-bold transition-all ${
                            elementFilter === 0 && jobFilter === 0 && !monologueOnly
                                ? 'border-primary bg-primary/15 text-primary shadow-sm scale-105'
                                : 'border-border bg-card text-muted-foreground hover:bg-accent'
                        }`}
                    >
                        ALL
                    </button>
                    {ELEMENTS.map((el) => {
                        const active = elementFilter === el.value;
                        return (
                            <button
                                key={el.value}
                                type="button"
                                title={t(el.key)}
                                onClick={() => setElementFilter(active ? 0 : el.value)}
                                className={`flex h-9 w-9 items-center justify-center rounded-full border-2 p-1 transition-all ${
                                    active
                                        ? 'border-primary bg-primary/15 shadow-sm scale-105'
                                        : 'border-border bg-card opacity-75 hover:opacity-100'
                                }`}
                            >
                                <img src={el.icon} alt={t(el.key)} className="h-6 w-6 object-contain" />
                            </button>
                        );
                    })}
                    <div className="mx-1 h-5 w-px bg-border" />
                    {JOBS.map((j) => {
                        const active = jobFilter === j.value;
                        return (
                            <button
                                key={j.value}
                                type="button"
                                title={t(j.key)}
                                onClick={() => setJobFilter(active ? 0 : j.value)}
                                className={`flex h-9 w-9 items-center justify-center rounded-md border-2 p-1 transition-all ${
                                    active
                                        ? 'border-primary bg-primary/15 shadow-sm scale-105'
                                        : 'border-border bg-card opacity-75 hover:opacity-100'
                                }`}
                            >
                                <img src={j.icon} alt={t(j.key)} className="h-6 w-6 object-contain" />
                            </button>
                        );
                    })}
                    <button
                        type="button"
                        title={t('PB_DETAIL_MONOLOGUE')}
                        onClick={() => setMonologueOnly((v) => !v)}
                        className={`flex h-9 w-9 items-center justify-center rounded-full border-2 p-1 transition-all ${
                            monologueOnly
                                ? 'border-primary bg-primary/15 shadow-sm scale-105'
                                : 'border-border bg-card opacity-75 hover:opacity-100'
                        }`}
                    >
                        <img
                            src={`${BASE_URL_LOCAL}/Atlas/icon_monologue_filter.png`}
                            alt={t('PB_DETAIL_MONOLOGUE')}
                            className="h-6 w-6 object-contain"
                        />
                    </button>
                </div>
                <div className="relative w-full sm:w-52">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={t('PB_SEARCH_CHAR')}
                        className="h-8 pl-8 text-xs"
                    />
                </div>
            </div>

            <div className="text-xs text-muted-foreground">
                {t('PB_CHAR_COUNT', [ownedIds.size, filtered.length])}
            </div>

            <div className="space-y-6">
                {groupedByRarity.map((group) => (
                    <section key={group.rarity} className="space-y-3">
                        <h3 className="rounded bg-gradient-to-r from-muted to-transparent px-3 py-1 text-sm font-semibold">
                            {group.label}
                        </h3>
                        <div className="flex flex-wrap gap-5 px-1.5 pt-1">
                            {group.list.map((ch) => {
                                const owned = ownedIds.has(ch.id);
                                const isCollabo = collaboIds.has(ch.id);
                                const hasMonologue = monologueCharIds.has(ch.id);
                                const frameSrc =
                                    ch.rarityFlags >= CharacterRarityFlags.SR
                                        ? `${BASE_URL_LOCAL}/Atlas/frame_wide_lr_slice.png`
                                        : `${BASE_URL_LOCAL}/Atlas/frame_wide_slice.png`;
                                const cardW = 196;
                                const cardH = Math.round((cardW * 152) / 256);
                                const scale = cardW / 256;
                                return (
                                    <button
                                        key={ch.id}
                                        type="button"
                                        onClick={() => setSelected(ch)}
                                        className="group flex flex-col items-center gap-2 text-center transition-transform hover:-translate-y-0.5"
                                        style={{ width: cardW }}
                                    >
                                        <div className="relative" style={{ width: cardW, height: cardH }}>
                                            <div
                                                className="relative"
                                                style={{
                                                    width: 256,
                                                    height: 152,
                                                    transform: `scale(${scale})`,
                                                    transformOrigin: 'top left',
                                                }}
                                            >
                                                {/* 1. Image-Base (plate_character_white_slice, ppuMult=1.5 -> 25/1.5=16.7px) */}
                                                <div
                                                    aria-hidden="true"
                                                    className="pointer-events-none absolute inset-0"
                                                    style={{
                                                        borderStyle: 'solid',
                                                        borderColor: 'transparent',
                                                        borderWidth: '16.7px',
                                                        borderImageSource: `url(${BASE_URL_LOCAL}/Atlas/plate_character_white_slice.png)`,
                                                        borderImageSlice: '25 fill',
                                                        borderImageWidth: '16.7px',
                                                        borderImageRepeat: 'stretch',
                                                    }}
                                                />
                                                {/* 2. ImageCharacter (stretch 0,0 -> 1,1) */}
                                                <div className="absolute inset-0 overflow-hidden rounded-[6px]">
                                                    <img
                                                        src={CharacterIconManager.getWideUrl(ch.id)}
                                                        alt={t(ch.nameKey)}
                                                        loading="lazy"
                                                        className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 ${
                                                            owned ? '' : 'grayscale opacity-75'
                                                        }`}
                                                    />
                                                </div>
                                                {/* 3. ImageFrame (Unity pos=(-2.3, 2.1), sizeDelta=(8.6, 4.1), m_Border T=98 R=17 B=21 L=93, ppuMult=1.0) */}
                                                <div
                                                    aria-hidden="true"
                                                    className="pointer-events-none absolute"
                                                    style={{
                                                        left: -6.6,
                                                        right: -2.0,
                                                        top: -4.15,
                                                        bottom: 0.05,
                                                        borderStyle: 'solid',
                                                        borderColor: 'transparent',
                                                        borderWidth: '98px 17px 21px 93px',
                                                        borderImageSource: `url(${frameSrc})`,
                                                        borderImageSlice: '98 17 21 93',
                                                        borderImageWidth: '98px 17px 21px 93px',
                                                        borderImageRepeat: 'stretch',
                                                    }}
                                                />
                                                {/* ImageElement (top-left, pos=(1.5, -3.1), size=37x37) */}
                                                {ch.elementType >= 1 && ch.elementType <= 6 && (
                                                    <img
                                                        src={getElementIconUrl(ch.elementType)}
                                                        alt=""
                                                        aria-hidden="true"
                                                        className="pointer-events-none absolute object-contain drop-shadow"
                                                        style={{ left: 1.5, top: 3.1, width: 37, height: 37 }}
                                                    />
                                                )}
                                                {/* Image-MonologueMark (bottom-right, pos=(1.5, -4.0), size=60x60) */}
                                                {hasMonologue && (
                                                    <img
                                                        src={`${BASE_URL_LOCAL}/Atlas/icon_monologue.png`}
                                                        alt=""
                                                        aria-hidden="true"
                                                        className="pointer-events-none absolute object-contain drop-shadow"
                                                        style={{ right: -1.5, bottom: -4, width: 60, height: 60 }}
                                                    />
                                                )}
                                                {/* 联动/可获取小红点 */}
                                                {isCollabo && owned && (
                                                    <span className="pointer-events-none absolute -right-1 -top-1 h-4 w-4 rounded-full bg-orange-500 ring-2 ring-background" />
                                                )}
                                            </div>
                                        </div>
                                        <span className="w-full truncate text-xs font-medium text-foreground">
                                            {t(ch.nameKey)}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                ))}
            </div>

            <Dialog
                open={selected !== null}
                onOpenChange={(v) => {
                    if (!v) {
                        setSelected(null);
                        setDetailTab('profile');
                        setLive2dOpen(false);
                    }
                }}
            >
                <DialogContent className="sm:max-w-[880px] max-h-[88vh] flex flex-col">
                    {selected && (
                        <>
                            <DialogHeader className="shrink-0">
                                <DialogTitle className="flex flex-wrap items-center gap-2">
                                    <span>
                                        {selected.name2Key ? `${t(selected.name2Key)} ` : ''}
                                        {t(selected.nameKey)}
                                    </span>
                                    <Badge variant="outline">
                                        {RARITY_LABELS[selected.rarityFlags] ?? '?'}
                                    </Badge>
                                    <Badge variant={selectedOwned ? 'default' : 'secondary'}>
                                        {selectedOwned ? t('PB_OWNED') : t('PB_NOT_OWNED')}
                                    </Badge>
                                </DialogTitle>
                            </DialogHeader>
                            <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden sm:grid-cols-[240px_1fr]">
                                <div className="flex flex-col gap-2">
                                    <CharacterDetailPortrait
                                        key={selected.id}
                                        characterId={selected.id}
                                        alt={t(selected.nameKey)}
                                    />
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-8 w-full text-xs gap-1.5"
                                        onClick={() => setLive2dOpen(true)}
                                    >
                                        <Sparkles className="h-3.5 w-3.5" />
                                        Live2D
                                    </Button>
                                    {(detailTab === 'voice' || detailTab === 'monologue' || detailTab === 'song' || detailTab === 'profile') && (
                                        <div className="space-y-1">
                                            <div className="text-[11px] text-muted-foreground text-center">
                                                {t('PB_AUDIO_LANG')}
                                            </div>
                                            <div className="flex gap-1.5">
                                                <Button
                                                    size="sm"
                                                    variant={voiceLang === 'JP' ? 'default' : 'outline'}
                                                    className="flex-1 h-7 text-xs"
                                                    onClick={() => setVoiceLang('JP')}
                                                >
                                                    JP
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant={voiceLang === 'US' ? 'default' : 'outline'}
                                                    className="flex-1 h-7 text-xs"
                                                    onClick={() => setVoiceLang('US')}
                                                >
                                                    EN
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                <Tabs
                                    value={detailTab}
                                    onValueChange={(v) => setDetailTab(v as typeof detailTab)}
                                    className="flex min-h-0 flex-col overflow-hidden"
                                >
                                    <TabsList className="grid w-full shrink-0 grid-cols-6 h-auto">
                                        <TabsTrigger value="profile" className="text-xs py-1.5">
                                            {t('PB_DETAIL_PROFILE')}
                                        </TabsTrigger>
                                        <TabsTrigger value="memory" className="text-xs py-1.5 gap-1">
                                            <BookOpen className="h-3.5 w-3.5 hidden sm:inline" />
                                            {t('PB_DETAIL_MEMORY')}
                                        </TabsTrigger>
                                        <TabsTrigger value="voice" className="text-xs py-1.5 gap-1">
                                            <MessageSquare className="h-3.5 w-3.5 hidden sm:inline" />
                                            {t('PB_DETAIL_VOICE')}
                                        </TabsTrigger>
                                        <TabsTrigger value="arcana" className="text-xs py-1.5">
                                            {t('PB_DETAIL_ARCANA')}
                                        </TabsTrigger>
                                        <TabsTrigger value="monologue" className="text-xs py-1.5 gap-1">
                                            <Sparkles className="h-3.5 w-3.5 hidden sm:inline" />
                                            {t('PB_DETAIL_MONOLOGUE')}
                                        </TabsTrigger>
                                        <TabsTrigger value="song" className="text-xs py-1.5 gap-1">
                                            <Music2 className="h-3.5 w-3.5 hidden sm:inline" />
                                            {t('PB_DETAIL_SONG')}
                                        </TabsTrigger>
                                    </TabsList>

                                    <div className="min-h-0 flex-1 overflow-y-auto pt-3 pr-1">
                                        <TabsContent value="profile" className="m-0 space-y-4">
                                            {selectedProfile ? (
                                                <>
                                                    <div className="grid grid-cols-2 gap-2 text-xs">
                                                        <div className="rounded-md border px-2.5 py-1.5">
                                                            <span className="text-muted-foreground">{t('PB_HEIGHT')}: </span>
                                                            <span className="font-medium">
                                                                {selectedProfile.height ? `${selectedProfile.height} cm` : '-'}
                                                            </span>
                                                        </div>
                                                        <div className="rounded-md border px-2.5 py-1.5">
                                                            <span className="text-muted-foreground">{t('PB_WEIGHT')}: </span>
                                                            <span className="font-medium">
                                                                {selectedProfile.weight ? `${selectedProfile.weight} kg` : '-'}
                                                            </span>
                                                        </div>
                                                        <div className="rounded-md border px-2.5 py-1.5">
                                                            <span className="text-muted-foreground">{t('PB_BIRTHDAY')}: </span>
                                                            <span className="font-medium">
                                                                {formatBirthday(selectedProfile.birthday)}
                                                            </span>
                                                        </div>
                                                        <div className="rounded-md border px-2.5 py-1.5">
                                                            <span className="text-muted-foreground">{t('PB_BLOOD')}: </span>
                                                            <span className="font-medium">
                                                                {BLOOD_LABELS[selectedProfile.bloodType] ?? '-'}
                                                            </span>
                                                        </div>
                                                        {(voiceLang === 'US' && selectedProfile.characterVoiceUSKey
                                                            ? selectedProfile.characterVoiceUSKey
                                                            : selectedProfile.characterVoiceJPKey) && (
                                                            <div className="col-span-2 rounded-md border px-2.5 py-1.5">
                                                                <span className="text-muted-foreground">{t('PB_CV')}: </span>
                                                                <span className="font-medium">
                                                                    {t(
                                                                        voiceLang === 'US' && selectedProfile.characterVoiceUSKey
                                                                            ? selectedProfile.characterVoiceUSKey
                                                                            : selectedProfile.characterVoiceJPKey
                                                                    )}
                                                                </span>
                                                            </div>
                                                        )}
                                                        {(voiceLang === 'US' && selectedProfile.lamentUSKey
                                                            ? selectedProfile.lamentUSKey
                                                            : selectedProfile.lamentJPKey) && (
                                                            <div className="col-span-2 flex items-center gap-1.5 rounded-md border px-2.5 py-1.5">
                                                                <Music2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                                                <span className="font-medium">
                                                                    {t(
                                                                        voiceLang === 'US' && selectedProfile.lamentUSKey
                                                                            ? selectedProfile.lamentUSKey
                                                                            : selectedProfile.lamentJPKey
                                                                    )}
                                                                </span>
                                                            </div>
                                                        )}
                                                    </div>
                                                    {selectedProfile.descriptionKey && (
                                                        <p className="whitespace-pre-line rounded-md border bg-muted/30 p-3 text-sm leading-relaxed">
                                                            {formatGameText(t(selectedProfile.descriptionKey))}
                                                        </p>
                                                    )}
                                                </>
                                            ) : (
                                                <div className="py-6 text-sm text-muted-foreground">
                                                    {t('PB_NO_PROFILE')}
                                                </div>
                                            )}
                                        </TabsContent>

                                        <TabsContent value="memory" className="m-0 space-y-3">
                                            {selectedStories.length === 0 ? (
                                                <div className="py-8 text-center text-sm text-muted-foreground">
                                                    {t('PB_EMPTY')}
                                                </div>
                                            ) : (
                                                selectedStories.map((st) => (
                                                    <div key={st.id} className="rounded-lg border bg-card p-3.5 space-y-2">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div className="font-semibold text-sm">
                                                                {st.titleKey ? t(st.titleKey) : `#${st.episodeId}`}
                                                            </div>
                                                            <Badge variant="outline" className="text-[10px]">
                                                                Ep.{st.episodeId}
                                                            </Badge>
                                                        </div>
                                                        {st.textKey && (
                                                            <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                                                                {formatGameText(t(st.textKey))}
                                                            </p>
                                                        )}
                                                    </div>
                                                ))
                                            )}
                                        </TabsContent>

                                        <TabsContent value="voice" className="m-0 space-y-2.5">
                                            {selectedVoices.length === 0 ? (
                                                <div className="py-8 text-center text-sm text-muted-foreground">
                                                    {t('PB_EMPTY')}
                                                </div>
                                            ) : (
                                                selectedVoices.map((v) => {
                                                    const timelineId = v.path?.timelineId ?? 0;
                                                    const canPlay = timelineId > 0 && v.path?.timelineType === 0;
                                                    return (
                                                        <div key={v.id} className="rounded-lg border bg-card p-3 space-y-2">
                                                            <div className="flex items-start justify-between gap-2">
                                                                <div className="space-y-0.5 min-w-0">
                                                                    {v.unlockedVoiceButtonTextKey && (
                                                                        <div className="text-xs font-medium text-muted-foreground">
                                                                            {t(v.unlockedVoiceButtonTextKey)}
                                                                        </div>
                                                                    )}
                                                                    {v.subtitleKey && (
                                                                        <div className="whitespace-pre-line text-sm leading-snug">
                                                                            {formatGameText(t(v.subtitleKey))}
                                                                        </div>
                                                                    )}
                                                                </div>
                                                                {canPlay && (
                                                                    <Volume2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                                                                )}
                                                            </div>
                                                            {canPlay && (
                                                                <audio
                                                                    key={`${selected.id}-${timelineId}-${voiceLang}`}
                                                                    controls
                                                                    preload="none"
                                                                    className="h-8 w-full"
                                                                    src={getMypageVoiceUrl(selected.id, timelineId, voiceLang)}
                                                                />
                                                            )}
                                                        </div>
                                                    );
                                                })
                                            )}
                                        </TabsContent>

                                        <TabsContent value="arcana" className="m-0 space-y-3">
                                            {selectedArcanas.length === 0 ? (
                                                <div className="py-8 text-center text-sm text-muted-foreground">
                                                    {t('PB_EMPTY')}
                                                </div>
                                            ) : (
                                                selectedArcanas.map(({ col, levels }) => (
                                                    <div key={col.id} className="rounded-lg border bg-card p-3.5 space-y-2.5">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div className="font-semibold text-sm">
                                                                {t(col.nameKey)}
                                                            </div>
                                                            <Badge variant="outline" className="text-[10px]">
                                                                Lv.1-{levels.length || 1}
                                                            </Badge>
                                                        </div>
                                                        <div className="flex flex-wrap gap-2">
                                                            {(col.requiredCharacterIds ?? []).map((cid) => {
                                                                const ch = charMapById.get(cid);
                                                                const owned = ownedIds.has(cid);
                                                                return (
                                                                    <button
                                                                        key={cid}
                                                                        type="button"
                                                                        onClick={() => ch && setSelected(ch)}
                                                                        className="flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-colors hover:bg-accent/50"
                                                                    >
                                                                        <img
                                                                            src={CharacterIconManager.getAvatarUrl(cid)}
                                                                            alt=""
                                                                            className={`h-6 w-6 rounded object-cover ${owned ? '' : 'grayscale opacity-65'}`}
                                                                        />
                                                                        <span>{ch ? t(ch.nameKey) : `#${cid}`}</span>
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                        {levels.length > 0 && (
                                                            <div className="space-y-1.5 pt-1 text-xs">
                                                                {levels.map((lv) => {
                                                                    const parts: string[] = [];
                                                                    if (lv.maxLevelIncreaseValue > 0) {
                                                                        parts.push(`Max Lv +${lv.maxLevelIncreaseValue}`);
                                                                    }
                                                                    for (const b of lv.baseParameterChangeInfos ?? []) {
                                                                        const name = t(`[BaseParameterType${BaseParameterType[b.baseParameterType]}]`);
                                                                        parts.push(`${name} ${formatParamValue(b.changeParameterType, b.value)}`);
                                                                    }
                                                                    for (const b of lv.battleParameterChangeInfos ?? []) {
                                                                        const name = t(`[BattleParameterType${BattleParameterType[b.battleParameterType]}]`);
                                                                        parts.push(`${name} ${formatParamValue(b.changeParameterType, b.value)}`);
                                                                    }
                                                                    return (
                                                                        <div
                                                                            key={lv.id}
                                                                            className="flex flex-wrap items-center justify-between gap-2 rounded bg-muted/40 px-2.5 py-1"
                                                                        >
                                                                            <span className="shrink-0 font-medium text-foreground">
                                                                                Lv.{lv.collectionLevel}{' '}
                                                                                <span className="text-muted-foreground font-normal">
                                                                                    ({RARITY_LABELS[lv.characterRarityFlags] ?? lv.characterRarityFlags})
                                                                                </span>
                                                                            </span>
                                                                            <span className="text-right text-muted-foreground tabular-nums">
                                                                                {parts.join(' · ') || '-'}
                                                                            </span>
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}
                                                    </div>
                                                ))
                                            )}
                                        </TabsContent>

                                        <TabsContent value="monologue" className="m-0 space-y-3">
                                            <div className="rounded-lg border bg-card p-3 space-y-2">
                                                <div className="text-xs font-medium text-muted-foreground">
                                                    {t('PB_DETAIL_MONOLOGUE')}
                                                </div>
                                                <audio
                                                    key={`mono-${selected.id}-${voiceLang}`}
                                                    controls
                                                    preload="none"
                                                    className="h-9 w-full"
                                                    src={getMonologueVoiceUrl(selected.id, voiceLang)}
                                                />
                                            </div>
                                            {(() => {
                                                const lines =
                                                    voiceLang === 'US' && selectedMonologue?.monologueSettingDatasUS?.length
                                                        ? selectedMonologue.monologueSettingDatasUS
                                                        : (selectedMonologue?.monologueSettingDatasJP ?? []);
                                                if (lines.length === 0) {
                                                    const fallbackKey =
                                                        voiceLang === 'US' && selectedProfile?.lyricsUSKey
                                                            ? selectedProfile.lyricsUSKey
                                                            : selectedProfile?.lyricsJPKey;
                                                    return fallbackKey ? (
                                                        <p className="whitespace-pre-line rounded-md border bg-muted/30 p-3 text-sm leading-relaxed">
                                                            {formatGameText(t(fallbackKey))}
                                                        </p>
                                                    ) : (
                                                        <div className="py-6 text-center text-sm text-muted-foreground">
                                                            {t('PB_EMPTY')}
                                                        </div>
                                                    );
                                                }
                                                return (
                                                    <div className="space-y-1.5 rounded-md border bg-muted/20 p-3">
                                                        {lines.map((ln, idx) => (
                                                            <div
                                                                key={idx}
                                                                className="whitespace-pre-line text-sm leading-relaxed"
                                                            >
                                                                {formatGameText(t(ln.songLyricsKey))}
                                                            </div>
                                                        ))}
                                                    </div>
                                                );
                                            })()}
                                        </TabsContent>

                                        <TabsContent value="song" className="m-0 space-y-3">
                                            <div className="rounded-lg border bg-card p-3 space-y-2">
                                                <div className="flex items-center gap-2 text-sm font-medium">
                                                    <Music2 className="h-4 w-4 text-primary" />
                                                    <span>
                                                        {selectedProfile
                                                            ? t(
                                                                  voiceLang === 'US' && selectedProfile.lamentUSKey
                                                                      ? selectedProfile.lamentUSKey
                                                                      : selectedProfile.lamentJPKey
                                                              )
                                                            : t('PB_DETAIL_SONG')}
                                                    </span>
                                                </div>
                                                <audio
                                                    key={`song-${selected.id}-${voiceLang}`}
                                                    controls
                                                    preload="none"
                                                    className="h-9 w-full"
                                                    src={getCharacterSongUrl(selected.id, voiceLang)}
                                                />
                                            </div>
                                            {selectedProfile &&
                                                (voiceLang === 'US' && selectedProfile.lyricsUSKey
                                                    ? selectedProfile.lyricsUSKey
                                                    : selectedProfile.lyricsJPKey) && (
                                                    <p className="whitespace-pre-line rounded-md border bg-muted/30 p-3 text-sm leading-relaxed">
                                                        {formatGameText(
                                                            t(
                                                                voiceLang === 'US' && selectedProfile.lyricsUSKey
                                                                    ? selectedProfile.lyricsUSKey
                                                                    : selectedProfile.lyricsJPKey
                                                            )
                                                        )}
                                                    </p>
                                                )}
                                        </TabsContent>
                                    </div>
                                </Tabs>
                            </div>
                        </>
                    )}
                </DialogContent>
            </Dialog>

            <Live2DDialog
                characterId={selected?.id ?? null}
                title={selected ? `${selected.name2Key ? `${t(selected.name2Key)} ` : ''}${t(selected.nameKey)}` : undefined}
                open={live2dOpen}
                onOpenChange={setLive2dOpen}
            />
        </div>
    );
}
