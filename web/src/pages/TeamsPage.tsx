import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
    Check,
    ChevronDown,
    ChevronUp,
    FolderOpen,
    Info,
    Loader2,
    Lock,
    MoreHorizontal,
    Pencil,
    Play,
    Plus,
    RotateCcw,
    Save,
    Search,
    Trash2,
    X,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { CharacterIcon } from '@/components/character/CharacterIcon';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ortegaApi } from '@/api/ortega-client';
import { toCharacterInfo } from '@/api/autopilot-service';
import { teamPresetApi, type TeamPresetDto } from '@/api/team-preset-service';
import { DeckUseContentType } from '@/api/generated/deckUseContentType';
import { CharacterRarityFlags } from '@/api/generated/characterRarityFlags';
import { ElementType } from '@/api/generated/elementType';
import type { CharacterMB } from '@/api/generated/characterMB';
import type { UserCharacterDtoInfo } from '@/api/generated/userCharacterDtoInfo';
import type { UserDeckDtoInfo } from '@/api/generated/userDeckDtoInfo';
import { DECK_GROUPS, DECK_TYPE_OPTION_MAP, DECK_TYPE_OPTIONS, getDeckLabel } from '@/lib/deck-types';
import { reportApiError } from '@/lib/api-error-reporter';
import { cn } from '@/lib/utils';
import { useAccountStore } from '@/store/accountStore';
import { useMasterTable } from '@/hooks/useMasterData';
import { useToast } from '@/hooks/use-toast';
import { useTranslation } from '@/hooks/useTranslation';

const EMPTY_SLOT_COUNT = 5;
const GUID_SEPARATOR = '\u0001';
const MAX_PRESET_NAME_LENGTH = 50;
const PRESET_PAGE_SIZE = 12;

const ELEMENT_FILTER_OPTIONS = [
    { value: ElementType.Blue, labelKey: '[ElementTypeBlue]' },
    { value: ElementType.Red, labelKey: '[ElementTypeRed]' },
    { value: ElementType.Green, labelKey: '[ElementTypeGreen]' },
    { value: ElementType.Yellow, labelKey: '[ElementTypeYellow]' },
    { value: ElementType.Light, labelKey: '[ElementTypeLight]' },
    { value: ElementType.Dark, labelKey: '[ElementTypeDark]' },
];

const RARITY_FILTER_OPTIONS = [
    { value: String(CharacterRarityFlags.LR), label: 'LR' },
    { value: String(CharacterRarityFlags.UR), label: 'UR' },
    { value: String(CharacterRarityFlags.SSR), label: 'SSR' },
    { value: String(CharacterRarityFlags.SR), label: 'SR' },
    { value: String(CharacterRarityFlags.R), label: 'R' },
];

type PresetDialogState =
    | { kind: 'rename'; preset: TeamPresetDto }
    | { kind: 'delete'; preset: TeamPresetDto }
    | { kind: 'apply'; preset: TeamPresetDto }
    | null;

const getDeckGuids = (deck?: UserDeckDtoInfo | null): string[] => {
    if (!deck) return [];
    const guids = [
        deck.userCharacterGuid1,
        deck.userCharacterGuid2,
        deck.userCharacterGuid3,
        deck.userCharacterGuid4,
        deck.userCharacterGuid5,
    ];
    return guids.filter((guid): guid is string => !!guid);
};

const compareCharacters = (a: UserCharacterDtoInfo, b: UserCharacterDtoInfo): number => {
    if (a.rarityFlags !== b.rarityFlags) return b.rarityFlags - a.rarityFlags;
    if (a.level !== b.level) return b.level - a.level;
    return a.guid.localeCompare(b.guid);
};

