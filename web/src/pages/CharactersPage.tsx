import { useEffect, useState, useMemo } from 'react';
import type { ElementType as ReactElementType } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, Swords, Zap, BookOpen, Shield, Loader2, Flame, Droplet, Leaf, Sun, Moon, Target, Link2, ArrowUpDown, Filter } from 'lucide-react';
import { LevelLinkPanel } from '@/components/character/LevelLinkPanel';
import { useAccountStore } from '@/store/accountStore';
import { ortegaApi } from '@/api/ortega-client';
import { useMasterStore } from '@/store/masterStore';
import { useTranslation } from '@/hooks/useTranslation';
import { CharacterRarityFlags, ElementType, JobFlags, CharacterMB } from '@/api/generated';
import { CharacterDetailDialog } from '@/components/characters/CharacterDetailDialog';
import type { UICharacter } from '@/components/characters/types';
import { CharacterIcon } from '@/components/character/CharacterIcon';
import { cn } from '@/lib/utils';

type CharacterSortKey = 'effectiveLevel' | 'rarity' | 'name';

interface EnrichedCharacter extends UICharacter {
    isLinked: boolean;
    effectiveLevel: number;
    gearCount: number;
    displayName: string;
}

function getRarityData(rarity: CharacterRarityFlags) {
    const data: Partial<Record<CharacterRarityFlags, { name: string; color: string; text: string; max: number }>> = {
        [CharacterRarityFlags.N]: { name: 'N', color: 'bg-gray-400', text: 'text-gray-700', max: 20 },
        [CharacterRarityFlags.R]: { name: 'R', color: 'bg-green-500', text: 'text-green-700', max: 40 },
        [CharacterRarityFlags.RPlus]: { name: 'R+', color: 'bg-green-600', text: 'text-green-700', max: 60 },
        [CharacterRarityFlags.SR]: { name: 'SR', color: 'bg-blue-500', text: 'text-blue-700', max: 80 },
        [CharacterRarityFlags.SRPlus]: { name: 'SR+', color: 'bg-blue-600', text: 'text-blue-700', max: 100 },
        [CharacterRarityFlags.SSR]: { name: 'SSR', color: 'bg-purple-500', text: 'text-purple-700', max: 120 },
        [CharacterRarityFlags.SSRPlus]: { name: 'SSR+', color: 'bg-purple-600', text: 'text-purple-700', max: 140 },
        [CharacterRarityFlags.UR]: { name: 'UR', color: 'bg-yellow-500', text: 'text-yellow-700', max: 160 },
        [CharacterRarityFlags.URPlus]: { name: 'UR+', color: 'bg-yellow-600', text: 'text-yellow-700', max: 180 },
        [CharacterRarityFlags.LR]: { name: 'LR', color: 'bg-orange-500', text: 'text-orange-700', max: 240 },
    };
    if (rarity >= CharacterRarityFlags.LR) {
        const plus = Math.round(Math.log2(rarity / CharacterRarityFlags.LR));
        return {
            name: plus > 0 ? `LR+${plus}` : 'LR',
            color: 'bg-orange-500',
            text: 'text-orange-700',
            max: 240,
        };
    }
    return data[rarity] || { name: '?', color: 'bg-gray-500', text: 'text-gray-700', max: 1 };
}

function matchesRarityTier(rarity: CharacterRarityFlags, selected: string): boolean {
    if (selected === 'all') return true;
    const value = parseInt(selected, 10);
    if (value === CharacterRarityFlags.LR) return rarity >= CharacterRarityFlags.LR;
    if (value === CharacterRarityFlags.UR) return rarity === CharacterRarityFlags.UR || rarity === CharacterRarityFlags.URPlus;
    if (value === CharacterRarityFlags.SSR) return rarity === CharacterRarityFlags.SSR || rarity === CharacterRarityFlags.SSRPlus;
    if (value === CharacterRarityFlags.SR) return rarity === CharacterRarityFlags.SR || rarity === CharacterRarityFlags.SRPlus;
    if (value === CharacterRarityFlags.R) return rarity === CharacterRarityFlags.R || rarity === CharacterRarityFlags.RPlus || rarity === CharacterRarityFlags.N;
    return rarity === value;
}

