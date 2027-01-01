import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ArrowDownUp, Check, ChevronDown, ChevronUp, Diamond, Loader2, Plus, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { rpcClient } from '@/api/rpc-client';
import { useAccountStore } from '@/store/accountStore';
import { useTranslation } from '@/hooks/useTranslation';
import { useMasterTable } from '@/hooks/useMasterData';
import { toast } from '@/hooks/use-toast';
import { reportApiError } from '@/lib/api-error-reporter';
import { getUserItemCount } from '@/lib/itemUtils';
import { CharacterIcon } from '@/components/character/CharacterIcon';
import { toCharacterInfo } from '@/api/autopilot-service';
import { CharacterSortType } from '@/api/generated/characterSortType';
import { ItemType } from '@/api/generated/itemType';
import type { CharacterMB } from '@/api/generated/characterMB';
import type { UserCharacterDtoInfo } from '@/api/generated/userCharacterDtoInfo';

// OrtegaConst.LevelLink.ResetCoolTimeCurrency in the client (diamonds per slot reset).
const RESET_COOLTIME_DIAMONDS = 100;
const SORT_TYPES = [CharacterSortType.BattlePower, CharacterSortType.Rarity, CharacterSortType.CharacterLevel, CharacterSortType.CharacterAttribute];

type PendingAction = { kind: 'remove' | 'reset'; cellNo: number; name: string };

