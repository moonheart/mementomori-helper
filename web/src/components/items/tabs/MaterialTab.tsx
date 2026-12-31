import { useState, useEffect } from 'react';
import { Package } from 'lucide-react';
import { ItemCard } from '../ItemCard';
import { UserItemDtoInfo, ItemType, ItemMB, EquipmentSetMaterialMB, ItemRarityFlags } from '@/api/generated';

function itemRarityLabel(flag?: ItemRarityFlags): string {
    switch (flag) {
        case ItemRarityFlags.LR: return 'LR';
        case ItemRarityFlags.UR: return 'UR';
        case ItemRarityFlags.SSR: return 'SSR';
        case ItemRarityFlags.SR: return 'SR';
        case ItemRarityFlags.R: return 'R';
        case ItemRarityFlags.S: return 'S';
        case ItemRarityFlags.A: return 'A';
        case ItemRarityFlags.B: return 'B';
        case ItemRarityFlags.C: return 'C';
        case ItemRarityFlags.D: return 'D';
        default: return '';
    }
}
import { getItemName } from '@/lib/itemUtils';
import { useMasterStore } from '@/store/masterStore';
import { useTranslation } from '@/hooks/useTranslation';
import { ItemIconManager } from '@/lib/asset-manager';

interface MaterialTabProps {
    items: UserItemDtoInfo[];
}

const MATERIAL_TYPES: ItemType[] = [
    ItemType.CharacterTrainingMaterial,
    ItemType.EquipmentReinforcementItem,
    ItemType.MatchlessSacredTreasureExpItem,
    ItemType.GachaTicket,
    ItemType.BossChallengeTicket,
    ItemType.TowerBattleTicket,
    ItemType.DungeonRecoveryItem,
    ItemType.FriendPoint,
    ItemType.EquipmentRarityCrystal,
    ItemType.ExchangePlaceItem,
    ItemType.EventExchangePlaceItem,
    ItemType.EquipmentSetMaterial,
];

interface MaterialItem {
    itemId: number;
    itemType: ItemType;
    itemCount: number;
    playerId: number;
    name: string;
    rarity: string;
    iconUrl: string;
}

export function MaterialTab({ items }: MaterialTabProps) {
    const { getTable } = useMasterStore();
    const { t } = useTranslation();
    const [materialItems, setMaterialItems] = useState<MaterialItem[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const loadMaterialItems = async () => {
            try {
                setLoading(true);

                // 异步加载Master表
                const itemTable = await getTable<ItemMB>('ItemTable');
                const equipmentSetMaterialTable = await getTable<EquipmentSetMaterialMB>('EquipmentSetMaterialTable');

                const masterTables = {
                    ItemTable: itemTable,
                    EquipmentSetMaterialTable: equipmentSetMaterialTable,
                };

                // 过滤和格式化数据
                const formattedItems = items
                    .filter((item) => MATERIAL_TYPES.includes(item.itemType) && item.itemCount > 0)
                    .map((item) => {
                        let rarityFlag: ItemRarityFlags | undefined;
                        let iconId = item.itemId;
                        if (item.itemType === ItemType.EquipmentSetMaterial) {
                            const m = equipmentSetMaterialTable.find((x) => x.id === item.itemId);
                            rarityFlag = m?.itemRarityFlags;
                            if (m?.iconId) iconId = m.iconId;
                        } else {
                            const it = itemTable.find(
                                (x) => x.itemType === item.itemType && x.itemId === item.itemId
                            );
                            rarityFlag = it?.itemRarityFlags;
                            if (it?.iconId) iconId = it.iconId;
                        }
                        return {
                            ...item,
                            name: getItemName(item.itemType, item.itemId, masterTables, t),
                            rarity: itemRarityLabel(rarityFlag),
                            iconUrl: ItemIconManager.getUrl(iconId),
                        };
                    })
                    .sort((a, b) => b.itemCount - a.itemCount);

                setMaterialItems(formattedItems);
            } catch (error) {
                console.error('Failed to load material items:', error);
            } finally {
                setLoading(false);
            }
        };

        loadMaterialItems();
    }, [items, getTable, t]);

    if (loading) {
        return (
            <div className="flex items-center justify-center py-16">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
            </div>
        );
    }

    if (materialItems.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <Package className="mb-3 h-12 w-12 text-muted-foreground/40" />
                <p>{t('ITEMS_EMPTY_MATERIAL')}</p>
            </div>
        );
    }

    return (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {materialItems.map((item) => (
                <ItemCard
                    key={`${item.itemType}-${item.itemId}`}
                    name={item.name}
                    rarity={item.rarity}
                    count={item.itemCount}
                    iconUrl={item.iconUrl}
                />
            ))}
        </div>
    );
}
