import { useMemo, useState } from 'react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import {
    BaseParameterType,
    BattleParameterType,
    ChangeParameterType,
    CharacterMB,
    EquipmentExclusiveEffectMB,
    EquipmentExclusiveSkillDescriptionMB,
    EquipmentMB,
    EquipmentRarityFlags,
    EquipmentSetMB,
    EquipmentSlotType,
} from '@/api/generated';
import { useMasterTable } from '@/hooks/useMasterData';
import { useLocalizationStore } from '@/store/localization-store';
import { CharacterIcon } from '@/components/character/CharacterIcon';
import { EquipmentIcon } from '@/components/equipment/EquipmentIcon';
import { formatGameText } from '@/lib/game-text';

type RarityTab = 'exclusive' | 'LR' | 'UR' | 'SSR' | 'SR' | 'R';

const RARITY_TAB_FLAG: Record<Exclude<RarityTab, 'exclusive'>, EquipmentRarityFlags> = {
    LR: EquipmentRarityFlags.LR,
    UR: EquipmentRarityFlags.UR,
    SSR: EquipmentRarityFlags.SSR,
    SR: EquipmentRarityFlags.SR,
    R: EquipmentRarityFlags.R,
};

const RARITY_LABEL: Record<number, string> = {
    [EquipmentRarityFlags.LR]: 'LR',
    [EquipmentRarityFlags.UR]: 'UR',
    [EquipmentRarityFlags.SSR]: 'SSR',
    [EquipmentRarityFlags.SR]: 'SR',
    [EquipmentRarityFlags.R]: 'R',
};

const ARMOR_SLOT_ORDER: Record<number, number> = {
    [EquipmentSlotType.Helmet]: 0,
    [EquipmentSlotType.Armor]: 1,
    [EquipmentSlotType.Gauntlet]: 2,
    [EquipmentSlotType.Shoes]: 3,
    [EquipmentSlotType.Sub]: 4,
};

const EXCLUSIVE_TABS: { key: string; rarity: EquipmentRarityFlags; lv: number; label: string }[] = [
    { key: 'lr-240', rarity: EquipmentRarityFlags.LR, lv: 240, label: 'LR (Lv.240)' },
    { key: 'ur-240', rarity: EquipmentRarityFlags.UR, lv: 240, label: 'UR (Lv.240)' },
    { key: 'ssr-240', rarity: EquipmentRarityFlags.SSR, lv: 240, label: 'SSR (Lv.240)' },
    { key: 'ssr-220', rarity: EquipmentRarityFlags.SSR, lv: 220, label: 'SSR (Lv.220)' },
    { key: 'ssr-200', rarity: EquipmentRarityFlags.SSR, lv: 200, label: 'SSR (Lv.200)' },
    { key: 'ssr-180', rarity: EquipmentRarityFlags.SSR, lv: 180, label: 'SSR (Lv.180)' },
];

function formatParamValue(changeType: ChangeParameterType, value: number): string {
    if (changeType === ChangeParameterType.AdditionPercent) {
        const pct = value / 100;
        return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
    }
    if (changeType === ChangeParameterType.CharacterLevelConstantMultiplicationAddition) {
        return `Lv×${value}`;
    }
    return value.toLocaleString();
}

