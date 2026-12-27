import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
    Loader2,
    RefreshCw,
    Shield,
    Swords,
    Crown,
    Gift,
    History,
    Users,
    Globe,
    Trophy,
    Eye,
} from 'lucide-react';
import apiClient from '@/api/axios-client';
import { ortegaApi } from '@/api/ortega-client';
import {
    CastleInfo,
    CastleMemoInfo,
    GlobalGvgCastleMB,
    GlobalGvgGetGlobalGvgCastleInfoDialogDataResponse,
    GlobalGvgGetGlobalGvgSceneTransitionDataResponse,
    GlobalGvgGroupInfo,
    GlobalGvgGroupType,
    LocalGvgCastleMB,
    LocalGvgGetLocalGvgCastleInfoDialogDataResponse,
    LocalGvgGetLocalGvgSceneTransitionDataResponse,
    PartyInfoSlim,
} from '@/api/generated';
import { BASE_URL_LOCAL } from '@/lib/asset-constants';
import { CharacterIconManager } from '@/lib/asset-manager';
import { useMasterTable } from '@/hooks/useMasterData';
import { useItemName } from '@/hooks/useItemName';
import { useLocalizationStore } from '@/store/localization-store';
import { GvgGroupsDialog } from './GvgGroupsDialog';
import { GvgRankingDialog } from './GvgRankingDialog';

interface GvgMapDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    myGuildId: number;
    defaultGlobalMatchingNumber?: number;
}

type GvgMode = 'local' | 'global';
type SceneTransitionResponse =
    | LocalGvgGetLocalGvgSceneTransitionDataResponse
    | GlobalGvgGetGlobalGvgSceneTransitionDataResponse;
type CastleDetailResponse =
    | LocalGvgGetLocalGvgCastleInfoDialogDataResponse
    | GlobalGvgGetGlobalGvgCastleInfoDialogDataResponse;
type CastleMasterRow = LocalGvgCastleMB | GlobalGvgCastleMB;

interface MapSnapshotResponse {
    type: GvgMode;
    matchingNumber: number;
    castleInfos: CastleInfo[];
    activePlayerCount: number;
    castleMemoInfos: CastleMemoInfo[];
}

interface CastlePartiesResponse {
    castleId: number;
    matchingNumber: number;
    attackerParties: PartyInfoSlim[];
    receiverParties: PartyInfoSlim[];
}

const GVG_ATLAS = `${BASE_URL_LOCAL}/Atlas`;
const GVG_MAP_URL: Record<GvgMode, string> = {
    local: `${BASE_URL_LOCAL}/UI/GvG/Map/Map_0.png`,
    global: `${BASE_URL_LOCAL}/UI/GvG/Map/Map_1.png`,
};
const getCastleIconUrl = (mode: GvgMode, castleType: number) =>
    `${BASE_URL_LOCAL}/UI/GvG/Castle/Castle_${mode === 'global' ? 1 : 0}_${Math.min(2, Math.max(0, castleType))}.png`;

// 从游戏本地 bundle (GvgLocalMainViewController.prefab / PartsGvgMapView) 提取的 21 座城堡精确坐标
// Unity anchoredPosition (中心原点, Y向上, Ground=2780x2500) -> SVG (1390 + ax, 1250 - ay)
const CASTLE_POS: Record<number, { x: number; y: number }> = {
    1: { x: 1387.8, y: 1088.8 },
    2: { x: 1818.0, y: 1007.0 },
    3: { x: 1590.0, y: 1367.3 },
    4: { x: 954.6, y: 1360.9 },
    5: { x: 1057.0, y: 842.0 },
    6: { x: 1533.0, y: 703.0 },
    7: { x: 2096.0, y: 544.0 },
    8: { x: 2384.0, y: 764.0 },
    9: { x: 2273.0, y: 1174.0 },
    10: { x: 1991.0, y: 1352.0 },
    11: { x: 1729.0, y: 327.0 },
    12: { x: 1758.0, y: 1711.0 },
    13: { x: 1626.0, y: 2132.0 },
    14: { x: 1401.0, y: 1891.0 },
    15: { x: 1230.0, y: 1581.0 },
    16: { x: 988.0, y: 1963.0 },
    17: { x: 639.7, y: 1435.2 },
    18: { x: 505.0, y: 1073.0 },
    19: { x: 645.0, y: 718.0 },
    20: { x: 835.0, y: 423.0 },
    21: { x: 1239.0, y: 340.0 },
};

