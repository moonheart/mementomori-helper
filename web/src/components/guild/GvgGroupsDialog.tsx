import { useMemo, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Eye, Castle } from 'lucide-react';
import { GlobalGvgGroupInfo, GlobalGvgGroupType, GlobalGvgGuildInfo } from '@/api/generated';
import { useLocalizationStore } from '@/store/localization-store';

interface GvgGroupsDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    groups: GlobalGvgGroupInfo[];
    currentMatchingNumber: number;
    onSelectMatchingNumber: (matchingNumber: number) => void;
}

const GROUP_TYPE_KEYS: Record<GlobalGvgGroupType, string> = {
    [GlobalGvgGroupType.All]: 'GVG_GROUP_ALL',
    [GlobalGvgGroupType.Bronze]: 'GVG_GROUP_BRONZE',
    [GlobalGvgGroupType.Silver]: 'GVG_GROUP_SILVER',
    [GlobalGvgGroupType.Golden]: 'GVG_GROUP_GOLDEN',
};

const SUB_GROUP_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

export function GvgGroupsDialog({
    open,
    onOpenChange,
    groups,
    currentMatchingNumber,
    onSelectMatchingNumber,
}: GvgGroupsDialogProps) {
    const { t } = useLocalizationStore();
    const groupTypes = useMemo(() => {
        const set = new Set<GlobalGvgGroupType>();
        for (const g of groups) set.add(g.globalGvgGroupType);
        return [...set].sort((a, b) => b - a);
    }, [groups]);

    const [activeType, setActiveType] = useState<GlobalGvgGroupType>(() => groupTypes[0] ?? GlobalGvgGroupType.Golden);
    const [selectedGroupIdx, setSelectedGroupIdx] = useState(0);

    const effectiveType = groupTypes.includes(activeType) ? activeType : (groupTypes[0] ?? GlobalGvgGroupType.Golden);
    const filteredGroups = useMemo(
        () => groups.filter((g) => g.globalGvgGroupType === effectiveType).sort((a, b) => a.matchingNumber - b.matchingNumber),
        [groups, effectiveType]
    );
    const activeGroup = filteredGroups[selectedGroupIdx] ?? filteredGroups[0];

    const calcTodayPoint = (g: GlobalGvgGuildInfo) =>
        g.castleCountLarge * 4 + g.castleCountMedium * 2 + g.castleCountSmall;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[760px] max-h-[85vh] flex flex-col">
                <DialogHeader className="shrink-0">
                    <DialogTitle>{t('GVG_GROUPS_TITLE')}</DialogTitle>
                </DialogHeader>

                {groups.length === 0 ? (
                    <div className="py-10 text-center text-sm text-muted-foreground">{t('GVG_GROUPS_EMPTY')}</div>
                ) : (
                    <div className="space-y-4 min-h-0 flex-1 overflow-y-auto pr-1">
                        {/* 级位 Tab */}
                        <Tabs
                            value={String(effectiveType)}
                            onValueChange={(v) => {
                                setActiveType(Number(v));
                                setSelectedGroupIdx(0);
                            }}
                        >
                            <TabsList>
                                {groupTypes.map((gt) => (
                                    <TabsTrigger key={gt} value={String(gt)}>
                                        {GROUP_TYPE_KEYS[gt] ? t(GROUP_TYPE_KEYS[gt]) : t('GVG_GROUP_TIER_FALLBACK', [gt])}
                                    </TabsTrigger>
                                ))}
                            </TabsList>
                        </Tabs>

                        {/* 小组选择 */}
                        <div className="flex flex-wrap gap-2">
                            {filteredGroups.map((g, idx) => {
                                const isActive = activeGroup?.matchingNumber === g.matchingNumber;
                                return (
                                    <Button
                                        key={g.matchingNumber}
                                        size="sm"
                                        variant={isActive ? 'default' : 'outline'}
                                        onClick={() => setSelectedGroupIdx(idx)}
                                    >
                                        {SUB_GROUP_LETTERS[idx]
                                            ? t('GVG_GROUP_SUB_NAME', [SUB_GROUP_LETTERS[idx]])
                                            : t('GVG_GROUP_SUB_FALLBACK', [idx + 1])}
                                        {g.matchingNumber === currentMatchingNumber && (
                                            <Badge variant="secondary" className="ml-1.5 h-4 px-1 text-[10px]">
                                                {t('GVG_GROUP_CURRENT')}
                                            </Badge>
                                        )}
                                    </Button>
                                );
                            })}
                        </div>

                        {/* 小组内 4 公会卡片 */}
                        {activeGroup && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {[...(activeGroup.globalGvgGuildInfoList ?? [])]
                                    .sort((a, b) => a.rank - b.rank || b.point - a.point)
                                    .map((guild) => {
                                        const world = guild.worldId ? `W${guild.worldId % 1000}` : '';
                                        return (
                                            <div
                                                key={guild.guildId}
                                                className="rounded-lg border bg-card p-4 space-y-2"
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-bold text-sm">
                                                            {guild.rank}
                                                        </span>
                                                        <div className="min-w-0">
                                                            {world && (
                                                                <div className="text-[11px] text-muted-foreground">
                                                                    {world}
                                                                </div>
                                                            )}
                                                            <div className="truncate font-semibold text-sm">
                                                                {guild.guildName}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="text-right shrink-0">
                                                        <div className="text-sm font-bold tabular-nums">
                                                            {t('GVG_GROUP_TOTAL_PT', [guild.point])}
                                                        </div>
                                                        <div className="text-[11px] text-muted-foreground tabular-nums">
                                                            {t('GVG_GROUP_TODAY_PT', [calcTodayPoint(guild)])}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                                                    <Castle className="h-3.5 w-3.5 shrink-0" />
                                                    <span>{t('GVG_CASTLE_LARGE', [guild.castleCountLarge])}</span>
                                                    <span>{t('GVG_CASTLE_MEDIUM', [guild.castleCountMedium])}</span>
                                                    <span>{t('GVG_CASTLE_SMALL', [guild.castleCountSmall])}</span>
                                                </div>
                                            </div>
                                        );
                                    })}
                            </div>
                        )}

                        {activeGroup && (
                            <div className="flex justify-end pt-2">
                                <Button
                                    onClick={() => {
                                        onSelectMatchingNumber(activeGroup.matchingNumber);
                                        onOpenChange(false);
                                    }}
                                >
                                    <Eye className="mr-1.5 h-4 w-4" />
                                    {t('GVG_BTN_SPECTATE')}
                                </Button>
                            </div>
                        )}
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
