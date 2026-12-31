import { useState, useMemo, useEffect } from 'react';
import { EquipmentCard } from '@/components/equipment/EquipmentCard';
import { EquipmentFilters } from '@/components/equipment/EquipmentFilters';
import { 
    UIEquipment, 
    sortEquipment, 
    calculateEquipmentPower 
} from '@/lib/equipmentUtils';
import { Book, Loader2, Sparkles, Flame, Package } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from '@/hooks/use-toast';
import { reportApiError } from '@/lib/api-error-reporter';
import apiClient from '@/api/axios-client';
import { useAccountStore } from '@/store/accountStore';
import { ortegaApi } from '@/api/ortega-client';
import { useMasterStore } from '@/store/masterStore';
import { useTranslation } from '@/hooks/useTranslation';
import { 
    EquipmentMB, 
    EquipmentSetMB, 
    UserEquipmentDtoInfo,
    EquipmentSlotType,
    EquipmentRarityFlags,
    CharacterMB,
    SphereMB,
    BaseParameterType
} from '@/api/generated';

export function EquipmentPage() {
    const { currentAccountId } = useAccountStore();
    const { t } = useTranslation();
    const getTable = useMasterStore(state => state.getTable);

    // 状态
    const [loading, setLoading] = useState(false);
    const [userEquipments, setUserEquipments] = useState<UserEquipmentDtoInfo[]>([]);
    const [equipmentMasterMap, setEquipmentMasterMap] = useState<Record<number, EquipmentMB>>({});
    const [setMasterMap, setSetMasterMap] = useState<Record<number, EquipmentSetMB>>({});
    const [characterNameMap, setCharacterNameMap] = useState<Record<string, string>>({});
    const [sphereMasterMap, setSphereMasterMap] = useState<Record<number, SphereMB>>({});

    // 筛选状态
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedSlot, setSelectedSlot] = useState<EquipmentSlotType | 'all'>('all');
    const [selectedRarities, setSelectedRarities] = useState<EquipmentRarityFlags[]>([]);
    const [equippedFilter, setEquippedFilter] = useState<'all' | 'equipped' | 'unequipped'>('all');
    const [setFilter, setSetFilter] = useState<string | 'all'>('all');
    const [sortBy, setSortBy] = useState<'level' | 'rarity' | 'enhance' | 'power'>('power');

    // 获取数据
    useEffect(() => {
        if (!currentAccountId) return;

        const fetchData = async () => {
            setLoading(true);
            try {
                // 1. 获取用户装备和角色信息
                const userData = await ortegaApi.user.getUserData({});
                const equipments = userData.userSyncData?.userEquipmentDtoInfos || [];
                setUserEquipments(equipments);

                // 构建角色 Guid 到名称的映射
                const chars = userData.userSyncData?.userCharacterDtoInfos || [];
                const charNameMap: Record<string, string> = {};
                
                // 获取 CharacterMaster 来获取名称
                const charMasterTable = await getTable<CharacterMB>('CharacterTable');
                const charMasterMap: Record<number, CharacterMB> = {};
                charMasterTable.forEach(m => { charMasterMap[m.id] = m; });

                chars.forEach(c => {
                    const master = charMasterMap[c.characterId];
                    if (master) {
                        charNameMap[c.guid] = t(master.nameKey);
                    }
                });
                setCharacterNameMap(charNameMap);

                // 2. 获取 Master 数据
                const eqMasterTable = await getTable<EquipmentMB>('EquipmentTable');
                const eqMasterMap: Record<number, EquipmentMB> = {};
                eqMasterTable.forEach((m) => {
                    eqMasterMap[m.id] = m;
                });
                setEquipmentMasterMap(eqMasterMap);

                const setTable = await getTable<EquipmentSetMB>('EquipmentSetTable');
                const setMap: Record<number, EquipmentSetMB> = {};
                setTable.forEach((m) => {
                    setMap[m.id] = m;
                });
                setSetMasterMap(setMap);

                // 3. 获取符石 Master 数据
                const sphereTable = await getTable<SphereMB>('SphereTable');
                const sphereMap: Record<number, SphereMB> = {};
                sphereTable.forEach((m) => {
                    sphereMap[m.id] = m;
                });
                setSphereMasterMap(sphereMap);

            } catch (error) {
                console.error('Failed to fetch equipment data:', error);
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, [currentAccountId, getTable, t]);

    // 合并数据并计算
    const allEquipments: UIEquipment[] = useMemo(() => {
        return userEquipments.map(eq => {
            const master = equipmentMasterMap[eq.equipmentId];
            const setMaster = master?.equipmentSetId ? setMasterMap[master.equipmentSetId] : undefined;

            // 获取每个插槽的符石 categoryId
            const sphereCategoryIds = [
                eq.sphereId1 ? sphereMasterMap[eq.sphereId1]?.categoryId : undefined,
                eq.sphereId2 ? sphereMasterMap[eq.sphereId2]?.categoryId : undefined,
                eq.sphereId3 ? sphereMasterMap[eq.sphereId3]?.categoryId : undefined,
                eq.sphereId4 ? sphereMasterMap[eq.sphereId4]?.categoryId : undefined,
            ];

            return {
                ...eq,
                master,
                name: master ? t(master.nameKey) : t('CHARACTER_DETAIL_EQUIPMENT_FALLBACK', [eq.equipmentId]),
                rarity: master?.rarityFlags || EquipmentRarityFlags.None,
                slotType: master?.slotType || EquipmentSlotType.Weapon,
                level: master?.equipmentLv || 0,
                setName: setMaster ? t(setMaster.nameKey) : undefined,
                equippedByName: eq.characterGuid ? characterNameMap[eq.characterGuid] : undefined,
                power: calculateEquipmentPower(eq, master),
                sphereCategoryIds
            };
        });
    }, [userEquipments, equipmentMasterMap, setMasterMap, sphereMasterMap, characterNameMap, t]);

    // 筛选和排序装备
    const filteredAndSortedEquipment = useMemo(() => {
        const filtered = allEquipments.filter(eq => {
            // 搜索筛选
            if (searchQuery && !eq.name.toLowerCase().includes(searchQuery.toLowerCase())) {
                return false;
            }

            // 部位筛选
            if (selectedSlot !== 'all' && eq.slotType !== selectedSlot) {
                return false;
            }

            // 稀有度筛选
            if (selectedRarities.length > 0 && !selectedRarities.includes(eq.rarity)) {
                return false;
            }

            // 装备状态筛选
            if (equippedFilter === 'equipped' && !eq.characterGuid) {
                return false;
            }
            if (equippedFilter === 'unequipped' && eq.characterGuid) {
                return false;
            }

            // 套装筛选
            if (setFilter !== 'all') {
                if (setFilter === 'none' && eq.setName) {
                    return false;
                }
                if (setFilter !== 'none' && eq.setName !== setFilter) {
                    return false;
                }
            }

            return true;
        });

        // 排序
        return sortEquipment(filtered, sortBy);
    }, [allEquipments, searchQuery, selectedSlot, selectedRarities, equippedFilter, setFilter, sortBy]);

    // 重置所有筛选
    const handleReset = () => {
        setSearchQuery('');
        setSelectedSlot('all');
        setSelectedRarities([]);
        setEquippedFilter('all');
        setSetFilter('all');
    };

    const [selectedEquipmentGuid, setSelectedEquipmentGuid] = useState<string | null>(null);
    const selectedEquipment = useMemo(
        () => (selectedEquipmentGuid ? allEquipments.find(e => e.guid === selectedEquipmentGuid) ?? null : null),
        [allEquipments, selectedEquipmentGuid]
    );
    const [detailOpen, setDetailOpen] = useState(false);
    const [equipOpen, setEquipOpen] = useState(false);
    const [equipTargetGuid, setEquipTargetGuid] = useState('');
    const [trainOpen, setTrainOpen] = useState(false);
    const [trainTargetType, setTrainTargetType] = useState<BaseParameterType>(BaseParameterType.Muscle);
    const [trainTargetPercent, setTrainTargetPercent] = useState(0.5);
    const [toolBusy, setToolBusy] = useState(false);

    const refreshEquipments = async () => {
        if (!currentAccountId) return;
        const userRes = await ortegaApi.user.getUserData({});
        setUserEquipments(userRes.userSyncData?.userEquipmentDtoInfos || []);
    };

    // 装备操作处理
    const handleViewDetails = (equipment: UIEquipment) => {
        setSelectedEquipmentGuid(equipment.guid);
        setDetailOpen(true);
    };

    const handleEnhance = async (equipment: UIEquipment) => {
        if (toolBusy) return;
        setToolBusy(true);
        try {
            await ortegaApi.equipment.reinforcement({ equipmentGuid: equipment.guid, numberOfTimes: 1 });
            toast({ title: `Enhanced ${equipment.name}` });
            await refreshEquipments();
        } catch (err) {
            reportApiError(err, { title: 'Enhance failed' });
        } finally {
            setToolBusy(false);
        }
    };

    const handleEquip = (equipment: UIEquipment) => {
        setSelectedEquipmentGuid(equipment.guid);
        setEquipTargetGuid('');
        setEquipOpen(true);
    };

    const handleConfirmEquip = async () => {
        if (!selectedEquipment || !equipTargetGuid) return;
        try {
            await ortegaApi.equipment.changeEquipment({
                userCharacterGuid: equipTargetGuid,
                equipmentChangeInfos: [{
                    equipmentGuid: selectedEquipment.guid,
                    equipmentId: selectedEquipment.equipmentId,
                    equipmentSlotType: selectedEquipment.slotType,
                    equipmentInheritanceTypeList: [],
                    isInherit: false
                }],
                isBulk: false,
                code: 0
            });
            toast({ title: `Equipped ${selectedEquipment.name}` });
            setEquipOpen(false);
            await refreshEquipments();
        } catch (err) {
            reportApiError(err, { title: 'Equip failed' });
        }
    };

    const handleUnequip = async (equipment: UIEquipment) => {
        if (!equipment.characterGuid) return;
        try {
            await ortegaApi.equipment.removeEquipment({
                userCharacterGuid: equipment.characterGuid,
                equipmentSlotTypes: [equipment.slotType]
            });
            toast({ title: `Unequipped ${equipment.name}` });
            await refreshEquipments();
        } catch (err) {
            reportApiError(err, { title: 'Unequip failed' });
        }
    };

    const handleMatchlessSmeltInherit = async () => {
        if (!currentAccountId) return;
        if (!window.confirm('Bulk smelt S/A/B/C gear and run Matchless inheritance?')) return;
        setToolBusy(true);
        try {
            const res = await apiClient.post(`/api/tools/${currentAccountId}/matchless-smelt-inherit`, undefined, { timeout: 0 });
            toast({ title: `Smelted ${res.data.smeltRounds} rounds, inherited ${res.data.inheritedCount}` });
            await refreshEquipments();
        } catch (err) {
            reportApiError(err, { title: 'Matchless smelt/inherit failed' });
        } finally {
            setToolBusy(false);
        }
    };

    const handleRunTraining = async () => {
        if (!currentAccountId || !selectedEquipment) return;
        setToolBusy(true);
        try {
            const res = await apiClient.post(`/api/tools/${currentAccountId}/equipment-training`, {
                equipmentGuid: selectedEquipment.guid,
                targetType: trainTargetType,
                targetPercent: trainTargetPercent
            }, { timeout: 0 });
            toast({ title: `Training done (${res.data.iterations} rolls, ${(res.data.ratio * 100).toFixed(1)}%)` });
            setTrainOpen(false);
            await refreshEquipments();
        } catch (err) {
            reportApiError(err, { title: 'Training failed' });
        } finally {
            setToolBusy(false);
        }
    };

    if (!currentAccountId) {
        return (
            <div className="flex items-center justify-center h-[60vh] text-muted-foreground">
                {t('EQUIPMENT_SELECT_ACCOUNT')}
            </div>
        );
    }

    if (loading && allEquipments.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center h-[60vh]">
                <Loader2 className="h-8 w-8 animate-spin text-primary mb-4" />
                <p className="text-muted-foreground">{t('EQUIPMENT_SYNCING')}</p>
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-[1400px] space-y-4">
            <PageHeader
                title={t('[ItemBoxTabEquipment]')}
                actions={
                    <Button variant="outline" size="sm" disabled={toolBusy} onClick={handleMatchlessSmeltInherit}>
                        <Flame className="w-4 h-4 mr-1" />
                        Matchless Smelt &amp; Inherit
                    </Button>
                }
            />

            {/* 筛选器 */}
            <EquipmentFilters
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                selectedSlot={selectedSlot}
                onSlotChange={setSelectedSlot}
                selectedRarities={selectedRarities}
                onRaritiesChange={setSelectedRarities}
                equippedFilter={equippedFilter}
                onEquippedFilterChange={setEquippedFilter}
                setFilter={setFilter}
                onSetFilterChange={setSetFilter}
                sortBy={sortBy}
                onSortChange={setSortBy}
                onReset={handleReset}
            />

            {/* 装备网格 */}
            {filteredAndSortedEquipment.length > 0 ? (
                <div className="grid gap-4 grid-cols-1 sm:grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 3xl:grid-cols-6">
                    {filteredAndSortedEquipment.map((equipment) => (
                        <EquipmentCard
                            key={equipment.guid}
                            equipment={equipment}
                            onViewDetails={handleViewDetails}
                            onEnhance={handleEnhance}
                            onEquip={handleEquip}
                            onUnequip={handleUnequip}
                        />
                    ))}
                </div>
            ) : (
                <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                    <Package className="mb-3 h-12 w-12 text-muted-foreground/40" />
                    <h3 className="text-lg font-semibold mb-2">{t('EQUIPMENT_NO_MATCH')}</h3>
                    <p className="text-muted-foreground mb-4">
                        {t('EQUIPMENT_NO_MATCH_HINT')}
                    </p>
                    <button
                        onClick={handleReset}
                        className="text-primary hover:underline"
                    >
                        {t('EQUIPMENT_RESET_FILTERS')}
                    </button>
                </div>
            )}

            {/* 装备详情与洗练弹窗 */}
            <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{selectedEquipment?.name}</DialogTitle>
                    </DialogHeader>
                    {selectedEquipment && (
                        <div className="space-y-2 text-sm">
                            <div>Lv.{selectedEquipment.level} / +{selectedEquipment.reinforcementLv}</div>
                            <div>Power: {selectedEquipment.power.toLocaleString()}</div>
                            {selectedEquipment.equippedByName && (
                                <div>Equipped by: {selectedEquipment.equippedByName}</div>
                            )}
                            <div className="pt-2 flex gap-2">
                                <Button size="sm" variant="outline" disabled={toolBusy} onClick={() => handleEnhance(selectedEquipment)}>Enhance +1</Button>
                                <Button size="sm" variant="outline" onClick={() => { setDetailOpen(false); setTrainOpen(true); }}>
                                    <Sparkles className="w-4 h-4 mr-1" />
                                    Auto Train
                                </Button>
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            {/* 穿戴选择角色弹窗 */}
            <Dialog open={equipOpen} onOpenChange={setEquipOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Equip {selectedEquipment?.name}</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-2 py-2">
                        <Label>Character</Label>
                        <Select value={equipTargetGuid} onValueChange={setEquipTargetGuid}>
                            <SelectTrigger><SelectValue placeholder="Select character" /></SelectTrigger>
                            <SelectContent className="max-h-60">
                                {Object.entries(characterNameMap).map(([guid, name]) => (
                                    <SelectItem key={guid} value={guid}>{name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setEquipOpen(false)}>Cancel</Button>
                        <Button disabled={!equipTargetGuid} onClick={handleConfirmEquip}>Equip</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* 自动洗练弹窗 */}
            <Dialog open={trainOpen} onOpenChange={setTrainOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Auto Train: {selectedEquipment?.name}</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-2">
                        <div className="space-y-2">
                            <Label>Target Stat</Label>
                            <Select value={trainTargetType.toString()} onValueChange={(v) => setTrainTargetType(parseInt(v) as BaseParameterType)}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={BaseParameterType.Muscle.toString()}>Muscle</SelectItem>
                                    <SelectItem value={BaseParameterType.Energy.toString()}>Energy</SelectItem>
                                    <SelectItem value={BaseParameterType.Intelligence.toString()}>Intelligence</SelectItem>
                                    <SelectItem value={BaseParameterType.Health.toString()}>Health</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label>Target Percent (0.01 - 0.6)</Label>
                            <Input
                                type="number"
                                step="0.05"
                                min="0.01"
                                max="0.6"
                                value={trainTargetPercent}
                                onChange={(e) => setTrainTargetPercent(parseFloat(e.target.value) || 0)}
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setTrainOpen(false)}>Cancel</Button>
                        <Button disabled={toolBusy || !(trainTargetPercent > 0 && trainTargetPercent <= 0.6)} onClick={handleRunTraining}>
                            {toolBusy && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
                            Start Training
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
