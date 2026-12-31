import { useState, useEffect } from 'react';
import { Gem } from 'lucide-react';
import { ItemCard } from '../ItemCard';
import { UserItemDtoInfo, ItemType, SphereMB, ItemRarityFlags } from '@/api/generated';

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
import { SphereIconManager } from '@/lib/asset-manager';

interface SphereTabProps {
    items: UserItemDtoInfo[];
}

interface SphereItem {
    itemId: number;
    itemType: ItemType;
    itemCount: number;
    playerId: number;
    name: string;
    rarity: string;
    iconUrl: string;
    lv?: number;
}

export function SphereTab({ items }: SphereTabProps) {
    const { getTable } = useMasterStore();
    const { t } = useTranslation();
    const [sphereItems, setSphereItems] = useState<SphereItem[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const loadSphereItems = async () => {
            try {
                setLoading(true);

                // 异步加载Master表
                const sphereTable = await getTable<SphereMB>('SphereTable');

                const masterTables = {
                    SphereTable: sphereTable,
                };

                // 过滤和格式化数据
                const formattedItems = items
                    .filter((item) => item.itemType === ItemType.Sphere && item.itemCount > 0)
                    .map((item) => {
                        // 查找对应的符石配置，获取等级和分类ID
                        const sphereData = sphereTable.find((s) => s.id === item.itemId);
                        return {
                            ...item,
                            name: getItemName(item.itemType, item.itemId, masterTables, t),
                            rarity: itemRarityLabel(sphereData?.rarityFlags),
                            iconUrl: SphereIconManager.getUrl(sphereData?.categoryId ?? item.itemId, sphereData?.lv),
                            lv: sphereData?.lv,
                        };
                    })
                    .sort((a, b) => b.itemCount - a.itemCount);

                setSphereItems(formattedItems);
            } catch (error) {
                console.error('Failed to load sphere items:', error);
            } finally {
                setLoading(false);
            }
        };

        loadSphereItems();
    }, [items, getTable, t]);

    if (loading) {
        return (
            <div className="flex items-center justify-center py-16">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
            </div>
        );
    }

    if (sphereItems.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <Gem className="mb-3 h-12 w-12 text-muted-foreground/40" />
                <p>{t('ITEMS_EMPTY_SPHERE')}</p>
            </div>
        );
    }

    return (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {sphereItems.map((item) => (
                <ItemCard
                    key={`${item.itemType}-${item.itemId}`}
                    name={item.name}
                    rarity={item.rarity}
                    count={item.itemCount}
                    iconUrl={item.iconUrl}
                    level={item.lv}
                    showCountOnIcon
                />
            ))}
        </div>
    );
}
