import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ShoppingCart, Sparkles, Box, X, RotateCcw, Plus, Store } from 'lucide-react';
import { useItemName } from '@/hooks/useItemName';
import { useTranslation } from '@/hooks/useTranslation';
import { useMasterStore } from '@/store/masterStore';
import { ShopConfig } from '@/api/generated/shopConfig';
import { GachaConfigModel } from '@/api/generated/gachaConfigModel';
import { ItemsConfig } from '@/api/generated/itemsConfig';
import { GachaRelicType } from '@/api/generated/gachaRelicType';
import { AutoUseItemType } from '@/api/generated/autoUseItemType';
import { ItemType } from '@/api/generated/itemType';
import { TradeShopTabMB } from '@/api/generated/tradeShopTabMB';
import { routinesApi, type AutomationRoutineSet } from '@/api/routines-service';

interface ResourceSectionProps {
    accountId?: number;
    shop: ShopConfig;
    gacha: GachaConfigModel;
    items: ItemsConfig;
    onUpdateShop: (config: ShopConfig) => void;
    onUpdateGacha: (config: GachaConfigModel) => void;
    onUpdateItems: (config: ItemsConfig) => void;
}

export function ResourceSection({
    accountId,
    shop,
    gacha,
    items,
    onUpdateShop,
    onUpdateGacha,
    onUpdateItems,
}: ResourceSectionProps) {
   const { getItemName } = useItemName();
   const { t } = useTranslation();
   const getTable = useMasterStore(state => state.getTable);
   const [tradeShopTabMap, setTradeShopTabMap] = useState<Record<number, TradeShopTabMB>>({});
   const [routineSet, setRoutineSet] = useState<AutomationRoutineSet | null>(null);

   useEffect(() => {
       setRoutineSet(null);
       if (!accountId) return;
       let cancelled = false;
       routinesApi.getRoutines(accountId)
           .then((set) => { if (!cancelled) setRoutineSet(set); })
           .catch(() => { if (!cancelled) setRoutineSet(null); });
       return () => { cancelled = true; };
   }, [accountId]);

   const autopilotOwnsGacha = Boolean(routineSet?.routines.some((r) => r.enabled && r.steps.includes('AutoPullGacha')));
   const autopilotOwnsUseItems = Boolean(routineSet?.routines.some((r) => r.enabled && r.steps.includes('AutoUseItems')));

   // 加载 TradeShopTabTable
   useEffect(() => {
       const loadMasterData = async () => {
           const table = await getTable<TradeShopTabMB>('TradeShopTabTable');
           const map: Record<number, TradeShopTabMB> = {};
           table.forEach(item => {
               map[item.id] = item;
           });
           setTradeShopTabMap(map);
       };
       loadMasterData();
   }, [getTable]);

   const getTabName = (tabId: number) => {
       const tab = tradeShopTabMap[tabId];
       return tab ? (t(tab.tabNameKey) || tab.memo || t('RESOURCE_SHOP_FALLBACK', [tabId])) : t('RESOURCE_SHOP_FALLBACK', [tabId]);
   };

   const getRelicTargetLabel = (type: GachaRelicType) => {
       switch (type) {
           case GachaRelicType.None:
               return t('[CommonNoneLabel]');
           case GachaRelicType.ChaliceOfHeavenly:
               return t('RESOURCE_GACHA_RELIC_CHALICE');
           case GachaRelicType.SilverOrderOfTheBlueSky:
               return t('RESOURCE_GACHA_RELIC_SILVER_ORDER');
           case GachaRelicType.DivineWingsOfDesire:
               return t('RESOURCE_GACHA_RELIC_DIVINE_WINGS');
           case GachaRelicType.FruitOfTheGarden:
               return t('RESOURCE_GACHA_RELIC_FRUIT');
           default:
               return String(type);
       }
   };

   const handleItemTypeToggle = (type: AutoUseItemType) => {
        const current = items.autoUseItemTypes;
        const next = current.includes(type)
            ? current.filter(t => t !== type)
            : [...current, type];
        onUpdateItems({ ...items, autoUseItemTypes: next });
    };

    const resetShopDefaults = () => {
        onUpdateShop({
            ...shop,
            autoBuyItems: [
                {
                    buyItem: { itemType: ItemType.EquipmentRarityCrystal, itemId: 1, itemCount: 5 },
                    shopTabId: 1,
                    minDiscountPercent: 20,
                    consumeItem: null as any,
                },
                {
                    buyItem: null as any,
                    shopTabId: 1,
                    minDiscountPercent: 0,
                    consumeItem: { itemType: ItemType.Gold, itemId: 1, itemCount: 0 },
                },
            ],
        });
    };

    const removeShopItem = (idx: number) => {
        const nextItems = [...shop.autoBuyItems];
        nextItems.splice(idx, 1);
        onUpdateShop({ ...shop, autoBuyItems: nextItems });
    };

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                            <ShoppingCart className="h-5 w-5 text-primary" />
                            <CardTitle>{t('RESOURCE_SHOP_TITLE')}</CardTitle>
                        </div>
                        <div className="flex items-center gap-2">
                            <Link to="/shop">
                                <Button variant="outline" size="sm">
                                    <Store className="mr-2 h-4 w-4" />
                                    {t('RESOURCE_GO_TO_SHOP')}
                                </Button>
                            </Link>
                            <Button variant="outline" size="sm" onClick={resetShopDefaults}>
                                <RotateCcw className="mr-2 h-4 w-4" />
                                {t('RESOURCE_RESET_DEFAULT')}
                            </Button>
                        </div>
                    </div>
                    <CardDescription>{t('RESOURCE_SHOP_DESC')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
                        {(shop.autoBuyItems || []).map((item, idx) => (
                            <div key={idx} className="rounded-lg border bg-card p-4 space-y-3 hover:border-primary/50 transition-colors">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex-1 min-w-0">
                                        <div className="inline-flex items-center px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-medium mb-2">
                                            {getTabName(item.shopTabId)}
                                        </div>
                                        <div className="font-semibold text-sm truncate">
                                            {!item.buyItem || item.buyItem.itemId === 0 ? t('RESOURCE_ANY_ITEM') : getItemName(item.buyItem.itemType, item.buyItem.itemId)}
                                        </div>
                                    </div>
                                    <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 -mr-1 -mt-1 text-muted-foreground hover:text-destructive" onClick={() => removeShopItem(idx)}>
                                        <X className="h-4 w-4" />
                                    </Button>
                                </div>
                                <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t">
                                    <span className="truncate">
                                        {t('[ItemBoxTabConsumption]')}: {item.consumeItem ? getItemName(item.consumeItem.itemType, item.consumeItem.itemId) : t('RESOURCE_ANY_ITEM')}
                                    </span>
                                    <span className={`shrink-0 ml-2 font-medium ${item.minDiscountPercent > 0 ? 'text-green-600' : ''}`}>
                                        ≥{item.minDiscountPercent}% OFF
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                    {(shop.autoBuyItems || []).length === 0 && (
                        <p className="text-sm text-muted-foreground italic text-center py-4">{t('RESOURCE_EMPTY_SHOP_ITEMS')}</p>
                    )}
                </CardContent>
            </Card>

            <div className="grid gap-6 md:grid-cols-2">
                <Card>
                    <CardHeader>
                        <div className="flex items-center space-x-2">
                            <Sparkles className="h-5 w-5 text-primary" />
                            <CardTitle>{t('RESOURCE_GACHA_TITLE')}</CardTitle>
                        </div>
                        <CardDescription>{t('RESOURCE_GACHA_DESC')}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-6">
                        <div className="space-y-2">
                            <Label>{t('RESOURCE_GACHA_TARGET')}</Label>
                            <Select
                                value={(gacha.targetRelicType ?? GachaRelicType.None).toString()}
                                onValueChange={(val) => onUpdateGacha({ ...gacha, targetRelicType: parseInt(val) })}
                            >
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={GachaRelicType.None.toString()}>{getRelicTargetLabel(GachaRelicType.None)}</SelectItem>
                                    <SelectItem value={GachaRelicType.ChaliceOfHeavenly.toString()}>{getRelicTargetLabel(GachaRelicType.ChaliceOfHeavenly)}</SelectItem>
                                    <SelectItem value={GachaRelicType.SilverOrderOfTheBlueSky.toString()}>{getRelicTargetLabel(GachaRelicType.SilverOrderOfTheBlueSky)}</SelectItem>
                                    <SelectItem value={GachaRelicType.DivineWingsOfDesire.toString()}>{getRelicTargetLabel(GachaRelicType.DivineWingsOfDesire)}</SelectItem>
                                    <SelectItem value={GachaRelicType.FruitOfTheGarden.toString()}>{getRelicTargetLabel(GachaRelicType.FruitOfTheGarden)}</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="flex items-center justify-between space-x-2 rounded-lg border p-3">
                            <Label htmlFor="auto-gacha-relic" className="flex flex-col space-y-1">
                                <span>{t('RESOURCE_GACHA_AUTO_RELIC')}</span>
                                <span className="font-normal text-xs text-muted-foreground">{t('RESOURCE_GACHA_AUTO_RELIC_DESC')}</span>
                            </Label>
                            <Switch
                                id="auto-gacha-relic"
                                checked={gacha.autoGachaRelic}
                                onCheckedChange={(checked) => onUpdateGacha({ ...gacha, autoGachaRelic: checked })}
                            />
                        </div>

                        <div className="space-y-2 pt-4 border-t">
                            <Label>{t('RESOURCE_GACHA_CONSUME_ITEMS')}</Label>
                            {autopilotOwnsGacha && (
                                <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-700 dark:text-amber-400">
                                    {t('RESOURCE_GACHA_AUTOPILOT_HINT')}
                                </p>
                            )}
                            <div className="grid gap-2">
                                {(gacha.autoGachaConsumeUserItems || []).map((item, idx) => (
                                    <div key={idx} className="flex items-center justify-between rounded border p-2 text-sm">
                                        <span>{getItemName(item.itemType, item.itemId)}</span>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => {
                                                const next = [...gacha.autoGachaConsumeUserItems];
                                                next.splice(idx, 1);
                                                onUpdateGacha({ ...gacha, autoGachaConsumeUserItems: next });
                                            }}
                                        >
                                            <X className="h-4 w-4" />
                                        </Button>
                                    </div>
                                ))}
                                <div className="flex flex-wrap gap-2">
                                    {[
                                        { itemType: ItemType.FriendPoint, itemId: 1, itemCount: 0 },
                                        { itemType: ItemType.Gold, itemId: 1, itemCount: 0 },
                                        ...[1, 2, 3, 4, 5, 6, 7].map((id) => ({ itemType: ItemType.GachaTicket, itemId: id, itemCount: 0 })),
                                    ].map((candidate) => {
                                        const exists = (gacha.autoGachaConsumeUserItems || []).some(
                                            (i) => i.itemType === candidate.itemType && i.itemId === candidate.itemId
                                        );
                                        if (exists) return null;
                                        return (
                                            <Button
                                                key={`${candidate.itemType}-${candidate.itemId}`}
                                                variant="outline"
                                                size="sm"
                                                onClick={() => {
                                                    const next = [...(gacha.autoGachaConsumeUserItems || []), candidate];
                                                    onUpdateGacha({ ...gacha, autoGachaConsumeUserItems: next });
                                                }}
                                            >
                                                <Plus className="mr-1 h-3.5 w-3.5" />
                                                {getItemName(candidate.itemType, candidate.itemId)}
                                            </Button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <div className="flex items-center space-x-2">
                            <Box className="h-5 w-5 text-primary" />
                            <CardTitle>{t('RESOURCE_ITEMS_TITLE')}</CardTitle>
                        </div>
                        <CardDescription>{t('RESOURCE_ITEMS_DESC')}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        {autopilotOwnsUseItems && (
                            <p className="rounded-md border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-xs text-muted-foreground">
                                {t('RESOURCE_ITEMS_SHARED_AUTOPILOT_HINT')}
                            </p>
                        )}
                        <div className="grid grid-cols-2 gap-4">
                            {Object.keys(AutoUseItemType)
                                .filter(key => isNaN(Number(key)) && key !== 'Others')
                                .map((key) => {
                                    const value = AutoUseItemType[key as keyof typeof AutoUseItemType];
                                    const localized = t(`ITEM_TYPE_${key}`);
                                    return (
                                        <div key={key} className="flex items-center space-x-2">
                                            <Checkbox
                                                id={`item-${key}`}
                                                checked={(items.autoUseItemTypes || []).includes(value)}
                                                onCheckedChange={() => handleItemTypeToggle(value)}
                                            />
                                            <Label
                                                htmlFor={`item-${key}`}
                                                className="text-sm font-normal cursor-pointer"
                                            >
                                                {localized !== `ITEM_TYPE_${key}` ? localized : key}
                                            </Label>
                                        </div>
                                    );
                                })}
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