const FALLBACK_ADJ: Record<number, number[]> = {
    1: [2, 3, 4, 5],
    2: [1, 6, 8, 10],
    3: [1, 10, 12, 15],
    4: [1, 15, 16, 19],
    5: [1, 6, 19, 20],
    6: [2, 5, 7, 11, 21],
    7: [6, 8, 11],
    8: [2, 7, 9],
    9: [8, 10],
    10: [2, 3, 9],
    11: [6, 7],
    12: [3, 13, 14],
    13: [12, 14],
    14: [12, 13, 15, 16],
    15: [3, 4, 14, 16],
    16: [4, 14, 15, 17],
    17: [16, 18],
    18: [17, 19],
    19: [4, 5, 18],
    20: [5, 21],
    21: [6, 20],
};

// FALLBACK_ADJ kept right below

const GUILD_PALETTE = [
    '#3b82f6',
    '#f59e0b',
    '#ef4444',
    '#a855f7',
    '#06b6d4',
    '#ec4899',
    '#f97316',
    '#14b8a6',
    '#6366f1',
    '#eab308',
];

function formatHHMM(val?: number): string {
    if (!val) return '--:--';
    const h = Math.floor(val / 100);
    const m = val % 100;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function GvgMapDialog({
    open,
    onOpenChange,
    myGuildId,
    defaultGlobalMatchingNumber = 0,
}: GvgMapDialogProps) {
    const { t } = useLocalizationStore();
    const { getItemName } = useItemName();
    const { data: localCastles } = useMasterTable<LocalGvgCastleMB>('LocalGvgCastleTable');
    const { data: globalCastles } = useMasterTable<GlobalGvgCastleMB>('GlobalGvgCastleTable');

    const [mode, setMode] = useState<GvgMode>('local');
    const [groups, setGroups] = useState<GlobalGvgGroupInfo[]>([]);
    const [matchingNumber, setMatchingNumber] = useState<number>(defaultGlobalMatchingNumber);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [snapshot, setSnapshot] = useState<MapSnapshotResponse | null>(null);
    const [transition, setTransition] = useState<SceneTransitionResponse | null>(null);
    const [selectedCastleId, setSelectedCastleId] = useState<number>(1);
    const [detailLoading, setDetailLoading] = useState(false);
    const [detail, setDetail] = useState<CastleDetailResponse | null>(null);
    const [detailTab, setDetailTab] = useState<'info' | 'scout'>('info');
    const [scoutLoading, setScoutLoading] = useState(false);
    const [scoutData, setScoutData] = useState<CastlePartiesResponse | null>(null);
    const [scoutError, setScoutError] = useState<string | null>(null);
    const [groupsOpen, setGroupsOpen] = useState(false);
    const [rankingOpen, setRankingOpen] = useState(false);

    const castleMasterMap = useMemo(() => {
        const rows = mode === 'global' ? globalCastles : localCastles;
        const m = new Map<number, CastleMasterRow>();
        if (rows) {
            for (const r of rows) m.set(r.id, r);
        }
        return m;
    }, [mode, localCastles, globalCastles]);

    // 加载跨服公会战分组
    useEffect(() => {
        if (!open || mode !== 'global') return;
        let cancelled = false;
        ortegaApi.globalGvg
            .getGlobalGvgGroupAll({})
            .then((res) => {
                if (cancelled) return;
                const list = res.globalGvgGroupInfoList ?? [];
                setGroups(list);
                if (!matchingNumber && list.length > 0) {
                    setMatchingNumber(list[0].matchingNumber);
                }
            })
            .catch((err) => console.warn('Failed to load global GvG groups:', err));
        return () => {
            cancelled = true;
        };
    }, [open, mode, matchingNumber]);

    const loadMap = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const mn = mode === 'global' ? matchingNumber : 0;
            if (mode === 'global' && !mn) {
                setLoading(false);
                return;
            }
            const [mapRes, transRes] = await Promise.all([
                apiClient.get<MapSnapshotResponse>('/api/gvg/map', {
                    params: { type: mode, matchingNumber: mn },
                }),
                mode === 'global'
                    ? ortegaApi.globalGvg.getGlobalGvgSceneTransitionData({
                          globalGvgGroupId: 0,
                          matchingNumber: mn,
                      })
                    : ortegaApi.localGvg.getLocalGvgSceneTransitionData({}),
            ]);
            setSnapshot(mapRes.data);
            setTransition(transRes);
        } catch (err: unknown) {
            console.error('Failed to load GvG map:', err);
            const msg =
                (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
                t('GVG_MAP_LOAD_FAILED');
            setError(msg);
        } finally {
            setLoading(false);
        }
    }, [mode, matchingNumber, t]);

    useEffect(() => {
        if (!open) return;
        if (mode === 'global' && !matchingNumber) return;
        loadMap();
    }, [open, mode, matchingNumber, loadMap]);

    // 选中城堡详情
    useEffect(() => {
        if (!open || !selectedCastleId || !snapshot) return;
        if (mode === 'global' && !matchingNumber) return;
        let cancelled = false;
        setDetailLoading(true);
        setDetail(null);
        const promise =
            mode === 'global'
                ? ortegaApi.globalGvg.getGlobalGvgCastleInfoDialogData({
                      castleId: selectedCastleId,
                      matchingNumber,
                  })
                : ortegaApi.localGvg.getLocalGvgCastleInfoDialogData({
                      castleId: selectedCastleId,
                  });
        promise
            .then((res) => {
                if (!cancelled) setDetail(res);
            })
            .catch((err) => console.warn('Failed to load castle detail:', err))
            .finally(() => {
                if (!cancelled) setDetailLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [open, mode, matchingNumber, selectedCastleId, snapshot]);

    const getGuildName = useCallback(
        (guildId: number) => {
            if (!guildId) return t('GVG_UNOCCUPIED');
            const gDict = transition?.guildNameDict ?? {};
            const nDict = transition?.npcGuildNameDict ?? {};
            if (gDict[guildId]) return gDict[guildId];
            const npc = nDict[guildId];
            if (npc) return t(npc);
            return `NPC / #${guildId}`;
        },
        [transition, t]
    );

    const castleInfoMap = useMemo(() => {
        const m = new Map<number, CastleInfo>();
        for (const c of snapshot?.castleInfos ?? []) m.set(c.castleId, c);
        return m;
    }, [snapshot]);

    // 给每个公会分配稳定颜色，并统计据点数
    const { guildColorMap, guildStats } = useMemo(() => {
        const counts = new Map<number, { count: number; points: number }>();
        for (const c of snapshot?.castleInfos ?? []) {
            if (!c.guildId) continue;
            const prev = counts.get(c.guildId) ?? { count: 0, points: 0 };
            const pt =
                (castleMasterMap.get(c.castleId) as GlobalGvgCastleMB | undefined)?.castlePoint ??
                (c.castleId === 1 ? 4 : c.castleId <= 5 ? 2 : 1);
            counts.set(c.guildId, { count: prev.count + 1, points: prev.points + pt });
        }
        const sorted = [...counts.entries()].sort((a, b) => b[1].points - a[1].points || b[1].count - a[1].count);
        const colorMap = new Map<number, string>();
        let pi = 0;
        for (const [gid] of sorted) {
            if (gid === myGuildId) {
                colorMap.set(gid, '#10b981');
            } else {
                colorMap.set(gid, GUILD_PALETTE[pi % GUILD_PALETTE.length]);
                pi++;
            }
        }
        return { guildColorMap: colorMap, guildStats: sorted };
    }, [snapshot, castleMasterMap, myGuildId]);

    // 无向边去重
    const edges = useMemo(() => {
        const seen = new Set<string>();
        const list: Array<{ a: number; b: number }> = [];
        for (let id = 1; id <= 21; id++) {
            const adj = castleMasterMap.get(id)?.adjacentCastleIds ?? FALLBACK_ADJ[id] ?? [];
            for (const target of adj) {
                if (!CASTLE_POS[target]) continue;
                const key = id < target ? `${id}-${target}` : `${target}-${id}`;
                if (seen.has(key)) continue;
                seen.add(key);
                list.push({ a: id, b: target });
            }
        }
        return list;
    }, [castleMasterMap]);

    const getCastleName = (id: number) => {
        const mb = castleMasterMap.get(id);
        return mb?.nameKey ? t(mb.nameKey) : t('GVG_CASTLE_FALLBACK', [id]);
    };

    const loadScout = useCallback(async () => {
        if (!selectedCastleId) return;
        const mn = mode === 'global' ? matchingNumber : 0;
        if (mode === 'global' && !mn) return;
        setScoutLoading(true);
        setScoutError(null);
        try {
            const res = await apiClient.get<CastlePartiesResponse>('/api/gvg/castle-parties', {
                params: { type: mode, castleId: selectedCastleId, matchingNumber: mn },
            });
            setScoutData(res.data);
        } catch (err: unknown) {
            console.error('Failed to scout castle:', err);
            const msg =
                (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
                t('GVG_SCOUT_FETCH_FAILED');
            setScoutError(msg);
        } finally {
            setScoutLoading(false);
        }
    }, [mode, matchingNumber, selectedCastleId, t]);

    // 切换城堡时重置侦察缓存；若当前就在侦察 Tab，则自动拉取新据点的侦察情报
    useEffect(() => {
        setScoutData(null);
        setScoutError(null);
        if (open && detailTab === 'scout' && snapshot) {
            loadScout();
        }
    }, [selectedCastleId, mode, matchingNumber, detailTab, open, snapshot, loadScout]);

    const getPlayerName = useCallback(
        (playerId?: number) => {
            if (!playerId) return 'NPC';
            const dict = transition?.playerNameDict ?? {};
            return dict[playerId] ?? `#${playerId}`;
        },
        [transition]
    );

    const getFixedRewards = useCallback(
        (mb?: CastleMasterRow) => {
            if (!mb) return [];
            if ('localGvgFixedRewards' in mb) return mb.localGvgFixedRewards ?? [];
            const gType = groups.find((g) => g.matchingNumber === matchingNumber)?.globalGvgGroupType;
            if (gType === GlobalGvgGroupType.Golden) return mb.globalGvgFixedRewards?.upperClass ?? [];
            if (gType === GlobalGvgGroupType.Silver) return mb.globalGvgFixedRewards?.mediumClass ?? [];
            return mb.globalGvgFixedRewards?.lowerClass ?? mb.globalGvgFixedRewards?.upperClass ?? [];
        },
        [groups, matchingNumber]
    );

    const selectedInfo = castleInfoMap.get(selectedCastleId);
    const selectedMb = castleMasterMap.get(selectedCastleId);
    const fixedRewards = getFixedRewards(selectedMb);

    return (
        <>
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[1160px] max-h-[90vh] flex flex-col">
                <DialogHeader className="shrink-0">
                    <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
                        <div className="flex items-center gap-3">
                            <DialogTitle>{t('GVG_MAP_TITLE')}</DialogTitle>
                            <Tabs value={mode} onValueChange={(v) => setMode(v as GvgMode)}>
                                <TabsList className="h-8">
                                    <TabsTrigger value="local" className="text-xs px-3 py-1">
                                        {t('GVG_MODE_LOCAL')}
                                    </TabsTrigger>
                                    <TabsTrigger value="global" className="text-xs px-3 py-1">
                                        {t('GVG_MODE_GLOBAL')}
                                    </TabsTrigger>
                                </TabsList>
                            </Tabs>
                        </div>

                        <div className="flex items-center gap-2">
                            {mode === 'global' && (
                                <>
                                    <Button size="sm" variant="outline" onClick={() => setGroupsOpen(true)}>
                                        <Globe className="mr-1 h-3.5 w-3.5" />
                                        {t('GVG_BTN_GROUPS')}
                                    </Button>
                                    <Button size="sm" variant="outline" onClick={() => setRankingOpen(true)}>
                                        <Trophy className="mr-1 h-3.5 w-3.5" />
                                        {t('GVG_BTN_RANKING')}
                                    </Button>
                                </>
                            )}
                            {snapshot && (
                                <Badge variant="outline" className="gap-1 text-xs">
                                    <Users className="h-3 w-3" />
                                    {t('GVG_ONLINE_COUNT', [snapshot.activePlayerCount])}
                                </Badge>
                            )}
                            <Button size="sm" variant="outline" onClick={loadMap} disabled={loading}>
                                <RefreshCw className={`mr-1 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                                {t('GVG_BTN_REFRESH')}
                            </Button>
                        </div>
                    </div>
                </DialogHeader>

                {error ? (
                    <div className="py-12 text-center text-sm text-destructive">{error}</div>
                ) : loading && !snapshot ? (
                    <div className="flex items-center justify-center py-20">
                        <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
                    </div>
                ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4 min-h-0 flex-1 overflow-hidden">
                        {/* 左侧：SVG 地图 + 势力图例 */}
                        <div className="flex min-h-0 flex-col gap-3 overflow-hidden">
                            <div className="relative flex-1 min-h-[380px] overflow-hidden rounded-lg border bg-slate-900">
                                <svg
                                    viewBox="0 0 2780 2500"
                                    className="h-full w-full select-none"
                                    preserveAspectRatio="xMidYMid meet"
                                >
                                    {/* 官方公会战地图底图 */}
                                    <image
                                        href={GVG_MAP_URL[mode]}
                                        x={0}
                                        y={0}
                                        width={2780}
                                        height={2500}
                                    />

                                    {/* 连线 */}
                                    {edges.map(({ a, b }) => {
                                        const pa = CASTLE_POS[a];
                                        const pb = CASTLE_POS[b];
                                        const isSelectedEdge = a === selectedCastleId || b === selectedCastleId;
                                        return (
                                            <line
                                                key={`${a}-${b}`}
                                                x1={pa.x}
                                                y1={pa.y}
                                                x2={pb.x}
                                                y2={pb.y}
                                                stroke={isSelectedEdge ? '#fbbf24' : '#f8fafc'}
                                                strokeWidth={isSelectedEdge ? 12 : 7}
                                                strokeOpacity={isSelectedEdge ? 0.95 : 0.72}
                                                strokeDasharray={isSelectedEdge ? undefined : '16 12'}
                                            />
                                        );
                                    })}

                                    {/* 21座城堡（使用 OneDrive/alist 官方 Castle_x_y.png 素材） */}
                                    {Object.entries(CASTLE_POS).map(([idStr, pos]) => {
                                        const id = Number(idStr);
                                        const info = castleInfoMap.get(id);
                                        const mb = castleMasterMap.get(id);
                                        const memo = snapshot?.castleMemoInfos?.find((m) => m.castleId === id);
                                        const cType = mb?.castleType ?? (id === 1 ? 2 : id <= 5 ? 1 : 0);
                                        const size = cType === 2 ? 190 : cType === 1 ? 150 : 120;
                                        const ringR = cType === 2 ? 105 : cType === 1 ? 82 : 66;
                                        const fill = info?.guildId ? (guildColorMap.get(info.guildId) ?? '#64748b') : '#334155';
                                        const isSelected = id === selectedCastleId;
                                        const isFighting = !!info && info.attackerGuildId > 0;
                                        const markerIdx =
                                            memo?.gvgCastleMemoMarkType && memo.gvgCastleMemoMarkType >= 1 && memo.gvgCastleMemoMarkType <= 6
                                                ? memo.gvgCastleMemoMarkType
                                                : 0;
                                        return (
                                            <g
                                                key={id}
                                                className="cursor-pointer"
                                                onClick={() => setSelectedCastleId(id)}
                                            >
                                                {/* 阵营光环底色 */}
                                                <circle
                                                    cx={pos.x}
                                                    cy={pos.y}
                                                    r={ringR}
                                                    fill={fill}
                                                    fillOpacity={0.38}
                                                    stroke={isSelected ? '#fde047' : fill}
                                                    strokeWidth={isSelected ? 12 : 7}
                                                />
                                                {isFighting && (
                                                    <circle
                                                        cx={pos.x}
                                                        cy={pos.y}
                                                        r={ringR + 18}
                                                        fill="none"
                                                        stroke="#ef4444"
                                                        strokeWidth={8}
                                                        strokeDasharray="16 10"
                                                    />
                                                )}
                                                {/* 官方城堡图标 */}
                                                <image
                                                    href={getCastleIconUrl(mode, cType)}
                                                    x={pos.x - size / 2}
                                                    y={pos.y - size / 2 - 4}
                                                    width={size}
                                                    height={size}
                                                />
                                                {/* 交战 VS 图标 */}
                                                {isFighting && (
                                                    <image
                                                        href={`${GVG_ATLAS}/icon_gvg_vs.png`}
                                                        x={pos.x - 42}
                                                        y={pos.y - ringR - 58}
                                                        width={84}
                                                        height={64}
                                                    />
                                                )}
                                                {/* 据点标记图标 */}
                                                {markerIdx > 0 && (
                                                    <image
                                                        href={`${GVG_ATLAS}/icon_gvg_marker_${markerIdx}.png`}
                                                        x={pos.x + ringR - 30}
                                                        y={pos.y - ringR - 34}
                                                        width={64}
                                                        height={64}
                                                    />
                                                )}
                                                {/* 编号徽章 */}
                                                <circle
                                                    cx={pos.x - ringR + 18}
                                                    cy={pos.y - ringR + 18}
                                                    r={26}
                                                    fill={fill}
                                                    stroke="#ffffff"
                                                    strokeWidth={4}
                                                />
                                                <text
                                                    x={pos.x - ringR + 18}
                                                    y={pos.y - ringR + 28}
                                                    textAnchor="middle"
                                                    fill="#ffffff"
                                                    fontSize={28}
                                                    fontWeight="bold"
                                                >
                                                    {id}
                                                </text>
                                                {/* 名称与攻守人数 */}
                                                <text
                                                    x={pos.x}
                                                    y={pos.y + ringR + 38}
                                                    textAnchor="middle"
                                                    fill="#ffffff"
                                                    fontSize={34}
                                                    fontWeight="700"
                                                    style={{ paintOrder: 'stroke', stroke: '#0f172a', strokeWidth: 9 }}
                                                >
                                                    {getCastleName(id)}
                                                </text>
                                                <text
                                                    x={pos.x}
                                                    y={pos.y + ringR + 74}
                                                    textAnchor="middle"
                                                    fill="#e2e8f0"
                                                    fontSize={28}
                                                    style={{ paintOrder: 'stroke', stroke: '#0f172a', strokeWidth: 8 }}
                                                >
                                                    {info ? t('GVG_MAP_COUNTS', [info.defensePartyCount, info.attackPartyCount]) : '-'}
                                                </text>
                                            </g>
                                        );
                                    })}
                                </svg>
                            </div>

                            {/* 势力统计图例 */}
                            <div className="flex flex-wrap gap-2 shrink-0 max-h-[84px] overflow-y-auto">
                                {guildStats.map(([gid, st]) => (
                                    <div
                                        key={gid}
                                        className="flex items-center gap-1.5 rounded-md border bg-card px-2.5 py-1 text-xs"
                                    >
                                        <span
                                            className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                                            style={{ backgroundColor: guildColorMap.get(gid) ?? '#64748b' }}
                                        />
                                        <span className="font-medium max-w-[140px] truncate">{getGuildName(gid)}</span>
                                        <span className="text-muted-foreground tabular-nums">
                                            {t('GVG_CASTLE_COUNT', [st.count])}{mode === 'global' ? ` · ${st.points}pt` : ''}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* 右侧：选中城堡详情 & 侦察 */}
                        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-lg border bg-card p-4">
                            <div className="space-y-2 border-b pb-2.5">
                                <div className="flex items-center gap-2.5">
                                    <img
                                        src={getCastleIconUrl(mode, selectedMb?.castleType ?? (selectedCastleId === 1 ? 2 : selectedCastleId <= 5 ? 1 : 0))}
                                        alt=""
                                        className="h-12 w-12 shrink-0 object-contain"
                                    />
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center justify-between gap-2">
                                            <h3 className="truncate font-semibold text-base">
                                                {selectedCastleId}. {getCastleName(selectedCastleId)}
                                            </h3>
                                            {(selectedMb as GlobalGvgCastleMB | undefined)?.castlePoint ? (
                                                <Badge variant="secondary" className="shrink-0">
                                                    {(selectedMb as GlobalGvgCastleMB).castlePoint} pt
                                                </Badge>
                                            ) : null}
                                        </div>
                                        <div className="text-xs text-muted-foreground">
                                            {t('GVG_OCCUPIED_BY', [selectedInfo ? getGuildName(selectedInfo.guildId) : '-'])}
                                        </div>
                                        {selectedInfo && selectedInfo.attackerGuildId > 0 && (
                                            <div className="text-xs text-red-500 font-medium">
                                                {t('GVG_FIGHTING_WITH', [getGuildName(selectedInfo.attackerGuildId)])}
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                                    <div className="flex items-center gap-3">
                                        <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                            <Shield className="h-3.5 w-3.5" />
                                            {t('GVG_DEFENSE_COUNT', [selectedInfo?.defensePartyCount ?? 0])}
                                        </span>
                                        <span className="flex items-center gap-1 text-rose-600 dark:text-rose-400">
                                            <Swords className="h-3.5 w-3.5" />
                                            {t('GVG_ATTACK_COUNT', [selectedInfo?.attackPartyCount ?? 0])}
                                        </span>
                                    </div>
                                </div>
                                <Tabs
                                    value={detailTab}
                                    onValueChange={(v) => setDetailTab(v as 'info' | 'scout')}
                                >
                                    <TabsList className="h-8 w-full">
                                        <TabsTrigger value="info" className="flex-1 text-xs py-1">
                                            {t('GVG_TAB_INFO')}
                                        </TabsTrigger>
                                        <TabsTrigger value="scout" className="flex-1 text-xs py-1 gap-1">
                                            <Eye className="h-3 w-3" />
                                            {t('GVG_TAB_SCOUT')}
                                        </TabsTrigger>
                                    </TabsList>
                                </Tabs>
                            </div>

                            {detailTab === 'scout' ? (
                                scoutLoading ? (
                                    <div className="flex justify-center py-8">
                                        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                                    </div>
                                ) : scoutError ? (
                                    <div className="space-y-2 py-6 text-center">
                                        <div className="text-xs text-destructive">{scoutError}</div>
                                        <Button size="sm" variant="outline" onClick={loadScout}>{t('GVG_BTN_RETRY')}</Button>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                                            <span>
                                                {t('GVG_SCOUT_TOTAL', [(scoutData?.receiverParties.length ?? 0) + (scoutData?.attackerParties.length ?? 0)])}
                                            </span>
                                            <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={loadScout}>
                                                <RefreshCw className="mr-1 h-3 w-3" />
                                                {t('GVG_BTN_REFRESH')}
                                            </Button>
                                        </div>
                                        {(['receiver', 'attacker'] as const).map((side) => {
                                            const list = side === 'receiver' ? (scoutData?.receiverParties ?? []) : (scoutData?.attackerParties ?? []);
                                            if (list.length === 0) return null;
                                            return (
                                                <div key={side} className="space-y-1.5">
                                                    <div className="text-xs font-medium text-muted-foreground">
                                                        {side === 'receiver'
                                                            ? t('GVG_SCOUT_DEFENDERS', [list.length])
                                                            : t('GVG_SCOUT_ATTACKERS', [list.length])}
                                                    </div>
                                                    {list.map((p, idx) => (
                                                        <div key={`${side}-${p.ownerPlayerId}-${idx}`} className="rounded-md border p-2 space-y-1.5 text-xs">
                                                            <div className="flex items-center justify-between gap-2">
                                                                <span className="truncate font-medium">
                                                                    {idx + 1}. {getPlayerName(p.ownerPlayerId)}
                                                                    {p.ownerPlayerRank ? <span className="ml-1 text-muted-foreground">Lv.{p.ownerPlayerRank}</span> : null}
                                                                </span>
                                                                <span className="shrink-0 font-semibold tabular-nums">
                                                                    {p.battlePower.toLocaleString()}
                                                                </span>
                                                            </div>
                                                            <div className="flex flex-wrap gap-1">
                                                                {(p.userGvgCharacterInfoSlimList ?? []).map((ch, ci) => (
                                                                    <div key={`${ch.characterId}-${ci}`} className="relative h-9 w-9 overflow-hidden rounded border bg-muted">
                                                                        <img
                                                                            src={CharacterIconManager.getAvatarUrl(ch.characterId)}
                                                                            alt=""
                                                                            className="h-full w-full object-cover"
                                                                        />
                                                                        <span className="absolute bottom-0 inset-x-0 bg-black/65 text-center text-[9px] leading-tight text-white">
                                                                            Lv.{ch.level}
                                                                        </span>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            );
                                        })}
                                        {(scoutData?.receiverParties.length ?? 0) + (scoutData?.attackerParties.length ?? 0) === 0 && (
                                            <div className="py-6 text-center text-xs text-muted-foreground">{t('GVG_SCOUT_EMPTY')}</div>
                                        )}
                                    </div>
                                )
                            ) : detailLoading ? (
                                <div className="flex justify-center py-8">
                                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                                </div>
                            ) : (
                                <>
                                    {/* 奖励（固定 + 抽奖） */}
                                    {(fixedRewards.length > 0 || (detail?.castleLotteryRewardItemList?.length ?? 0) > 0) && (
                                        <div className="space-y-1.5">
                                            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                                                <Gift className="h-3.5 w-3.5" />
                                                <span>{t('GVG_REWARDS')}</span>
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                                {fixedRewards.map((it, idx) => (
                                                    <Badge key={`fix-${idx}`} variant="outline" className="text-[11px] font-normal">
                                                        {t('GVG_REWARD_FIXED', [`${getItemName(it.itemType, it.itemId)} ×${it.itemCount.toLocaleString()}`])}
                                                    </Badge>
                                                ))}
                                                {(detail?.castleLotteryRewardItemList ?? []).map((it, idx) => (
                                                    <Badge key={`lot-${idx}`} variant="secondary" className="text-[11px] font-normal">
                                                        {getItemName(it.itemType, it.itemId)} ×{it.itemCount.toLocaleString()}
                                                    </Badge>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* 前线连胜记录 */}
                                    {(detail?.beforeAttackerParty || detail?.beforeReceiverParty) && (
                                        <div className="space-y-1.5">
                                            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                                                <Crown className="h-3.5 w-3.5 text-amber-500" />
                                                <span>{t('GVG_REP_PARTIES')}</span>
                                            </div>
                                            {detail.beforeReceiverParty && (
                                                <div className="rounded-md border px-2.5 py-1.5 text-xs">
                                                    <div className="font-medium">
                                                        {t('GVG_SIDE_DEFENDER', [detail.beforeReceiverParty.playerName, detail.beforeReceiverParty.guildName])}
                                                    </div>
                                                    <div className="text-muted-foreground">
                                                        {t('GVG_STREAK', [detail.beforeReceiverParty.continueCount ?? 0])}
                                                    </div>
                                                </div>
                                            )}
                                            {detail.beforeAttackerParty && (
                                                <div className="rounded-md border px-2.5 py-1.5 text-xs">
                                                    <div className="font-medium">
                                                        {t('GVG_SIDE_ATTACKER', [detail.beforeAttackerParty.playerName, detail.beforeAttackerParty.guildName])}
                                                    </div>
                                                    <div className="text-muted-foreground">
                                                        {t('GVG_STREAK', [detail.beforeAttackerParty.continueCount ?? 0])}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* 战斗历史 */}
                                    <div className="space-y-1.5">
                                        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                                            <History className="h-3.5 w-3.5" />
                                            <span>{t('GVG_BATTLE_HISTORY', [detail?.castleBattleHistoryInfos?.length ?? 0])}</span>
                                        </div>
                                        {detail?.castleBattleHistoryInfos?.length ? (
                                            <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
                                                {detail.castleBattleHistoryInfos.slice(0, 30).map((h, i) => {
                                                    const atkWin = h.winGroupType === 0;
                                                    return (
                                                        <div key={h.battleToken || i} className="rounded-md border px-2.5 py-1.5 text-[11px] space-y-0.5">
                                                            <div className="flex items-center justify-between text-muted-foreground">
                                                                <span className="tabular-nums">{formatHHMM(h.localHoursAndMinutes)}</span>
                                                                <Badge variant="outline" className="h-4 px-1 text-[10px]">
                                                                    {atkWin ? t('GVG_ATTACKER_WIN') : t('GVG_DEFENDER_WIN')}
                                                                </Badge>
                                                            </div>
                                                            <div className="truncate">
                                                                {h.attackerParty?.ownerPlayerName}（{h.attackerParty?.ownerPlayerGuildName}）
                                                                {' vs '}
                                                                {h.receiverParty?.ownerPlayerName}（{h.receiverParty?.ownerPlayerGuildName}）
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        ) : (
                                            <div className="text-xs text-muted-foreground">{t('GVG_HISTORY_EMPTY')}</div>
                                        )}
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>

        <GvgGroupsDialog
            open={groupsOpen}
            onOpenChange={setGroupsOpen}
            groups={groups}
            currentMatchingNumber={matchingNumber}
            onSelectMatchingNumber={(mn) => setMatchingNumber(mn)}
        />

        <GvgRankingDialog
            open={rankingOpen}
            onOpenChange={setRankingOpen}
        />
        </>
    );
}