export function EquipmentBookTab() {
    const { t } = useLocalizationStore();
    const { data: equipmentTable, loading } = useMasterTable<EquipmentMB>('EquipmentTable');
    const { data: setTable } = useMasterTable<EquipmentSetMB>('EquipmentSetTable');
    const { data: exclusiveTable } = useMasterTable<EquipmentExclusiveEffectMB>('EquipmentExclusiveEffectTable');
    const { data: exclusiveDescTable } = useMasterTable<EquipmentExclusiveSkillDescriptionMB>(
        'EquipmentExclusiveSkillDescriptionTable'
    );
    const { data: characterTable } = useMasterTable<CharacterMB>('CharacterTable');

    const [tab, setTab] = useState<RarityTab>('exclusive');
    const [subKey, setSubKey] = useState<string>(EXCLUSIVE_TABS[0].key);
    const [selectedId, setSelectedId] = useState<number | null>(null);

    const setMap = useMemo(() => {
        const m = new Map<number, EquipmentSetMB>();
        for (const s of setTable ?? []) m.set(s.id, s);
        return m;
    }, [setTable]);

    const exclusiveEffectMap = useMemo(() => {
        const m = new Map<number, EquipmentExclusiveEffectMB>();
        for (const ex of exclusiveTable ?? []) m.set(ex.id, ex);
        return m;
    }, [exclusiveTable]);

    const exclusiveDescMap = useMemo(() => {
        const m = new Map<number, EquipmentExclusiveSkillDescriptionMB>();
        for (const d of exclusiveDescTable ?? []) m.set(d.id, d);
        return m;
    }, [exclusiveDescTable]);

    const charById = useMemo(() => {
        const m = new Map<number, CharacterMB>();
        for (const c of characterTable ?? []) m.set(c.id, c);
        return m;
    }, [characterTable]);

    const grouped = useMemo(() => {
        const rows = equipmentTable ?? [];
        if (tab === 'exclusive') {
            const active = EXCLUSIVE_TABS.find((x) => x.key === subKey) ?? EXCLUSIVE_TABS[0];
            const list = rows
                .filter(
                    (e) =>
                        e.exclusiveEffectId > 0 &&
                        e.rarityFlags === active.rarity &&
                        e.equipmentLv === active.lv
                )
                .sort((a, b) => a.id - b.id);

            const bySet = new Map<number, { title: string; items: EquipmentMB[] }>();
            for (const e of list) {
                const setMb = setMap.get(e.equipmentSetId);
                if (!bySet.has(e.equipmentSetId)) {
                    bySet.set(e.equipmentSetId, {
                        title: setMb?.nameKey
                            ? `${t(setMb.nameKey)} (Lv.${e.equipmentLv})`
                            : `Lv.${e.equipmentLv}`,
                        items: [],
                    });
                }
                bySet.get(e.equipmentSetId)!.items.push(e);
            }
            return [...bySet.values()];
        }

        const flag = RARITY_TAB_FLAG[tab];
        const candidates = rows.filter((e) => e.exclusiveEffectId === 0 && (e.rarityFlags & flag) !== 0);
        const minLvBySet = new Map<number, number>();
        for (const e of candidates) {
            const prev = minLvBySet.get(e.equipmentSetId);
            if (prev === undefined || e.equipmentLv < prev) {
                minLvBySet.set(e.equipmentSetId, e.equipmentLv);
            }
        }

        const bySet = new Map<number, { lv: number; title: string; items: EquipmentMB[] }>();
        for (const e of candidates) {
            if (e.equipmentLv !== minLvBySet.get(e.equipmentSetId)) continue;
            if (!bySet.has(e.equipmentSetId)) {
                const setMb = setMap.get(e.equipmentSetId);
                bySet.set(e.equipmentSetId, {
                    lv: e.equipmentLv,
                    title: setMb?.nameKey
                        ? `${t(setMb.nameKey)} (Lv.${e.equipmentLv})`
                        : `Lv.${e.equipmentLv}`,
                    items: [],
                });
            }
            bySet.get(e.equipmentSetId)!.items.push(e);
        }

        return [...bySet.values()].sort((a, b) => b.lv - a.lv);
    }, [equipmentTable, tab, subKey, setMap, t]);

    const flatItems = useMemo(() => {
        const list: EquipmentMB[] = [];
        for (const g of grouped) {
            if (tab === 'exclusive') {
                list.push(...g.items);
            } else {
                const weapons = g.items
                    .filter((e) => e.slotType === EquipmentSlotType.Weapon)
                    .sort((a, b) => a.equippedJobFlags - b.equippedJobFlags || a.id - b.id);
                const armors = g.items
                    .filter((e) => e.slotType !== EquipmentSlotType.Weapon)
                    .sort(
                        (a, b) =>
                            (ARMOR_SLOT_ORDER[a.slotType] ?? 9) -
                                (ARMOR_SLOT_ORDER[b.slotType] ?? 9) || a.id - b.id
                    );
                list.push(...weapons, ...armors);
            }
        }
        return list;
    }, [grouped, tab]);

    const selectedIdx = selectedId !== null ? flatItems.findIndex((e) => e.id === selectedId) : -1;
    const selected = selectedIdx >= 0 ? flatItems[selectedIdx] : null;
    const selectedSet = selected ? setMap.get(selected.equipmentSetId) : undefined;
    const selectedExEffect = selected && selected.exclusiveEffectId > 0
        ? exclusiveEffectMap.get(selected.exclusiveEffectId)
        : undefined;
    const selectedExChar = selectedExEffect ? charById.get(selectedExEffect.characterId) : undefined;
    const selectedExDesc = selected && selected.equipmentExclusiveSkillDescriptionId > 0
        ? exclusiveDescMap.get(selected.equipmentExclusiveSkillDescriptionId)
        : undefined;

    const renderIconBox = (eq: EquipmentMB, label?: string) => (
        <button
            key={eq.id}
            type="button"
            onClick={() => setSelectedId(eq.id)}
            className="group flex flex-col items-center gap-2 transition-transform hover:-translate-y-0.5"
            title={t(eq.nameKey)}
        >
            <EquipmentIcon
                iconId={eq.iconId}
                rarityFlags={eq.rarityFlags}
                size={80}
                alt={t(eq.nameKey)}
            />
            {label && (
                <span className="max-w-[88px] truncate text-center text-xs font-medium text-foreground">
                    {label}
                </span>
            )}
        </button>
    );

    if (loading) {
        return (
            <div className="flex justify-center py-16">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <Tabs value={tab} onValueChange={(v) => setTab(v as RarityTab)}>
                <TabsList>
                    <TabsTrigger value="exclusive">{t('PB_EQ_EXCLUSIVE')}</TabsTrigger>
                    <TabsTrigger value="LR">LR</TabsTrigger>
                    <TabsTrigger value="UR">UR</TabsTrigger>
                    <TabsTrigger value="SSR">SSR</TabsTrigger>
                    <TabsTrigger value="SR">SR</TabsTrigger>
                    <TabsTrigger value="R">R</TabsTrigger>
                </TabsList>
            </Tabs>

            {tab === 'exclusive' && (
                <div className="flex flex-wrap gap-1.5">
                    {EXCLUSIVE_TABS.map((sf) => (
                        <Button
                            key={sf.key}
                            size="sm"
                            variant={subKey === sf.key ? 'default' : 'outline'}
                            className="h-7 px-2.5 text-xs"
                            onClick={() => setSubKey(sf.key)}
                        >
                            {sf.label}
                        </Button>
                    ))}
                </div>
            )}

            {grouped.length === 0 ? (
                <div className="py-10 text-center text-sm text-muted-foreground">{t('PB_EMPTY')}</div>
            ) : (
                <div className="space-y-6">
                    {grouped.map((g, gi) => {
                        if (tab === 'exclusive') {
                            return (
                                <section key={`${g.title}-${gi}`} className="space-y-3">
                                    <h3 className="rounded bg-gradient-to-r from-muted to-transparent px-3 py-1 text-sm font-semibold">
                                        {g.title}
                                    </h3>
                                    <div className="flex flex-wrap gap-5 px-1.5 pt-1">
                                        {g.items.map((eq) => {
                                            const ex = exclusiveEffectMap.get(eq.exclusiveEffectId);
                                            const ch = ex ? charById.get(ex.characterId) : undefined;
                                            return renderIconBox(eq, ch ? t(ch.nameKey) : t(eq.nameKey));
                                        })}
                                    </div>
                                </section>
                            );
                        }

                        const weapons = g.items
                            .filter((e) => e.slotType === EquipmentSlotType.Weapon)
                            .sort((a, b) => a.equippedJobFlags - b.equippedJobFlags || a.id - b.id);
                        const armors = g.items
                            .filter((e) => e.slotType !== EquipmentSlotType.Weapon)
                            .sort(
                                (a, b) =>
                                    (ARMOR_SLOT_ORDER[a.slotType] ?? 9) -
                                        (ARMOR_SLOT_ORDER[b.slotType] ?? 9) || a.id - b.id
                            );

                        return (
                            <section key={`${g.title}-${gi}`} className="space-y-3">
                                <h3 className="rounded bg-gradient-to-r from-muted to-transparent px-3 py-1 text-sm font-semibold">
                                    {g.title}
                                </h3>
                                <div className="space-y-3">
                                    {weapons.length > 0 && (
                                        <div className="flex flex-wrap gap-5 px-1.5 pt-1">
                                            {weapons.map((eq) => renderIconBox(eq))}
                                        </div>
                                    )}
                                    {armors.length > 0 && (
                                        <div className="flex flex-wrap gap-5 px-1.5 pt-1">
                                            {armors.map((eq) => renderIconBox(eq))}
                                        </div>
                                    )}
                                </div>
                            </section>
                        );
                    })}
                </div>
            )}

            <Dialog open={selected !== null} onOpenChange={(v) => !v && setSelectedId(null)}>
                <DialogContent className="sm:max-w-[640px] max-h-[85vh] flex flex-col">
                    {selected && (
                        <>
                            <DialogHeader className="shrink-0">
                                <div className="flex items-center justify-between gap-2 pr-6">
                                    <DialogTitle>{t('PB_EQ_DETAIL_TITLE')}</DialogTitle>
                                    <div className="flex items-center gap-1">
                                        <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-7 w-7"
                                            disabled={selectedIdx <= 0}
                                            onClick={() => setSelectedId(flatItems[selectedIdx - 1]?.id ?? null)}
                                        >
                                            <ChevronLeft className="h-4 w-4" />
                                        </Button>
                                        <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-7 w-7"
                                            disabled={selectedIdx >= flatItems.length - 1}
                                            onClick={() => setSelectedId(flatItems[selectedIdx + 1]?.id ?? null)}
                                        >
                                            <ChevronRight className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                            </DialogHeader>

                            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
                                {/* 顶部概要 */}
                                <div className="flex items-center gap-4 rounded-lg border bg-muted/40 p-4">
                                    <EquipmentIcon
                                        iconId={selected.iconId}
                                        rarityFlags={selected.rarityFlags}
                                        size={84}
                                        level={selected.equipmentLv}
                                        alt={t(selected.nameKey)}
                                    />
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <Badge variant="outline">
                                                {RARITY_LABEL[selected.rarityFlags] ?? '?'}
                                            </Badge>
                                            <span className="font-bold text-base">{t(selected.nameKey)}</span>
                                        </div>
                                        <div className="text-xs text-muted-foreground">
                                            {t('PB_EQ_POWER', [selected.performancePoint.toLocaleString()])}
                                        </div>
                                        <div className="text-xs text-muted-foreground">
                                            {t('PB_EQ_REQ_LV', [selected.equipmentLv])}
                                        </div>
                                        {selectedSet?.nameKey && (
                                            <div className="text-xs text-muted-foreground">
                                                {t(selectedSet.nameKey)}
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* 基础属性 */}
                                {selected.battleParameterChangeInfo && (
                                    <section className="space-y-1.5">
                                        <h4 className="rounded bg-gradient-to-r from-muted to-transparent px-2.5 py-1 text-xs font-semibold">
                                            {t('PB_EQ_BASE_STAT')}
                                        </h4>
                                        <div className="flex items-center justify-between border-b px-2.5 py-1.5 text-sm">
                                            <span className="text-muted-foreground">
                                                {t(
                                                    `[BattleParameterType${BattleParameterType[selected.battleParameterChangeInfo.battleParameterType]}]`
                                                )}
                                            </span>
                                            <span className="font-semibold tabular-nums">
                                                {formatParamValue(
                                                    selected.battleParameterChangeInfo.changeParameterType,
                                                    selected.battleParameterChangeInfo.value
                                                )}
                                            </span>
                                        </div>
                                    </section>
                                )}

                                {/* 附加属性合计 */}
                                {selected.additionalParameterTotal > 0 && (
                                    <section className="space-y-1.5">
                                        <h4 className="rounded bg-gradient-to-r from-muted to-transparent px-2.5 py-1 text-xs font-semibold">
                                            {t('PB_EQ_ADDITIONAL_STAT')}
                                        </h4>
                                        <div className="flex items-center justify-between border-b px-2.5 py-1.5 text-sm">
                                            <span className="text-muted-foreground">{t('PB_EQ_ADDITIONAL_TOTAL')}</span>
                                            <span className="font-semibold tabular-nums">
                                                {selected.additionalParameterTotal.toLocaleString()}
                                            </span>
                                        </div>
                                    </section>
                                )}

                                {/* 套装效果 */}
                                {selectedSet && selectedSet.effectList?.length > 0 && (
                                    <section className="space-y-1.5">
                                        <h4 className="rounded bg-gradient-to-r from-muted to-transparent px-2.5 py-1 text-xs font-semibold">
                                            {t('PB_EQ_SET_EFFECT')}
                                        </h4>
                                        <div className="px-2.5 text-xs font-medium text-muted-foreground">
                                            {t(selectedSet.nameKey)}
                                        </div>
                                        <div className="space-y-1 px-2.5">
                                            {selectedSet.effectList.map((eff, idx) => {
                                                const label = eff.battleParameterChangeInfo
                                                    ? t(
                                                          `[BattleParameterType${BattleParameterType[eff.battleParameterChangeInfo.battleParameterType]}]`
                                                      )
                                                    : eff.baseParameterChangeInfo
                                                      ? t(
                                                            `[BaseParameterType${BaseParameterType[eff.baseParameterChangeInfo.baseParameterType]}]`
                                                        )
                                                      : '-';
                                                const val = eff.battleParameterChangeInfo
                                                    ? formatParamValue(
                                                          eff.battleParameterChangeInfo.changeParameterType,
                                                          eff.battleParameterChangeInfo.value
                                                      )
                                                    : eff.baseParameterChangeInfo
                                                      ? formatParamValue(
                                                            eff.baseParameterChangeInfo.changeParameterType,
                                                            eff.baseParameterChangeInfo.value
                                                        )
                                                      : '-';
                                                return (
                                                    <div
                                                        key={idx}
                                                        className="flex items-center justify-between border-b py-1.5 text-sm"
                                                    >
                                                        <span className="text-muted-foreground">
                                                            {t('PB_EQ_SET_COUNT', [eff.requiredEquipmentCount])} · {label}
                                                        </span>
                                                        <span className="font-semibold tabular-nums">{val}</span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </section>
                                )}

                                {/* 角色专属效果 */}
                                {(selectedExChar || selectedExDesc || selectedExEffect) && (
                                    <section className="space-y-2.5">
                                        <h4 className="rounded bg-gradient-to-r from-muted to-transparent px-2.5 py-1 text-xs font-semibold">
                                            {t('PB_EQ_EX_EFFECT')}
                                        </h4>
                                        {selectedExChar && (
                                            <div className="flex items-center gap-3 px-2.5">
                                                <CharacterIcon
                                                    size={56}
                                                    userCharacterInfo={{
                                                        characterId: selectedExChar.id,
                                                        guid: '',
                                                        level: 0,
                                                        subLevel: 0,
                                                        exp: 0,
                                                        rarityFlags: selectedExChar.rarityFlags,
                                                        playerId: 0,
                                                        isLocked: false,
                                                    }}
                                                />
                                                <span className="text-sm font-medium">
                                                    {t('PB_EQ_EX_LIMITED', [t(selectedExChar.nameKey)])}
                                                </span>
                                            </div>
                                        )}
                                        {selectedExDesc && (
                                            <div className="space-y-2 px-2.5">
                                                <div className="text-xs font-semibold text-foreground">
                                                    {t('PB_EQ_EX_SKILL')}
                                                </div>
                                                {[
                                                    { lv: 1, key: selectedExDesc.description1Key },
                                                    { lv: 2, key: selectedExDesc.description2Key },
                                                    { lv: 3, key: selectedExDesc.description3Key },
                                                ]
                                                    .filter((x) => x.key)
                                                    .map((x) => (
                                                        <div key={x.lv} className="text-sm leading-relaxed">
                                                            <span className="font-semibold">Lv.{x.lv}: </span>
                                                            <span className="text-muted-foreground">
                                                                {formatGameText(t(x.key))}
                                                            </span>
                                                        </div>
                                                    ))}
                                            </div>
                                        )}
                                        {selectedExEffect &&
                                            ((selectedExEffect.baseParameterChangeInfoList?.length ?? 0) > 0 ||
                                                (selectedExEffect.battleParameterChangeInfoList?.length ?? 0) > 0) && (
                                                <div className="space-y-1.5 px-2.5">
                                                    <div className="text-xs font-semibold text-foreground">
                                                        {t('PB_EQ_EX_PASSIVE')}
                                                    </div>
                                                    {(selectedExEffect.baseParameterChangeInfoList ?? []).map((b, i) => (
                                                        <div
                                                            key={`base-${i}`}
                                                            className="flex items-center justify-between border-b py-1 text-sm"
                                                        >
                                                            <span className="text-muted-foreground">
                                                                {t(`[BaseParameterType${BaseParameterType[b.baseParameterType]}]`)}
                                                            </span>
                                                            <span className="font-semibold tabular-nums">
                                                                {formatParamValue(b.changeParameterType, b.value)}
                                                            </span>
                                                        </div>
                                                    ))}
                                                    {(selectedExEffect.battleParameterChangeInfoList ?? []).map((b, i) => (
                                                        <div
                                                            key={`bat-${i}`}
                                                            className="flex items-center justify-between border-b py-1 text-sm"
                                                        >
                                                            <span className="text-muted-foreground">
                                                                {t(`[BattleParameterType${BattleParameterType[b.battleParameterType]}]`)}
                                                            </span>
                                                            <span className="font-semibold tabular-nums">
                                                                {formatParamValue(b.changeParameterType, b.value)}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                    </section>
                                )}
                            </div>
                        </>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}