function FilterPill({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
    return (
        <button
            type="button"
            aria-pressed={active}
            onClick={onClick}
            className={cn(
                'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground'
            )}
        >
            {children}
        </button>
    );
}

export function TeamsPage() {
    const { t } = useTranslation();
    const { toast } = useToast();
    const currentAccountId = useAccountStore((state) => state.currentAccountId);
    const sync = useAccountStore((state) => {
        const id = state.currentAccountId;
        return id ? state.userSyncDataByAccountId[id] ?? null : null;
    });
    const { data: characterTable } = useMasterTable<CharacterMB>('CharacterTable');

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [selectedDeckType, setSelectedDeckType] = useState<DeckUseContentType>(DeckUseContentType.Boss);
    const [draftGuids, setDraftGuids] = useState<string[]>([]);
    const [useFriendBattleLockEquipment, setUseFriendBattleLockEquipment] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [elementFilter, setElementFilter] = useState('all');
    const [rarityFilter, setRarityFilter] = useState('all');

    const [presets, setPresets] = useState<TeamPresetDto[]>([]);
    const [presetsLoading, setPresetsLoading] = useState(false);
    const [presetBusy, setPresetBusy] = useState(false);
    const [presetName, setPresetName] = useState('');
    const [presetSearchQuery, setPresetSearchQuery] = useState('');
    const [presetVisibleCount, setPresetVisibleCount] = useState(PRESET_PAGE_SIZE);
    const [presetDialog, setPresetDialog] = useState<PresetDialogState>(null);
    const [renameValue, setRenameValue] = useState('');

    useEffect(() => {
        if (!currentAccountId) {
            setLoading(false);
            return;
        }

        let cancelled = false;
        setLoading(true);
        setPresets([]);
        setPresetName('');
        setPresetSearchQuery('');
        setPresetVisibleCount(PRESET_PAGE_SIZE);
        setPresetDialog(null);
        const load = async () => {
            try {
                await ortegaApi.user.getUserData({});
            } catch (error) {
                console.error('Failed to fetch user data for team formation:', error);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        void load();

        const loadPresets = async () => {
            setPresetsLoading(true);
            try {
                const list = await teamPresetApi.list();
                if (!cancelled) setPresets(list);
            } catch (error) {
                if (!cancelled) setPresets([]);
                console.error('Failed to fetch team presets:', error);
            } finally {
                if (!cancelled) setPresetsLoading(false);
            }
        };
        void loadPresets();

        return () => {
            cancelled = true;
        };
    }, [currentAccountId]);

    useEffect(() => {
        if (!currentAccountId) {
            setPresets([]);
            setPresetName('');
            setPresetSearchQuery('');
            setPresetVisibleCount(PRESET_PAGE_SIZE);
            setPresetDialog(null);
        }
    }, [currentAccountId]);

    useEffect(() => {
        setPresetSearchQuery('');
        setPresetVisibleCount(PRESET_PAGE_SIZE);
    }, [selectedDeckType]);

    useEffect(() => {
        setPresetVisibleCount(PRESET_PAGE_SIZE);
    }, [presetSearchQuery]);

    const masterById = useMemo(
        () => new Map((characterTable ?? []).map((character) => [character.id, character])),
        [characterTable]
    );

    const ownedCharacters = useMemo(
        () => sync?.userCharacterDtoInfos ?? [],
        [sync?.userCharacterDtoInfos]
    );

    const characterByGuid = useMemo(
        () => new Map(ownedCharacters.map((character) => [character.guid, character])),
        [ownedCharacters]
    );

    const bestCharacters = useMemo(() => {
        const byCharacterId = new Map<number, UserCharacterDtoInfo>();
        for (const character of ownedCharacters) {
            const existing = byCharacterId.get(character.characterId);
            if (!existing || compareCharacters(character, existing) < 0) {
                byCharacterId.set(character.characterId, character);
            }
        }
        return Array.from(byCharacterId.values());
    }, [ownedCharacters]);

    const savedGuidsByType = useMemo(() => {
        const map = new Map<DeckUseContentType, string[]>();
        for (const deck of sync?.userDeckDtoInfos ?? []) {
            map.set(deck.deckUseContentType, getDeckGuids(deck));
        }
        return map;
    }, [sync?.userDeckDtoInfos]);

    const existingDeck = useMemo(
        () => sync?.userDeckDtoInfos?.find((deck) => deck.deckUseContentType === selectedDeckType) ?? null,
        [sync?.userDeckDtoInfos, selectedDeckType]
    );

    const savedGuids = useMemo(() => getDeckGuids(existingDeck), [existingDeck]);
    const savedKey = savedGuids.join(GUID_SEPARATOR);

    const selectedOption = DECK_TYPE_OPTION_MAP.get(selectedDeckType) ?? DECK_TYPE_OPTIONS[0];
    const selectedDeckLabel = getDeckLabel(selectedOption, t);
    const supportsFriendBattleLock = !!selectedOption.usesFriendBattleLockEquipment;
    const isFriendBattleOffense = selectedDeckType === DeckUseContentType.FriendBattleOffense;
    const isFriendBattleDefense = selectedDeckType === DeckUseContentType.FriendBattleDefense;

    const savedFriendBattleLock = useMemo(() => {
        const options = sync?.userFriendBattleOptionDtoInfo;
        if (isFriendBattleOffense) return options?.isUsedLockEquipmentInOffenseParty ?? false;
        if (isFriendBattleDefense) return options?.isUsedLockEquipmentInDefenseParty ?? false;
        return false;
    }, [sync?.userFriendBattleOptionDtoInfo, isFriendBattleOffense, isFriendBattleDefense]);

    useEffect(() => {
        setDraftGuids(savedKey ? savedKey.split(GUID_SEPARATOR) : []);
        setUseFriendBattleLockEquipment(savedFriendBattleLock);
    }, [currentAccountId, selectedDeckType, savedKey, savedFriendBattleLock]);

    const selectedCharacterIds = useMemo(() => {
        const ids = new Set<number>();
        for (const guid of draftGuids) {
            const character = characterByGuid.get(guid);
            if (character) ids.add(character.characterId);
        }
        return ids;
    }, [draftGuids, characterByGuid]);

    const hasDuplicateCharacterId = useMemo(() => {
        const seen = new Set<number>();
        for (const guid of draftGuids) {
            const character = characterByGuid.get(guid);
            if (!character) continue;
            if (seen.has(character.characterId)) return true;
            seen.add(character.characterId);
        }
        return false;
    }, [draftGuids, characterByGuid]);

    const hasUnknownCharacter = draftGuids.some((guid) => !characterByGuid.has(guid));
    const isDraftValid = draftGuids.length >= 1
        && draftGuids.length <= EMPTY_SLOT_COUNT
        && !hasDuplicateCharacterId
        && !hasUnknownCharacter;
    const sameAsSaved = draftGuids.join(GUID_SEPARATOR) === savedKey;
    const lockEquipmentDirty = supportsFriendBattleLock && useFriendBattleLockEquipment !== savedFriendBattleLock;
    const dirty = !sameAsSaved || lockEquipmentDirty;
    const canSave = !!currentAccountId
        && !loading
        && !saving
        && isDraftValid
        && dirty;

    const validationHint = draftGuids.length === 0
        ? t('TF_SELECT_HINT')
        : hasDuplicateCharacterId
            ? t('TF_DUPLICATE_HINT')
            : hasUnknownCharacter
                ? t('TF_UNKNOWN_CHARACTER')
                : draftGuids.length >= EMPTY_SLOT_COUNT
                    ? t('TF_FULL_HINT')
                    : null;

    const filteredCharacters = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();
        return bestCharacters
            .filter((character) => {
                const master = masterById.get(character.characterId);
                const name = master ? t(master.nameKey) : `#${character.characterId}`;
                if (query && !name.toLowerCase().includes(query)) return false;
                if (elementFilter !== 'all' && master?.elementType !== Number(elementFilter)) return false;
                if (rarityFilter !== 'all') {
                    const value = Number(rarityFilter);
                    if (value === CharacterRarityFlags.LR) {
                        if (character.rarityFlags < value) return false;
                    } else if ((character.rarityFlags & value) === 0) {
                        return false;
                    }
                }
                return true;
            })
            .sort(compareCharacters);
    }, [bestCharacters, elementFilter, masterById, rarityFilter, searchQuery, t]);

    const presetsForSelectedDeck = useMemo(
        () => presets.filter((preset) => preset.deckUseContentType === selectedDeckType),
        [presets, selectedDeckType]
    );

    const filteredPresets = useMemo(() => {
        const query = presetSearchQuery.trim().toLowerCase();
        if (!query) return presetsForSelectedDeck;
        return presetsForSelectedDeck.filter((preset) => preset.name.toLowerCase().includes(query));
    }, [presetsForSelectedDeck, presetSearchQuery]);

    const visiblePresets = useMemo(
        () => filteredPresets.slice(0, presetVisibleCount),
        [filteredPresets, presetVisibleCount]
    );

    const isPresetValid = (preset: TeamPresetDto): boolean => {
        const guids = preset.userCharacterGuids;
        if (guids.length < 1 || guids.length > EMPTY_SLOT_COUNT) return false;
        const seenGuids = new Set<string>();
        const seenCharacterIds = new Set<number>();
        for (const guid of guids) {
            if (seenGuids.has(guid)) return false;
            seenGuids.add(guid);
            const character = characterByGuid.get(guid);
            if (!character) return false;
            if (seenCharacterIds.has(character.characterId)) return false;
            seenCharacterIds.add(character.characterId);
        }
        return true;
    };

    const applyPreset = async (preset: TeamPresetDto) => {
        if (!currentAccountId || presetBusy) return;
        if (!isPresetValid(preset)) {
            toast({ title: t('TF_PRESET_INVALID'), variant: 'destructive' });
            return;
        }
        setPresetBusy(true);
        try {
            const supportsLock = !!DECK_TYPE_OPTION_MAP.get(preset.deckUseContentType)?.usesFriendBattleLockEquipment;
            const targetDeck = sync?.userDeckDtoInfos?.find((deck) => deck.deckUseContentType === preset.deckUseContentType);
            await ortegaApi.user.saveUsedDeck({
                copyPlayerId: 0,
                deckUseContentType: preset.deckUseContentType,
                userCharacterGuids: preset.userCharacterGuids,
                deckNo: targetDeck?.deckNo ?? 1,
                useLockEquipmentInFriendBattle: supportsLock ? preset.useLockEquipmentInFriendBattle : false,
            });
            setPresetDialog(null);
            toast({ title: t('TF_PRESET_APPLIED'), description: preset.name });
        } catch (error) {
            console.error('Failed to apply team preset:', error);
            reportApiError(error, { title: t('AP_SAVE_FAILED') });
        } finally {
            setPresetBusy(false);
        }
    };

    const createPreset = async () => {
        if (!currentAccountId || presetBusy || !isDraftValid) return;
        const name = presetName.trim();
        if (!name) return;
        if (presetsForSelectedDeck.some((preset) => preset.name === name)) {
            toast({ title: t('TF_PRESET_NAME_EXISTS'), variant: 'destructive' });
            return;
        }
        setPresetBusy(true);
        try {
            const created = await teamPresetApi.create({
                deckUseContentType: selectedDeckType,
                name,
                userCharacterGuids: draftGuids,
                useLockEquipmentInFriendBattle: supportsFriendBattleLock ? useFriendBattleLockEquipment : false,
            });
            setPresets((previous) => [...previous, created]);
            setPresetName('');
            toast({ title: t('TF_PRESET_SAVED'), description: name });
        } catch (error) {
            console.error('Failed to create team preset:', error);
            reportApiError(error, { title: t('AP_SAVE_FAILED') });
        } finally {
            setPresetBusy(false);
        }
    };

    const overwritePreset = async (preset: TeamPresetDto) => {
        if (presetBusy || !isDraftValid) return;
        setPresetBusy(true);
        try {
            const supportsLock = !!DECK_TYPE_OPTION_MAP.get(preset.deckUseContentType)?.usesFriendBattleLockEquipment;
            const updated = await teamPresetApi.update(preset.id, {
                name: preset.name,
                userCharacterGuids: draftGuids,
                useLockEquipmentInFriendBattle: supportsLock ? useFriendBattleLockEquipment : false,
            });
            setPresets((previous) => previous.map((item) => item.id === updated.id ? updated : item));
            toast({ title: t('TF_PRESET_UPDATED'), description: preset.name });
        } catch (error) {
            console.error('Failed to overwrite team preset:', error);
            reportApiError(error, { title: t('AP_SAVE_FAILED') });
        } finally {
            setPresetBusy(false);
        }
    };

    const openRenameDialog = (preset: TeamPresetDto) => {
        setRenameValue(preset.name);
        setPresetDialog({ kind: 'rename', preset });
    };

    const confirmRename = async () => {
        if (!presetDialog || presetDialog.kind !== 'rename' || presetBusy) return;
        const preset = presetDialog.preset;
        const name = renameValue.trim();
        if (!name) return;
        if (presetsForSelectedDeck.some((item) => item.id !== preset.id && item.name === name)) {
            toast({ title: t('TF_PRESET_NAME_EXISTS'), variant: 'destructive' });
            return;
        }
        setPresetBusy(true);
        try {
            const updated = await teamPresetApi.update(preset.id, {
                name,
                userCharacterGuids: preset.userCharacterGuids,
                useLockEquipmentInFriendBattle: preset.useLockEquipmentInFriendBattle,
            });
            setPresets((previous) => previous.map((item) => item.id === updated.id ? updated : item));
            setPresetDialog(null);
            toast({ title: t('TF_PRESET_UPDATED'), description: name });
        } catch (error) {
            console.error('Failed to rename team preset:', error);
            reportApiError(error, { title: t('AP_SAVE_FAILED') });
        } finally {
            setPresetBusy(false);
        }
    };

    const confirmDelete = async () => {
        if (!presetDialog || presetDialog.kind !== 'delete' || presetBusy) return;
        const preset = presetDialog.preset;
        setPresetBusy(true);
        try {
            await teamPresetApi.delete(preset.id);
            setPresets((previous) => previous.filter((item) => item.id !== preset.id));
            setPresetDialog(null);
            toast({ title: t('TF_PRESET_DELETED'), description: preset.name });
        } catch (error) {
            console.error('Failed to delete team preset:', error);
            reportApiError(error, { title: t('AP_SAVE_FAILED') });
        } finally {
            setPresetBusy(false);
        }
    };

    const loadPreset = (preset: TeamPresetDto) => {
        setDraftGuids([...preset.userCharacterGuids]);
        if (supportsFriendBattleLock) {
            setUseFriendBattleLockEquipment(preset.useLockEquipmentInFriendBattle);
        }
    };

    const toggleCharacter = (character: UserCharacterDtoInfo) => {
        setDraftGuids((previous) => {
            const existingIndex = previous.findIndex((guid) => {
                if (guid === character.guid) return true;
                return characterByGuid.get(guid)?.characterId === character.characterId;
            });
            if (existingIndex >= 0) {
                return previous.filter((_, index) => index !== existingIndex);
            }
            if (previous.length >= EMPTY_SLOT_COUNT) return previous;
            return [...previous, character.guid];
        });
    };

    const removeCharacter = (guid: string) => {
        setDraftGuids((previous) => previous.filter((item) => item !== guid));
    };

    const moveSlot = (index: number, delta: number) => {
        setDraftGuids((previous) => {
            const targetIndex = index + delta;
            if (targetIndex < 0 || targetIndex >= previous.length) return previous;
            const next = [...previous];
            [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
            return next;
        });
    };

    const resetDraft = () => {
        setDraftGuids(savedGuids);
        setUseFriendBattleLockEquipment(savedFriendBattleLock);
    };

    const saveDeck = async () => {
        if (!currentAccountId || !canSave) return;
        setSaving(true);
        try {
            await ortegaApi.user.saveUsedDeck({
                copyPlayerId: 0,
                deckUseContentType: selectedDeckType,
                userCharacterGuids: draftGuids,
                deckNo: existingDeck?.deckNo ?? 1,
                useLockEquipmentInFriendBattle: supportsFriendBattleLock ? useFriendBattleLockEquipment : false,
            });
            toast({ title: t('TF_SAVED_TOAST'), description: selectedDeckLabel });
        } catch (error) {
            console.error('Failed to save deck:', error);
            reportApiError(error, { title: t('AP_SAVE_FAILED') });
        } finally {
            setSaving(false);
        }
    };

    if (!currentAccountId) {
        return (
            <div className="flex h-[60vh] items-center justify-center">
                <Card className="w-full max-w-md">
                    <CardHeader>
                        <CardTitle>{t('CHARACTER_NOT_LOGGED_IN_TITLE')}</CardTitle>
                        <CardDescription>{t('CHARACTER_NOT_LOGGED_IN_DESC')}</CardDescription>
                    </CardHeader>
                </Card>
            </div>
        );
    }

    if (loading || !sync) {
        return (
            <div className="flex justify-center p-12">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
        );
    }

    const renderedSlots = Array.from({ length: EMPTY_SLOT_COUNT }, (_, index) => {
        const guid = draftGuids[index];
        if (!guid) {
            return (
                <div
                    key={`empty-${index}`}
                    className="flex min-h-[140px] flex-col items-center justify-center rounded-[4px] border border-dashed bg-muted/20 p-3 text-center"
                >
                    <Plus className="mb-1 h-5 w-5 text-muted-foreground/60" aria-hidden="true" />
                    <span className="text-xs text-muted-foreground">{t('TF_SLOT_EMPTY')}</span>
                </div>
            );
        }

        const character = characterByGuid.get(guid);
        if (!character) {
            return (
                <div key={guid} className="relative flex min-h-[140px] flex-col items-center justify-center rounded-[4px] border border-destructive/40 bg-destructive/5 p-3 text-center">
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-1 top-1 h-6 w-6"
                        onClick={() => removeCharacter(guid)}
                        aria-label={t('TF_REMOVE')}
                        title={t('TF_REMOVE')}
                    >
                        <X className="h-3.5 w-3.5" />
                    </Button>
                    <p className="max-w-full truncate text-xs font-medium text-destructive">#{guid.slice(0, 8)}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{t('TF_UNKNOWN_CHARACTER')}</p>
                </div>
            );
        }

        const master = masterById.get(character.characterId);
        const name = master ? t(master.nameKey) : `#${character.characterId}`;
        const elementKey = master ? `[ElementType${ElementType[master.elementType]}]` : null;
        return (
            <div key={guid} className="paper-pane relative flex min-h-[140px] flex-col items-center rounded-[4px] p-3">
                <div className="absolute right-1 top-1 flex items-center gap-0.5">
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        disabled={index === 0}
                        onClick={() => moveSlot(index, -1)}
                        aria-label={t('TF_MOVE_UP')}
                        title={t('TF_MOVE_UP')}
                    >
                        <ChevronUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        disabled={index === draftGuids.length - 1}
                        onClick={() => moveSlot(index, 1)}
                        aria-label={t('TF_MOVE_DOWN')}
                        title={t('TF_MOVE_DOWN')}
                    >
                        <ChevronDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => removeCharacter(guid)}
                        aria-label={t('TF_REMOVE')}
                        title={t('TF_REMOVE')}
                    >
                        <X className="h-3.5 w-3.5" />
                    </Button>
                </div>
                <CharacterIcon userCharacterInfo={toCharacterInfo(character)} size={64} userSyncData={sync} />
                <p className="mt-1.5 max-w-full truncate text-sm font-medium">{name}</p>
                <p className="text-xs text-muted-foreground">
                    Lv{character.level}
                    {elementKey ? ` · ${t(elementKey)}` : ''}
                </p>
            </div>
        );
    });

    return (
        <div className="mx-auto max-w-[1400px] space-y-4">
            <PageHeader title={t('[DialogCommonFormationTitleCommon]')} />

            <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
                <Card className="h-fit">
                    <CardHeader className="pb-3">
                        <CardTitle className="text-base">{t('[DialogCommonFormationListTitle]')}</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {DECK_GROUPS.map((group) => (
                            <div key={group.id} className="space-y-1">
                                <p className="px-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                                    {t(group.labelKey)}
                                </p>
                                <div className="space-y-1">
                                    {DECK_TYPE_OPTIONS.filter((option) => option.group === group.id).map((option) => {
                                        const active = option.type === selectedDeckType;
                                        const count = savedGuidsByType.get(option.type)?.length ?? 0;
                                        const label = getDeckLabel(option, t);
                                        return (
                                            <button
                                                key={option.type}
                                                type="button"
                                                title={label}
                                                disabled={saving}
                                                onClick={() => setSelectedDeckType(option.type)}
                                                className={cn(
                                                    'flex w-full items-center justify-between gap-2 rounded-[3px] px-2 py-1.5 text-left transition-colors',
                                                    active
                                                        ? 'bg-primary text-primary-foreground shadow-sm'
                                                        : 'text-foreground/80 hover:bg-accent hover:text-accent-foreground'
                                                )}
                                            >
                                                <span className="truncate text-[13px] font-medium">{label}</span>
                                                <span className={cn(
                                                    'shrink-0 text-xs tabular-nums',
                                                    active ? 'text-primary-foreground/80' : 'text-muted-foreground'
                                                )}>
                                                    {count}/{EMPTY_SLOT_COUNT}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                        <p className="flex gap-2 rounded-[3px] border border-amber-500/30 bg-amber-500/5 p-2.5 text-xs leading-relaxed text-muted-foreground">
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                            <span>{t('TF_AUTOPILOT_HINT')}</span>
                        </p>
                    </CardContent>
                </Card>

                <div className="space-y-4">
                    <Card>
                        <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
                            <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <CardTitle className="text-base">{selectedDeckLabel}</CardTitle>
                                    {dirty && <Badge variant="secondary">{t('TT_EDITED')}</Badge>}
                                </div>
                                <CardDescription>
                                    {t('TF_SAVED_TEAM')}: {savedGuids.length}/{EMPTY_SLOT_COUNT}
                                    {existingDeck && existingDeck.deckBattlePower > 0 && (
                                        <> · {t('[CharacterSortTypeBattlePower]')} {existingDeck.deckBattlePower.toLocaleString()}</>
                                    )}
                                </CardDescription>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={resetDraft}
                                    disabled={!dirty || saving}
                                >
                                    <RotateCcw className="mr-1.5 h-4 w-4" />
                                    {t('TF_RESET')}
                                </Button>
                                <Button type="button" size="sm" onClick={saveDeck} disabled={!canSave}>
                                    {saving ? (
                                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                                    ) : (
                                        <Save className="mr-1.5 h-4 w-4" />
                                    )}
                                    {t('[CommonSaveLabel]')}
                                </Button>
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                                {renderedSlots}
                            </div>

                            {supportsFriendBattleLock && (
                                <div className="flex items-center gap-2 rounded-[4px] border p-3">
                                    <Checkbox
                                        id="tf-friend-battle-lock-equipment"
                                        checked={useFriendBattleLockEquipment}
                                        onCheckedChange={(checked) => setUseFriendBattleLockEquipment(checked === true)}
                                    />
                                    <Label htmlFor="tf-friend-battle-lock-equipment" className="cursor-pointer leading-tight">
                                        {t('[DialogCommonFormationCheckBoxUsePvpLockEquipmentInfo]')}
                                    </Label>
                                </div>
                            )}

                            {validationHint && (
                                <p className={cn(
                                    'text-xs',
                                    hasDuplicateCharacterId || hasUnknownCharacter
                                        ? 'text-destructive'
                                        : 'text-muted-foreground'
                                )}>
                                    {validationHint}
                                </p>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <CardTitle className="text-base">{t('TF_PRESETS')}</CardTitle>
                                    {presetsForSelectedDeck.length > 0 && (
                                        <Badge variant="secondary" className="tabular-nums">
                                            {presetsForSelectedDeck.length}
                                        </Badge>
                                    )}
                                </div>
                                {presetsForSelectedDeck.length > 5 && (
                                    <div className="relative w-full sm:w-56">
                                        <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
                                        <Input
                                            value={presetSearchQuery}
                                            onChange={(event) => setPresetSearchQuery(event.target.value)}
                                            placeholder={t('TF_PRESET_SEARCH')}
                                            aria-label={t('TF_PRESET_SEARCH')}
                                            className="h-8 pl-8"
                                        />
                                    </div>
                                )}
                            </div>
                            <CardDescription>{t('TF_PRESETS_DESC')}</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <div className="flex flex-wrap items-center gap-2">
                                <Input
                                    value={presetName}
                                    onChange={(event) => setPresetName(event.target.value)}
                                    maxLength={MAX_PRESET_NAME_LENGTH}
                                    placeholder={t('TF_PRESET_NAME_PLACEHOLDER')}
                                    aria-label={t('TF_PRESET_NAME_PLACEHOLDER')}
                                    className="min-w-[180px] flex-1"
                                    onKeyDown={(event) => {
                                        if (event.key === 'Enter') {
                                            event.preventDefault();
                                            void createPreset();
                                        }
                                    }}
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => void createPreset()}
                                    disabled={presetBusy || saving || !isDraftValid || !presetName.trim()}
                                >
                                    {presetBusy ? (
                                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                                    ) : (
                                        <Plus className="mr-1.5 h-4 w-4" />
                                    )}
                                    {t('TF_PRESET_CREATE')}
                                </Button>
                            </div>

                            {presetsLoading ? (
                                <div className="flex justify-center py-5">
                                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                                </div>
                            ) : presetsForSelectedDeck.length === 0 ? (
                                <p className="py-4 text-center text-sm text-muted-foreground">{t('TF_PRESET_EMPTY')}</p>
                            ) : filteredPresets.length === 0 ? (
                                <p className="py-4 text-center text-sm text-muted-foreground">
                                    {t('TF_PRESET_NO_MATCH')}
                                </p>
                            ) : (
                                <div className="space-y-1.5">
                                    <ul className="grid gap-1.5 sm:grid-cols-2">
                                            {visiblePresets.map((preset) => {
                                                const valid = isPresetValid(preset);
                                                const characters = preset.userCharacterGuids
                                                    .map((guid) => characterByGuid.get(guid))
                                                    .filter((character): character is UserCharacterDtoInfo => !!character);
                                                return (
                                                    <li
                                                        key={preset.id}
                                                        className="flex items-center gap-2 rounded-[4px] border bg-card px-2 py-1.5"
                                                    >
                                                        <div className="flex shrink-0 items-center gap-0.5">
                                                            {characters.length > 0 ? characters.slice(0, EMPTY_SLOT_COUNT).map((character) => (
                                                                <CharacterIcon
                                                                    key={character.guid}
                                                                    userCharacterInfo={toCharacterInfo(character)}
                                                                    size={28}
                                                                    userSyncData={sync}
                                                                />
                                                            )) : (
                                                                <span className="text-xs text-muted-foreground">—</span>
                                                            )}
                                                        </div>
                                                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                                                            <span className="truncate text-sm font-medium">{preset.name}</span>
                                                            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                                                {preset.userCharacterGuids.length}/{EMPTY_SLOT_COUNT}
                                                            </span>
                                                            {preset.useLockEquipmentInFriendBattle && (
                                                                <Lock
                                                                    className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                                                                    aria-label={t('[DialogCommonFormationCheckBoxUsePvpLockEquipmentInfo]')}
                                                                />
                                                            )}
                                                            {!valid && (
                                                                <Badge variant="destructive" className="shrink-0">
                                                                    {t('TF_PRESET_INVALID_BADGE')}
                                                                </Badge>
                                                            )}
                                                        </div>
                                                        <div className="flex shrink-0 items-center gap-1">
                                                            <Button
                                                                type="button"
                                                                variant="secondary"
                                                                size="sm"
                                                                className="h-8"
                                                                disabled={presetBusy || saving || !valid}
                                                                onClick={() => setPresetDialog({ kind: 'apply', preset })}
                                                            >
                                                                <Play className="mr-1 h-3.5 w-3.5" />
                                                                {t('TF_PRESET_APPLY')}
                                                            </Button>
                                                            <DropdownMenu>
                                                                <DropdownMenuTrigger asChild>
                                                                    <Button
                                                                        type="button"
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        className="h-8 w-8"
                                                                        disabled={presetBusy || saving}
                                                                        title={t('TF_PRESET_MORE')}
                                                                        aria-label={t('TF_PRESET_MORE')}
                                                                    >
                                                                        <MoreHorizontal className="h-4 w-4" />
                                                                    </Button>
                                                                </DropdownMenuTrigger>
                                                                <DropdownMenuContent align="end" className="min-w-[12rem]">
                                                                    <DropdownMenuItem
                                                                        disabled={presetBusy || saving}
                                                                        onSelect={() => loadPreset(preset)}
                                                                    >
                                                                        <FolderOpen className="mr-1 h-4 w-4" />
                                                                        {t('TF_PRESET_LOAD')}
                                                                    </DropdownMenuItem>
                                                                    <DropdownMenuItem
                                                                        disabled={presetBusy || saving || !isDraftValid}
                                                                        onSelect={() => void overwritePreset(preset)}
                                                                    >
                                                                        <Save className="mr-1 h-4 w-4" />
                                                                        {t('TF_PRESET_OVERWRITE')}
                                                                    </DropdownMenuItem>
                                                                    <DropdownMenuItem
                                                                        disabled={presetBusy || saving}
                                                                        onSelect={() => openRenameDialog(preset)}
                                                                    >
                                                                        <Pencil className="mr-1 h-4 w-4" />
                                                                        {t('TF_PRESET_RENAME')}
                                                                    </DropdownMenuItem>
                                                                    <DropdownMenuSeparator />
                                                                    <DropdownMenuItem
                                                                        className="text-destructive focus:text-destructive"
                                                                        disabled={presetBusy || saving}
                                                                        onSelect={() => setPresetDialog({ kind: 'delete', preset })}
                                                                    >
                                                                        <Trash2 className="mr-1 h-4 w-4" />
                                                                        {t('TF_PRESET_DELETE')}
                                                                    </DropdownMenuItem>
                                                                </DropdownMenuContent>
                                                            </DropdownMenu>
                                                        </div>
                                                    </li>
                                                );
                                            })}
                                    </ul>
                                    {filteredPresets.length > visiblePresets.length && (
                                        <div className="flex justify-center pt-1">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => setPresetVisibleCount((count) => count + PRESET_PAGE_SIZE)}
                                            >
                                                {t('TF_PRESET_SHOW_MORE', [filteredPresets.length - visiblePresets.length])}
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <CardTitle className="text-base">{t('[CommonSelectCharacterTitle]')}</CardTitle>
                                    <Badge variant="outline" className="tabular-nums">
                                        {draftGuids.length}/{EMPTY_SLOT_COUNT}
                                    </Badge>
                                </div>
                                <div className="relative w-full sm:w-60">
                                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        value={searchQuery}
                                        onChange={(event) => setSearchQuery(event.target.value)}
                                        placeholder={t('[CommonSearchLabel]')}
                                        aria-label={t('[CommonSearchLabel]')}
                                        className="pl-8"
                                    />
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                                <div className="flex flex-wrap items-center gap-1">
                                    <span className="mr-1 text-xs font-medium text-muted-foreground">
                                        {t('[CharacterSortTypeCharacterAttribute]')}
                                    </span>
                                    <FilterPill active={elementFilter === 'all'} onClick={() => setElementFilter('all')}>
                                        {t('[CommonAllLabel]')}
                                    </FilterPill>
                                    {ELEMENT_FILTER_OPTIONS.map((option) => (
                                        <FilterPill
                                            key={option.value}
                                            active={elementFilter === String(option.value)}
                                            onClick={() => setElementFilter(String(option.value))}
                                        >
                                            {t(option.labelKey)}
                                        </FilterPill>
                                    ))}
                                </div>
                                <div className="flex flex-wrap items-center gap-1">
                                    <span className="mr-1 text-xs font-medium text-muted-foreground">
                                        {t('[CharacterSortTypeRarity]')}
                                    </span>
                                    <FilterPill active={rarityFilter === 'all'} onClick={() => setRarityFilter('all')}>
                                        {t('[CommonAllLabel]')}
                                    </FilterPill>
                                    {RARITY_FILTER_OPTIONS.map((option) => (
                                        <FilterPill
                                            key={option.value}
                                            active={rarityFilter === option.value}
                                            onClick={() => setRarityFilter(option.value)}
                                        >
                                            {option.label}
                                        </FilterPill>
                                    ))}
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent>
                            {filteredCharacters.length === 0 ? (
                                <p className="py-8 text-center text-sm text-muted-foreground">
                                    {t('[DialogCommonFormationListEmptyMessage]')}
                                </p>
                            ) : (
                                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                                    {filteredCharacters.map((character) => {
                                        const master = masterById.get(character.characterId);
                                        const name = master ? t(master.nameKey) : `#${character.characterId}`;
                                        const elementKey = master ? `[ElementType${ElementType[master.elementType]}]` : null;
                                        const selected = selectedCharacterIds.has(character.characterId);
                                        const disabled = !selected && draftGuids.length >= EMPTY_SLOT_COUNT;
                                        return (
                                            <button
                                                key={character.guid}
                                                type="button"
                                                aria-pressed={selected}
                                                disabled={disabled}
                                                title={disabled ? t('TF_FULL_HINT') : name}
                                                onClick={() => toggleCharacter(character)}
                                                className={cn(
                                                    'flex items-center gap-2 rounded-[4px] border bg-card p-2 text-left transition-colors',
                                                    selected
                                                        ? 'border-primary bg-primary/5 ring-1 ring-primary/40'
                                                        : 'hover:bg-accent/50',
                                                    disabled && 'cursor-not-allowed opacity-50'
                                                )}
                                            >
                                                <CharacterIcon
                                                    userCharacterInfo={toCharacterInfo(character)}
                                                    size={48}
                                                    userSyncData={sync}
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <p className="truncate text-sm font-medium">{name}</p>
                                                    <p className="text-xs text-muted-foreground">
                                                        Lv{character.level}
                                                        {elementKey ? ` · ${t(elementKey)}` : ''}
                                                    </p>
                                                </div>
                                                {selected && (
                                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                                                        <Check className="h-3.5 w-3.5" />
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>

            <Dialog
                open={presetDialog?.kind === 'rename'}
                onOpenChange={(open) => {
                    if (!open) setPresetDialog(null);
                }}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t('TF_PRESET_RENAME_TITLE')}</DialogTitle>
                    </DialogHeader>
                    <Input
                        value={renameValue}
                        onChange={(event) => setRenameValue(event.target.value)}
                        maxLength={MAX_PRESET_NAME_LENGTH}
                        aria-label={t('TF_PRESET_NAME_PLACEHOLDER')}
                        autoFocus
                        onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                                event.preventDefault();
                                void confirmRename();
                            }
                        }}
                    />
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setPresetDialog(null)} disabled={presetBusy}>
                            {t('[CommonCancelLabel]')}
                        </Button>
                        <Button
                            type="button"
                            onClick={() => void confirmRename()}
                            disabled={presetBusy || !renameValue.trim()}
                        >
                            {presetBusy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                            {t('[CommonSaveLabel]')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog
                open={presetDialog?.kind === 'delete' || presetDialog?.kind === 'apply'}
                onOpenChange={(open) => {
                    if (!open) setPresetDialog(null);
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            {presetDialog?.kind === 'delete' ? t('TF_PRESET_DELETE_TITLE') : t('TF_PRESET_APPLY_TITLE')}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {presetDialog?.kind === 'delete'
                                ? t('TF_PRESET_DELETE_CONFIRM', [presetDialog.preset.name])
                                : presetDialog?.kind === 'apply'
                                    ? t('TF_PRESET_APPLY_CONFIRM', [presetDialog.preset.name])
                                    : ''}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={presetBusy}>{t('[CommonCancelLabel]')}</AlertDialogCancel>
                        <AlertDialogAction
                            disabled={presetBusy}
                            onClick={(event) => {
                                event.preventDefault();
                                if (presetDialog?.kind === 'delete') {
                                    void confirmDelete();
                                } else if (presetDialog?.kind === 'apply') {
                                    void applyPreset(presetDialog.preset);
                                }
                            }}
                        >
                            {presetBusy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                            {presetDialog?.kind === 'delete' ? t('TF_PRESET_DELETE') : t('TF_PRESET_APPLY')}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