export function CharactersPage() {
    const currentAccountId = useAccountStore((s) => s.currentAccountId);
    const userSyncData = useAccountStore((s) => (s.currentAccountId ? s.userSyncDataByAccountId[s.currentAccountId] : null));
    const { t } = useTranslation();
    const getTable = useMasterStore(state => state.getTable);

    const [loading, setLoading] = useState(false);
    const [characterMasterMap, setCharacterMasterMap] = useState<Record<number, CharacterMB>>({});

    const [search, setSearch] = useState('');
    const [selectedRarity, setSelectedRarity] = useState<string>('all');
    const [selectedElement, setSelectedElement] = useState<string>('all');
    const [selectedClass, setSelectedClass] = useState<string>('all');
    const [sortBy, setSortBy] = useState<CharacterSortKey>('effectiveLevel');
    const [hideLv1Duplicates, setHideLv1Duplicates] = useState(false);
    const [selectedCharacter, setSelectedCharacter] = useState<UICharacter | null>(null);
    const [detailDialogOpen, setDetailDialogOpen] = useState(false);

    // 同步最新账号数据到 store，与 LevelLinkPanel 共用唯一数据源
    useEffect(() => {
        if (!currentAccountId) return;
        let cancelled = false;

        const fetchData = async () => {
            setLoading(true);
            try {
                const [userData, masterTable] = await Promise.all([
                    ortegaApi.user.getUserData({}),
                    getTable<CharacterMB>('CharacterTable'),
                ]);
                if (cancelled) return;
                if (userData.userSyncData) {
                    useAccountStore.getState().setUserSyncData(currentAccountId, userData.userSyncData);
                }
                const masterMap: Record<number, CharacterMB> = {};
                masterTable.forEach((m) => {
                    masterMap[m.id] = m;
                });
                setCharacterMasterMap(masterMap);
            } catch (error) {
                console.error('Failed to fetch character data:', error);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        fetchData();
        return () => { cancelled = true; };
    }, [currentAccountId, getTable]);

    const userCharacters = userSyncData?.userCharacterDtoInfos ?? [];

    // 合并数据、有效等级与装备数量
    const characters: EnrichedCharacter[] = useMemo(() => {
        const linkedGuids = new Set(
            (userSyncData?.userLevelLinkMemberDtoInfos ?? [])
                .map((m) => m.userCharacterGuid)
                .filter(Boolean)
        );
        const partyLevel = userSyncData?.userLevelLinkDtoInfo?.partyLevel ?? 0;
        const gearCounts = new Map<string, number>();
        for (const eq of userSyncData?.userEquipmentDtoInfos ?? []) {
            if (eq.characterGuid) {
                gearCounts.set(eq.characterGuid, (gearCounts.get(eq.characterGuid) ?? 0) + 1);
            }
        }

        return userCharacters.map(char => {
            const master = characterMasterMap[char.characterId];
            const nameKey = master?.nameKey ?? t('CHARACTER_FALLBACK_NAME', [char.characterId]);
            const displayName = nameKey.startsWith('[') ? t(nameKey) : nameKey;
            const isLinked = linkedGuids.has(char.guid);
            const rarityMax = getRarityData(char.rarityFlags).max;
            const linkedLevel = isLinked && partyLevel > 0 ? Math.min(rarityMax, partyLevel) : 0;
            const effectiveLevel = Math.max(char.level, linkedLevel);
            return {
                ...char,
                master,
                nameKey,
                displayName,
                element: master?.elementType ?? ElementType.None,
                job: master?.jobFlags ?? JobFlags.None,
                isLinked,
                effectiveLevel,
                gearCount: gearCounts.get(char.guid) ?? 0,
            };
        });
    }, [userCharacters, userSyncData, characterMasterMap, t]);

    // 过滤和排序逻辑
    const filteredCharacters = useMemo(() => {
        const bestGuidByCharId = new Map<number, string>();
        if (hideLv1Duplicates) {
            const sorted = [...characters].sort(
                (a, b) => b.effectiveLevel - a.effectiveLevel || b.rarityFlags - a.rarityFlags || b.gearCount - a.gearCount
            );
            for (const c of sorted) {
                if (!bestGuidByCharId.has(c.characterId)) {
                    bestGuidByCharId.set(c.characterId, c.guid);
                }
            }
        }

        const q = search.trim().toLowerCase();
        const filtered = characters.filter(char => {
            if (hideLv1Duplicates && !char.isLinked && char.level <= 1 && bestGuidByCharId.get(char.characterId) !== char.guid) {
                return false;
            }
            const matchesSearch = !q || char.displayName.toLowerCase().includes(q);
            const matchesRarity = matchesRarityTier(char.rarityFlags, selectedRarity);

            let matchesElement = true;
            if (selectedElement !== 'all') {
                matchesElement = char.element === parseInt(selectedElement, 10);
            }

            let matchesClass = true;
            if (selectedClass !== 'all') {
                matchesClass = (char.job & parseInt(selectedClass, 10)) !== 0;
            }

            return matchesSearch && matchesRarity && matchesElement && matchesClass;
        });

        return [...filtered].sort((a, b) => {
            if (sortBy === 'rarity') {
                if (b.rarityFlags !== a.rarityFlags) return b.rarityFlags - a.rarityFlags;
                return b.effectiveLevel - a.effectiveLevel;
            }
            if (sortBy === 'name') {
                return a.displayName.localeCompare(b.displayName) || b.effectiveLevel - a.effectiveLevel;
            }
            if (b.effectiveLevel !== a.effectiveLevel) return b.effectiveLevel - a.effectiveLevel;
            if (b.rarityFlags !== a.rarityFlags) return b.rarityFlags - a.rarityFlags;
            return b.gearCount - a.gearCount;
        });
    }, [characters, search, selectedRarity, selectedElement, selectedClass, sortBy, hideLv1Duplicates]);

    // 统计数据（按有效等级计算）
    const stats = useMemo(() => {
        if (characters.length === 0) return { total: 0, highRarityCount: 0, avgLevel: 0, maxLevel: 0 };
        return {
            total: characters.length,
            highRarityCount: characters.filter(c => c.rarityFlags >= CharacterRarityFlags.SSR).length,
            avgLevel: Math.round(characters.reduce((sum, c) => sum + c.effectiveLevel, 0) / characters.length),
            maxLevel: Math.max(...characters.map(c => c.effectiveLevel))
        };
    }, [characters]);

    const getElementData = (element: ElementType): { nameKey: string; color: string; bg: string; icon: ReactElementType } => {
        const data: Record<number, { nameKey: string; color: string; bg: string; icon: ReactElementType }> = {
            [ElementType.Red]: { nameKey: '[ElementTypeRed]', color: 'text-[#a12c3e]', bg: 'bg-[#a12c3e]/10', icon: Flame },
            [ElementType.Blue]: { nameKey: '[ElementTypeBlue]', color: 'text-[#2f5f8a]', bg: 'bg-[#2f5f8a]/10', icon: Droplet },
            [ElementType.Green]: { nameKey: '[ElementTypeGreen]', color: 'text-[#2e6b4a]', bg: 'bg-[#2e6b4a]/10', icon: Leaf },
            [ElementType.Yellow]: { nameKey: '[ElementTypeYellow]', color: 'text-[#a3732a]', bg: 'bg-[#a3732a]/10', icon: Zap },
            [ElementType.Light]: { nameKey: '[ElementTypeLight]', color: 'text-[#b08a2e]', bg: 'bg-[#c9a24b]/15', icon: Sun },
            [ElementType.Dark]: { nameKey: '[ElementTypeDark]', color: 'text-[#6b4c8f]', bg: 'bg-[#6b4c8f]/12', icon: Moon }
        };
        return data[element] || { nameKey: '[CommonNoneLabel]', color: 'text-muted-foreground', bg: 'bg-muted', icon: Target };
    };

    const getJobData = (job: JobFlags) => {
        if (job & JobFlags.Warrior) return { nameKey: '[JobFlagsWarrior]', color: 'text-[#a12c3e]', icon: Swords, descKey: '[JobDescriptionWarrior]' };
        if (job & JobFlags.Sniper) return { nameKey: '[JobFlagsSniper]', color: 'text-[#2e6b4a]', icon: Target, descKey: '[JobDescriptionSniper]' };
        if (job & JobFlags.Sorcerer) return { nameKey: '[JobFlagsSorcerer]', color: 'text-[#6b4c8f]', icon: BookOpen, descKey: '[JobDescriptionSorcerer]' };
        return { nameKey: '[PictureBookRefineDialogJobFlags]', color: 'text-muted-foreground', icon: Swords, descKey: '' };
    };

    if (!currentAccountId) {
        return (
            <div className="flex items-center justify-center h-[60vh]">
                <Card className="w-full max-w-md">
                    <CardHeader>
                        <CardTitle>{t('CHARACTER_NOT_LOGGED_IN_TITLE')}</CardTitle>
                        <CardDescription>{t('CHARACTER_NOT_LOGGED_IN_DESC')}</CardDescription>
                    </CardHeader>
                </Card>
            </div>
        );
    }

    if (loading && characters.length === 0) {
        return (
            <div className="flex items-center justify-center h-[60vh]">
                <div className="text-center">
                    <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" />
                    <p className="text-muted-foreground">{t('CHARACTER_LOADING')}</p>
                </div>
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-[1400px] space-y-4">
            {/* 页头 + 图鉴账簿 */}
            <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-border pb-3.5">
                <h1 className="font-display text-[28px] font-bold leading-tight tracking-[0.01em] text-foreground md:text-[32px]">
                    {t('[CommonFooterCharacterButtonLabel]')}
                </h1>
                <dl className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                    <div className="flex items-baseline gap-1.5">
                        <dt className="text-xs text-muted-foreground">{t('[CharacterMenuTabOwnedCharacter]')}</dt>
                        <dd className="font-display text-lg font-semibold tabular-nums text-foreground">{stats.total}</dd>
                    </div>
                    <span className="hidden h-4 w-px bg-border sm:block" aria-hidden="true" />
                    <div className="flex items-baseline gap-1.5">
                        <dt className="text-xs text-muted-foreground">{t('CHARACTER_SSR_AND_ABOVE')}</dt>
                        <dd className="font-display text-lg font-semibold tabular-nums text-foreground">{stats.highRarityCount}</dd>
                    </div>
                    <span className="hidden h-4 w-px bg-border sm:block" aria-hidden="true" />
                    <div className="flex items-baseline gap-1.5">
                        <dt className="text-xs text-muted-foreground">{t('CHARACTER_AVG_LEVEL')}</dt>
                        <dd className="font-display text-lg font-semibold tabular-nums text-foreground">{stats.avgLevel}</dd>
                    </div>
                    <span className="hidden h-4 w-px bg-border sm:block" aria-hidden="true" />
                    <div className="flex items-baseline gap-1.5">
                        <dt className="text-xs text-muted-foreground">{t('[LevelLinkMaxLevel]')}</dt>
                        <dd className="font-display text-lg font-semibold tabular-nums text-foreground">{stats.maxLevel}</dd>
                    </div>
                </dl>
            </header>

            <LevelLinkPanel />

            {/* 筛选与排序条 */}
            <div className="paper-pane flex flex-wrap items-center gap-2.5 rounded-[4px] px-4 py-3">
                <div className="relative min-w-[180px] flex-1">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        placeholder={t('CHARACTER_SEARCH_PLACEHOLDER')}
                        aria-label={t('CHARACTER_SEARCH_PLACEHOLDER')}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="pl-9"
                    />
                </div>

                <Select value={selectedRarity} onValueChange={setSelectedRarity}>
                    <SelectTrigger className="w-[126px]" aria-label={t('[CharacterSortTypeRarity]')}>
                        <SelectValue placeholder={t('[CharacterSortTypeRarity]')} />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">{t('CHARACTER_ALL_RARITIES')}</SelectItem>
                        <SelectItem value={CharacterRarityFlags.LR.toString()}>LR+</SelectItem>
                        <SelectItem value={CharacterRarityFlags.UR.toString()}>UR / UR+</SelectItem>
                        <SelectItem value={CharacterRarityFlags.SSR.toString()}>SSR / SSR+</SelectItem>
                        <SelectItem value={CharacterRarityFlags.SR.toString()}>SR / SR+</SelectItem>
                        <SelectItem value={CharacterRarityFlags.R.toString()}>R / R+</SelectItem>
                    </SelectContent>
                </Select>

                <Select value={selectedElement} onValueChange={setSelectedElement}>
                    <SelectTrigger className="w-[126px]" aria-label={t('[CharacterSortTypeCharacterAttribute]')}>
                        <SelectValue placeholder={t('[CharacterSortTypeCharacterAttribute]')} />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">{t('CHARACTER_ALL_ELEMENTS')}</SelectItem>
                        {[ElementType.Red, ElementType.Blue, ElementType.Green, ElementType.Yellow, ElementType.Light, ElementType.Dark].map((el) => {
                            const meta = getElementData(el);
                            const Icon = meta.icon;
                            return (
                                <SelectItem key={el} value={el.toString()}>
                                    <span className="inline-flex items-center gap-1.5">
                                        <Icon className={`h-3.5 w-3.5 ${meta.color}`} />
                                        {t(meta.nameKey)}
                                    </span>
                                </SelectItem>
                            );
                        })}
                    </SelectContent>
                </Select>

                <Select value={selectedClass} onValueChange={setSelectedClass}>
                    <SelectTrigger className="w-[116px]" aria-label={t('CHARACTER_JOB_PLACEHOLDER')}>
                        <SelectValue placeholder={t('CHARACTER_JOB_PLACEHOLDER')} />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">{t('CHARACTER_ALL_JOBS')}</SelectItem>
                        <SelectItem value={JobFlags.Warrior.toString()}>
                            <span className="inline-flex items-center gap-1.5"><Swords className="h-3.5 w-3.5 text-[#a12c3e]" />{t('[JobFlagsWarrior]')}</span>
                        </SelectItem>
                        <SelectItem value={JobFlags.Sniper.toString()}>
                            <span className="inline-flex items-center gap-1.5"><Target className="h-3.5 w-3.5 text-[#2e6b4a]" />{t('[JobFlagsSniper]')}</span>
                        </SelectItem>
                        <SelectItem value={JobFlags.Sorcerer.toString()}>
                            <span className="inline-flex items-center gap-1.5"><BookOpen className="h-3.5 w-3.5 text-[#6b4c8f]" />{t('[JobFlagsSorcerer]')}</span>
                        </SelectItem>
                    </SelectContent>
                </Select>

                <Select value={sortBy} onValueChange={(v) => setSortBy(v as CharacterSortKey)}>
                    <SelectTrigger className="w-[136px]">
                        <ArrowUpDown className="mr-1.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="effectiveLevel">{t('CHARACTER_SORT_EFFECTIVE_LEVEL')}</SelectItem>
                        <SelectItem value="rarity">{t('CHARACTER_SORT_RARITY')}</SelectItem>
                        <SelectItem value="name">{t('CHARACTER_SORT_NAME')}</SelectItem>
                    </SelectContent>
                </Select>

                <button
                    type="button"
                    onClick={() => setHideLv1Duplicates((v) => !v)}
                    className={cn(
                        'inline-flex h-10 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors',
                        hideLv1Duplicates
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-input bg-background text-muted-foreground hover:bg-accent hover:text-foreground'
                    )}
                >
                    <Filter className="h-3.5 w-3.5" />
                    {t('CHARACTER_HIDE_LV1_DUPLICATES')}
                </button>

                <p className="ml-auto whitespace-nowrap text-xs text-muted-foreground">
                    {t('CHARACTER_FOUND_COUNT', [filteredCharacters.length])}
                </p>
            </div>

            {/* Characters Grid */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                {filteredCharacters.map((character) => {
                    const elementData = getElementData(character.element);
                    const jobData = getJobData(character.job);
                    const rarityData = getRarityData(character.rarityFlags);
                    const ElementIcon = elementData.icon;
                    const JobIcon = jobData.icon;
                    const jobLabel = jobData.nameKey.startsWith('[') ? t(jobData.nameKey) : jobData.nameKey;
                    const elementLabel = elementData.nameKey.startsWith('[') ? t(elementData.nameKey) : elementData.nameKey;
                    const displayCap = Math.max(rarityData.max, character.effectiveLevel);
                    const levelPct = Math.min((character.effectiveLevel / displayCap) * 100, 100);

                    const handleCardClick = () => {
                        setSelectedCharacter(character);
                        setDetailDialogOpen(true);
                    };

                    return (
                        <button
                            key={character.guid}
                            type="button"
                            onClick={handleCardClick}
                            className="paper-pane group flex w-full overflow-hidden rounded-[4px] text-left transition-colors hover:border-gold/60 focus-visible:border-gold"
                        >
                            {/* 左侧方形头像区域 */}
                            <span className="relative flex h-24 w-24 shrink-0 items-center justify-center">
                                <CharacterIcon
                                    size={96}
                                    userSyncData={userSyncData}
                                    userCharacterInfo={{
                                        guid: character.guid,
                                        playerId: character.playerId,
                                        characterId: character.characterId,
                                        level: character.level,
                                        subLevel: 0,
                                        exp: character.exp,
                                        rarityFlags: character.rarityFlags,
                                        isLocked: character.isLocked,
                                    }}
                                />
                                {character.isLocked && (
                                    <span className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5">
                                        <Shield className="h-2.5 w-2.5 text-white" />
                                    </span>
                                )}
                            </span>

                            {/* 右侧信息区域 */}
                            <span className="flex min-w-0 flex-1 flex-col justify-between p-2.5">
                                <span className="block space-y-1">
                                    <span className="flex items-center justify-between gap-1.5">
                                        <span className="truncate font-display text-sm font-semibold text-foreground" title={character.displayName}>
                                            {character.displayName}
                                        </span>
                                        <span className={`shrink-0 rounded-[2px] px-1.5 py-0 text-[10px] font-medium text-white ${rarityData.color}`}>
                                            {rarityData.name}
                                        </span>
                                    </span>
                                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                                        <span className="inline-flex items-center gap-0.5">
                                            <JobIcon className={`h-3 w-3 ${jobData.color}`} />
                                            {jobLabel}
                                        </span>
                                        <span className="inline-flex items-center gap-0.5">
                                            <ElementIcon className={`h-3 w-3 ${elementData.color}`} />
                                            {elementLabel}
                                        </span>
                                        {character.gearCount > 0 && (
                                            <span className="tabular-nums text-foreground/70">
                                                {t('CHARACTER_GEAR_SHORT', [character.gearCount])}
                                            </span>
                                        )}
                                    </span>
                                </span>

                                <span className="block space-y-1">
                                    <span className="flex items-center justify-between gap-1 text-[10.5px]">
                                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                                            {character.isLinked ? (
                                                <span className="inline-flex items-center gap-0.5 rounded-[2px] bg-[#2e7d7a]/15 px-1 text-[10px] font-medium text-[#2e7d7a] dark:text-[#6fd3ce]">
                                                    <Link2 className="h-2.5 w-2.5" />
                                                    {t('CHARACTER_LINKED_BADGE')}
                                                </span>
                                            ) : (
                                                t('[CommonPlayerRankLabel]')
                                            )}
                                        </span>
                                        <span className={cn(
                                            'font-medium tabular-nums',
                                            character.isLinked ? 'text-[#2e7d7a] dark:text-[#6fd3ce]' : 'text-foreground/80'
                                        )}>
                                            Lv.{character.effectiveLevel}
                                            {!character.isLinked && character.effectiveLevel < rarityData.max ? `/${rarityData.max}` : ''}
                                        </span>
                                    </span>
                                    <span className="block h-1 overflow-hidden rounded-full bg-secondary">
                                        <span
                                            className={`block h-full ${character.isLinked ? 'bg-[#2e7d7a]' : rarityData.color}`}
                                            style={{ width: `${levelPct}%` }}
                                        />
                                    </span>
                                </span>
                            </span>
                        </button>
                    );
                })}
            </div>

            {filteredCharacters.length === 0 && !loading && (
                <Card>
                    <CardContent className="text-center py-12">
                        <p className="text-muted-foreground">{t('CHARACTER_EMPTY_TITLE')}</p>
                        <p className="text-sm text-muted-foreground mt-2">{t('CHARACTER_EMPTY_DESC')}</p>
                    </CardContent>
                </Card>
            )}

            <CharacterDetailDialog
                character={selectedCharacter}
                open={detailDialogOpen}
                onOpenChange={setDetailDialogOpen}
            />
        </div>
    );
}