export function LevelLinkPanel() {
    const { t } = useTranslation();
    const sync = useAccountStore((s) => (s.currentAccountId ? s.userSyncDataByAccountId[s.currentAccountId] : null));
    const { data: characterTable } = useMasterTable<CharacterMB>('CharacterTable');
    const [now, setNow] = useState(() => Date.now());
    const [pending, setPending] = useState<PendingAction | null>(null);
    const [addCellNo, setAddCellNo] = useState<number | null>(null);
    const [selectedGuids, setSelectedGuids] = useState<string[]>([]);
    const [pickerSearch, setPickerSearch] = useState('');
    const [collapsed, setCollapsed] = useState<boolean | null>(null);
    const [busy, setBusy] = useState(false);
    const [sortType, setSortType] = useState(CharacterSortType.BattlePower);
    const [ascending, setAscending] = useState(false);

    useEffect(() => {
        const id = setInterval(() => setNow(Date.now()), 30_000);
        return () => clearInterval(id);
    }, []);

    const info = sync?.userLevelLinkDtoInfo;
    const members = useMemo(
        () => [...(sync?.userLevelLinkMemberDtoInfos ?? [])].sort((a, b) => a.cellNo - b.cellNo),
        [sync?.userLevelLinkMemberDtoInfos]
    );

    const freeCells = useMemo(() => {
        if (!info || info.memberMaxCount < 1) return [];
        const occupiedOrCooldown = new Set(
            members
                .filter((m) => !!m.userCharacterGuid || m.unavailableTime > now)
                .map((m) => m.cellNo)
        );
        const cells: number[] = [];
        for (let i = 0; i < info.memberMaxCount; i++) {
            if (!occupiedOrCooldown.has(i)) cells.push(i);
        }
        return cells;
    }, [info, members, now]);

    const characterName = (characterId: number) => {
        const mb = characterTable?.find((c) => c.id === characterId);
        return mb ? t(mb.nameKey) : `#${characterId}`;
    };

    // 可放入等级链接的候选角色：排除基础5人、已在链接中的角色及同角色ID重复体（每个角色ID保留最高稀有度）
    const eligibleCharacters = useMemo(() => {
        const allChars = sync?.userCharacterDtoInfos ?? [];
        if (allChars.length === 0) return [];
        const linkedGuids = new Set(members.map((m) => m.userCharacterGuid).filter(Boolean));
        const linkedCharIds = new Set(
            members
                .filter((m) => !!m.userCharacterGuid)
                .map((m) => m.characterId)
        );
        const baseFiveGuids = new Set(
            allChars
                .filter((c) => !linkedGuids.has(c.guid))
                .sort((a, b) => b.level - a.level || b.rarityFlags - a.rarityFlags)
                .slice(0, 5)
                .map((c) => c.guid)
        );
        const bestByCharId = new Map<number, UserCharacterDtoInfo>();
        for (const c of allChars) {
            if (linkedGuids.has(c.guid) || linkedCharIds.has(c.characterId) || baseFiveGuids.has(c.guid)) continue;
            const prev = bestByCharId.get(c.characterId);
            if (!prev || c.rarityFlags > prev.rarityFlags || (c.rarityFlags === prev.rarityFlags && c.level > prev.level)) {
                bestByCharId.set(c.characterId, c);
            }
        }
        const q = pickerSearch.trim().toLowerCase();
        return [...bestByCharId.values()]
            .filter((c) => !q || characterName(c.characterId).toLowerCase().includes(q))
            .sort((a, b) => b.rarityFlags - a.rarityFlags || b.level - a.level);
    }, [sync?.userCharacterDtoInfos, members, pickerSearch, characterTable, t]);

    if (!info || info.memberMaxCount < 1) return null;

    const diamonds = getUserItemCount(sync?.userItemDtoInfo, ItemType.CurrencyFree, 1, true);
    const occupiedCount = members.filter((m) => m.userCharacterGuid).length;
    const isCollapsed = collapsed ?? members.length > 10;

    const formatLeft = (ms: number) => {
        const m = Math.ceil(ms / 60_000);
        return `${Math.floor(m / 60)}h ${m % 60}m`;
    };

    const run = async (uri: string, body: object) => {
        setBusy(true);
        try {
            await rpcClient.call(uri, body);
            toast({ title: t('SPEND_DONE') });
            setPending(null);
            setAddCellNo(null);
            setSelectedGuids([]);
            setPickerSearch('');
        } catch (e) {
            reportApiError(e, { title: t('SPEND_FAILED') });
        } finally {
            setBusy(false);
        }
    };

    const targetCells = addCellNo == null ? [] : [addCellNo, ...freeCells.filter((c) => c !== addCellNo)];

    const openPicker = (firstCellNo: number) => {
        setPickerSearch('');
        setSelectedGuids([]);
        setAddCellNo(firstCellNo);
    };

    const toggleSelectGuid = (guid: string) => {
        setSelectedGuids((prev) => {
            if (prev.includes(guid)) return prev.filter((g) => g !== guid);
            if (prev.length >= targetCells.length) return prev;
            return [...prev, guid];
        });
    };

    const confirmAddSelected = async () => {
        if (selectedGuids.length === 0 || targetCells.length === 0) return;
        setBusy(true);
        let addedCount = 0;
        try {
            for (let i = 0; i < selectedGuids.length && i < targetCells.length; i++) {
                await rpcClient.call('levelLink/setMember', {
                    levelLinkCellNo: targetCells[i],
                    userCharacterGuid: selectedGuids[i],
                });
                addedCount += 1;
            }
            toast({ title: t('SPEND_DONE') });
            setAddCellNo(null);
            setSelectedGuids([]);
            setPickerSearch('');
        } catch (e) {
            reportApiError(e, { title: t('SPEND_FAILED') });
            if (addedCount > 0) {
                setSelectedGuids((prev) => prev.slice(addedCount));
            }
        } finally {
            setBusy(false);
        }
    };

    const confirm = () => {
        if (!pending) return;
        run(pending.kind === 'remove' ? 'levelLink/unSetMember' : 'levelLink/resetCoolTime', { levelLinkCellNo: pending.cellNo });
    };

    return (
        <Card>
            <CardHeader className={isCollapsed ? 'py-3.5' : undefined}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <CardTitle>{t('LL_LINK_TITLE')}</CardTitle>
                        <CardDescription>{t('LL_LINK_DESC', [info.partyLevel, occupiedCount, info.memberMaxCount])}</CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {freeCells.length > 0 && (
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onClick={() => openPicker(freeCells[0])}
                            >
                                <Plus className="mr-1 h-4 w-4" />{t('LL_LINK_ADD')}
                            </Button>
                        )}
                        <Select value={String(sortType)} onValueChange={(v) => setSortType(Number(v))}>
                            <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {SORT_TYPES.map((s) => (
                                    <SelectItem key={s} value={String(s)}>{t(`[CharacterSortType${CharacterSortType[s]}]`)}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <Button variant="outline" size="sm" onClick={() => setAscending(!ascending)}>
                            {ascending ? t('LL_LINK_ASC') : t('LL_LINK_DESC_ORDER')}
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => run('levelLink/sortMember', { characterSortType: sortType, isAscending: ascending })}
                        >
                            <ArrowDownUp className="mr-1 h-4 w-4" />{t('LL_LINK_SORT')}
                        </Button>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setCollapsed(!isCollapsed)}
                            aria-expanded={!isCollapsed}
                        >
                            {isCollapsed ? (
                                <>
                                    <ChevronDown className="mr-1 h-4 w-4" />{t('LL_LINK_EXPAND')}
                                </>
                            ) : (
                                <>
                                    <ChevronUp className="mr-1 h-4 w-4" />{t('LL_LINK_COLLAPSE')}
                                </>
                            )}
                        </Button>
                    </div>
                </div>
            </CardHeader>

            {!isCollapsed && (
                <CardContent>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                        {members.map((m) => {
                            const char = m.userCharacterGuid ? sync?.userCharacterDtoInfos?.find((c) => c.guid === m.userCharacterGuid) : undefined;
                            const coolLeft = m.unavailableTime - now;
                            return (
                                <div key={m.cellNo} className="flex items-center gap-2 rounded-lg border bg-card p-2 text-sm">
                                    <span className="w-6 text-center text-xs tabular-nums text-muted-foreground">{m.cellNo + 1}</span>
                                    {char ? (
                                        <>
                                            <CharacterIcon userCharacterInfo={toCharacterInfo(char)} size={40} userSyncData={sync} />
                                            <span className="flex-1 truncate font-medium">{characterName(char.characterId)}</span>
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7"
                                                title={t('LL_LINK_REMOVE')}
                                                onClick={() => setPending({ kind: 'remove', cellNo: m.cellNo, name: characterName(char.characterId) })}
                                            >
                                                <X className="h-4 w-4" />
                                            </Button>
                                        </>
                                    ) : coolLeft > 0 ? (
                                        <>
                                            <span className="flex-1 text-muted-foreground">{t('LL_LINK_COOLDOWN', [formatLeft(coolLeft)])}</span>
                                            <Button variant="outline" size="sm" onClick={() => setPending({ kind: 'reset', cellNo: m.cellNo, name: '' })}>
                                                <Diamond className="mr-0.5 inline h-3 w-3" />{RESET_COOLTIME_DIAMONDS}
                                            </Button>
                                        </>
                                    ) : (
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => openPicker(m.cellNo)}
                                            className="flex flex-1 items-center justify-center gap-1 rounded py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                                        >
                                            <Plus className="h-3.5 w-3.5" />{t('LL_LINK_ADD')}
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </CardContent>
            )}

            <Dialog open={addCellNo != null} onOpenChange={(open) => { if (!open) { setAddCellNo(null); setSelectedGuids([]); } }}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>
                            {targetCells.length > 1
                                ? t('LL_LINK_ADD_MULTI_TITLE', [targetCells.length])
                                : addCellNo != null
                                    ? t('LL_LINK_ADD_TITLE', [addCellNo + 1])
                                    : t('LL_LINK_ADD')}
                        </DialogTitle>
                    </DialogHeader>
                    <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                placeholder={t('CHARACTER_SEARCH_PLACEHOLDER')}
                                value={pickerSearch}
                                onChange={(e) => setPickerSearch(e.target.value)}
                                className="pl-9"
                            />
                        </div>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                            {t('LL_LINK_SELECTED_COUNT', [selectedGuids.length, targetCells.length])}
                        </span>
                    </div>
                    {eligibleCharacters.length === 0 ? (
                        <p className="py-8 text-center text-sm text-muted-foreground">{t('LL_LINK_ADD_EMPTY')}</p>
                    ) : (
                        <div className="grid max-h-[360px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                            {eligibleCharacters.map((c) => {
                                const selected = selectedGuids.includes(c.guid);
                                const limitReached = !selected && selectedGuids.length >= targetCells.length;
                                return (
                                    <button
                                        key={c.guid}
                                        type="button"
                                        disabled={busy || limitReached}
                                        onClick={() => toggleSelectGuid(c.guid)}
                                        className={cn(
                                            'relative flex items-center gap-2 rounded-md border bg-card p-2 text-left text-sm transition-colors disabled:opacity-45',
                                            selected
                                                ? 'border-primary bg-primary/10 ring-1 ring-primary/40'
                                                : 'hover:border-primary/50 hover:bg-accent/50'
                                        )}
                                    >
                                        <CharacterIcon userCharacterInfo={toCharacterInfo(c)} size={42} userSyncData={sync} />
                                        <span className="min-w-0 flex-1 truncate font-medium">{characterName(c.characterId)}</span>
                                        {selected && (
                                            <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                                                <Check className="h-2.5 w-2.5" />
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                    <DialogFooter className="gap-2 sm:justify-between">
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy || selectedGuids.length === 0}
                            onClick={() => setSelectedGuids([])}
                        >
                            {t('[CommonCancelLabel]')}
                        </Button>
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                disabled={busy}
                                onClick={() => { setAddCellNo(null); setSelectedGuids([]); }}
                            >
                                {t('[CommonCloseLabel]')}
                            </Button>
                            <Button
                                type="button"
                                disabled={busy || selectedGuids.length === 0}
                                onClick={confirmAddSelected}
                            >
                                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                {t('LL_LINK_CONFIRM_ADD', [selectedGuids.length])}
                            </Button>
                        </div>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={pending != null} onOpenChange={(open) => !open && setPending(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{pending?.kind === 'reset' ? t('SPEND_CONFIRM_TITLE') : t('LL_LINK_REMOVE')}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {pending && (pending.kind === 'remove'
                                ? t('LL_LINK_REMOVE_CONFIRM', [pending.name, pending.cellNo + 1])
                                : t('LL_LINK_RESET_CONFIRM', [pending.cellNo + 1, RESET_COOLTIME_DIAMONDS, diamonds.toLocaleString()]))}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>{t('[CommonCancelLabel]')}</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => { e.preventDefault(); confirm(); }}
                            disabled={busy || (pending?.kind === 'reset' && diamonds < RESET_COOLTIME_DIAMONDS)}
                        >
                            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            {pending?.kind === 'reset' ? t('LL_LINK_RESET') : t('LL_LINK_REMOVE')}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </Card>
    );
}
