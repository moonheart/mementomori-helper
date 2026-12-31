import { useEffect, useState, useMemo } from 'react';
import type { ElementType as ReactElementType } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, Swords, Zap, BookOpen, Shield, Loader2, Flame, Droplet, Leaf, Sun, Moon, Target } from 'lucide-react';
import { LevelLinkPanel } from '@/components/character/LevelLinkPanel';
import { useAccountStore } from '@/store/accountStore';
import { ortegaApi } from '@/api/ortega-client';
import { useMasterStore } from '@/store/masterStore';
import { useTranslation } from '@/hooks/useTranslation';
import { UserCharacterDtoInfo, CharacterRarityFlags, ElementType, JobFlags, CharacterMB } from '@/api/generated';
import { CharacterDetailDialog } from '@/components/characters/CharacterDetailDialog';
import type { UICharacter } from '@/components/characters/types';
import { CharacterIcon } from '@/components/character/CharacterIcon';
import type { UserSyncData } from '@/api/generated/userSyncData';

export function CharactersPage() {
    const { currentAccountId } = useAccountStore();
    const { t } = useTranslation();
    const getTable = useMasterStore(state => state.getTable);

    const [loading, setLoading] = useState(false);
    const [userCharacters, setUserCharacters] = useState<UserCharacterDtoInfo[]>([]);
    const [characterMasterMap, setCharacterMasterMap] = useState<Record<number, CharacterMB>>({});
    const [userSyncData, setUserSyncData] = useState<UserSyncData | null>(null);

    const [search, setSearch] = useState('');
    const [selectedRarity, setSelectedRarity] = useState<string>('all');
    const [selectedElement, setSelectedElement] = useState<string>('all');
    const [selectedClass, setSelectedClass] = useState<string>('all');
    const [selectedCharacter, setSelectedCharacter] = useState<UICharacter | null>(null);
    const [detailDialogOpen, setDetailDialogOpen] = useState(false);

    // 获取数据
    useEffect(() => {
        if (!currentAccountId) return;

        const fetchData = async () => {
            setLoading(true);
            try {
                // 1. 获取用户角色
                const userData = await ortegaApi.user.getUserData({});
                const syncData = userData.userSyncData ?? null;
                const chars = syncData?.userCharacterDtoInfos || [];
                setUserCharacters(chars);
                setUserSyncData(syncData);

                // 2. 获取 Master 数据
                const masterTable = await getTable<CharacterMB>('CharacterTable');
                const masterMap: Record<number, CharacterMB> = {};
                masterTable.forEach((m) => {
                    masterMap[m.id] = m;
                });
                setCharacterMasterMap(masterMap);
            } catch (error) {
                console.error('Failed to fetch character data:', error);
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, [currentAccountId, getTable]);

    // 合并数据并翻译
    const characters: UICharacter[] = useMemo(() => {
        return userCharacters.map(char => {
            const master = characterMasterMap[char.characterId];
            return {
                ...char,
                master,
                nameKey: master?.nameKey ?? t('CHARACTER_FALLBACK_NAME', [char.characterId]),
                element: master?.elementType ?? ElementType.None,
                job: master?.jobFlags ?? JobFlags.None
            };
        });
    }, [userCharacters, characterMasterMap, t]);

    // 过滤和排序逻辑
    const filteredCharacters = useMemo(() => {
        const filtered = characters.filter(char => {
            const resolvedName = char.nameKey.startsWith('[') ? t(char.nameKey) : char.nameKey;
            const matchesSearch = resolvedName.toLowerCase().includes(search.toLowerCase());

            let matchesRarity = true;
            if (selectedRarity !== 'all') {
                const rarityValue = parseInt(selectedRarity);
                if (rarityValue === CharacterRarityFlags.LR) {
                    matchesRarity = char.rarityFlags >= CharacterRarityFlags.LR;
                } else {
                    matchesRarity = (char.rarityFlags & rarityValue) !== 0;
                }
            }

            let matchesElement = true;
            if (selectedElement !== 'all') {
                const elementValue = parseInt(selectedElement);
                matchesElement = char.element === elementValue;
            }

            let matchesClass = true;
            if (selectedClass !== 'all') {
                const classValue = parseInt(selectedClass);
                // JobFlags 是位标志，但单角色通常只有一个职业
                matchesClass = (char.job & classValue) !== 0;
            }

            return matchesSearch && matchesRarity && matchesElement && matchesClass;
        });

        // 排序方式: 等级优先 + 稀有度优先
        return [...filtered].sort((a, b) => {
            // 1. 等级降序
            if (b.level !== a.level) {
                return b.level - a.level;
            }
            // 2. 稀有度降序
            return (b.rarityFlags || 0) - (a.rarityFlags || 0);
        });
    }, [characters, search, selectedRarity, selectedElement, selectedClass, t]);

    // 统计数据
    const stats = useMemo(() => {
        if (characters.length === 0) return { total: 0, highRarityCount: 0, avgLevel: 0, maxLevel: 0 };
        return {
            total: characters.length,
            highRarityCount: characters.filter(c => c.rarityFlags >= CharacterRarityFlags.SSR).length,
            avgLevel: Math.round(characters.reduce((sum, c) => sum + c.level, 0) / characters.length),
            maxLevel: Math.max(...characters.map(c => c.level))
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

    const getRarityData = (rarity: CharacterRarityFlags) => {
        const data: Partial<Record<CharacterRarityFlags, { name: string, color: string, text: string, max: number }>> = {
            [CharacterRarityFlags.N]: { name: 'N', color: 'bg-gray-400', text: 'text-gray-700', max: 20 },
            [CharacterRarityFlags.R]: { name: 'R', color: 'bg-green-500', text: 'text-green-700', max: 40 },
            [CharacterRarityFlags.RPlus]: { name: 'R+', color: 'bg-green-600', text: 'text-green-700', max: 60 },
            [CharacterRarityFlags.SR]: { name: 'SR', color: 'bg-blue-500', text: 'text-blue-700', max: 80 },
            [CharacterRarityFlags.SRPlus]: { name: 'SR+', color: 'bg-blue-600', text: 'text-blue-700', max: 100 },
            [CharacterRarityFlags.SSR]: { name: 'SSR', color: 'bg-purple-500', text: 'text-purple-700', max: 120 },
            [CharacterRarityFlags.SSRPlus]: { name: 'SSR+', color: 'bg-purple-600', text: 'text-purple-700', max: 140 },
            [CharacterRarityFlags.UR]: { name: 'UR', color: 'bg-yellow-500', text: 'text-yellow-700', max: 160 },
            [CharacterRarityFlags.URPlus]: { name: 'UR+', color: 'bg-yellow-600', text: 'text-yellow-700', max: 180 },
            [CharacterRarityFlags.LR]: { name: 'LR', color: 'bg-orange-500', text: 'text-orange-700', max: 240 }
        };
        // 简单处理 LR+
        if (rarity >= CharacterRarityFlags.LR) {
            return data[CharacterRarityFlags.LR]!;
        }
        return data[rarity] || { name: '?', color: 'bg-gray-500', text: 'text-gray-700', max: 1 };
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
            {/* 页头 + 图鉴账簿：一行读完，不做四张统计卡片 */}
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

            {/* 筛选条 */}
            <div className="paper-pane flex flex-wrap items-center gap-3 rounded-[4px] px-4 py-3">
                <div className="relative min-w-[200px] flex-1">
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
                    <SelectTrigger className="w-[136px]" aria-label={t('[CharacterSortTypeRarity]')}>
                        <SelectValue placeholder={t('[CharacterSortTypeRarity]')} />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">{t('CHARACTER_ALL_RARITIES')}</SelectItem>
                        <SelectItem value={CharacterRarityFlags.LR.toString()}>LR</SelectItem>
                        <SelectItem value={CharacterRarityFlags.UR.toString()}>UR</SelectItem>
                        <SelectItem value={CharacterRarityFlags.SSR.toString()}>SSR</SelectItem>
                        <SelectItem value={CharacterRarityFlags.SR.toString()}>SR</SelectItem>
                        <SelectItem value={CharacterRarityFlags.R.toString()}>R</SelectItem>
                    </SelectContent>
                </Select>

                <Select value={selectedElement} onValueChange={setSelectedElement}>
                    <SelectTrigger className="w-[136px]" aria-label={t('[CharacterSortTypeCharacterAttribute]')}>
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
                    <SelectTrigger className="w-[124px]" aria-label={t('CHARACTER_JOB_PLACEHOLDER')}>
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

                <p className="ml-auto whitespace-nowrap text-xs text-muted-foreground">
                    {t('CHARACTER_FOUND_COUNT', [filteredCharacters.length])}
                </p>
            </div>

            {/* Characters Grid */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
                {filteredCharacters.map((character) => {
                    const elementData = getElementData(character.element);
                    const jobData = getJobData(character.job);
                    const rarityData = getRarityData(character.rarityFlags);
                    const ElementIcon = elementData.icon;
                    const JobIcon = jobData.icon;
                    const displayName = character.nameKey.startsWith('[') ? t(character.nameKey) : character.nameKey;
                    const jobLabel = jobData.nameKey.startsWith('[') ? t(jobData.nameKey) : jobData.nameKey;
                    const elementLabel = elementData.nameKey.startsWith('[') ? t(elementData.nameKey) : elementData.nameKey;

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
                                <span className="block">
                                    <span className="mb-1 flex items-center gap-1.5">
                                        <span className="truncate font-display text-sm font-semibold text-foreground">{displayName}</span>
                                        <span className={`shrink-0 rounded-[2px] px-1 py-0 text-[10px] font-medium text-white ${rarityData.color}`}>
                                            {rarityData.name}
                                        </span>
                                    </span>
                                    <span className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
                                        <span className="flex items-center gap-0.5">
                                            <JobIcon className={`h-3 w-3 ${jobData.color}`} />
                                            {jobLabel}
                                        </span>
                                        <span className="flex items-center gap-0.5">
                                            <ElementIcon className={`h-3 w-3 ${elementData.color}`} />
                                            {elementLabel}
                                        </span>
                                    </span>
                                </span>

                                <span className="block space-y-1">
                                    <span className="flex items-center justify-between text-[10px]">
                                        <span className="text-muted-foreground">{t('[CommonPlayerRankLabel]')}</span>
                                        <span className="font-medium tabular-nums text-foreground/80">Lv.{character.level}/{rarityData.max}</span>
                                    </span>
                                    <span className="block h-1 overflow-hidden rounded-full bg-secondary">
                                        <span
                                            className={`block h-full ${rarityData.color}`}
                                            style={{ width: `${Math.min((character.level / rarityData.max) * 100, 100)}%` }}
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
