import apiClient from './axios-client';
import type { UserCharacterInfo } from './generated/userCharacterInfo';

export interface AutopilotStep {
    key: string;
    name: string;
}

export interface AutopilotStepOptions {
    autoUseItems: { maxIterations: number };
    autoPullGacha: { useTickets: boolean; spendFreeDiamonds: boolean; diamondReserve: number; minPickupTier: number; surplusAbove: number; maxDraws: number };
    smartRankUp: { allowElementFodder: boolean; maxRankUps: number };
    autoBuildTeam: { decks: string[] };
    autoFillLevelLink: { allowEvict: boolean; maxEvictions: number };
    autoLevelUp: { useRewardTickets: boolean; maxTickets: number; goldReserve: number };
    autoEquipBest: { minPowerGainPercent: number };
    autoReinforceTeam: { maxActions: number; goldReserve: number };
    autoInheritance: { kinds: string[] };
    autoSphere: { combine: boolean; unlockSlots: boolean; socket: boolean; composeGoldReserve: number; maxComposeLevel: number };
    autoClimbQuest: { maxFights: number; maxLosses: number; fightDelayMs: number; targetQuestId: number; uploadClears: boolean };
    autoClimbTower: { towerTypes: string[]; maxFights: number; maxLosses: number; fightDelayMs: number; elementDailyLimit: number; targetFloor: number };
}

export interface AutopilotConfig {
    enabled: boolean;
    cron: string;
    steps: string[];
    gachaSpendDiamonds: boolean;
    gachaDiamondReserve: number;
    gachaMinPickupTier: number;
    rankUpWithFodder: boolean;
    useRewardTickets: boolean;
    uploadClears: boolean;
    gachaSurplusAbove: number;
    customOrder: boolean;
    templateId?: string | null;
    templateVersion?: number | null;
    repeatAfterClimb?: string[] | null;
    version?: number;
    stepOptions?: AutopilotStepOptions;
}

export interface AutopilotTemplate {
    id: string;
    risk: 'safe' | 'balanced' | 'risky' | string;
    nameKey: string;
    descriptionKey: string;
    steps: string[];
    defaultCron: string;
    gachaSpendDiamonds: boolean;
    gachaDiamondReserve: number;
    gachaMinPickupTier: number;
    gachaSurplusAbove: number;
    rankUpWithFodder: boolean;
    useRewardTickets: boolean;
    uploadClears: boolean;
    repeatAfterClimb: string[] | null;
}

export interface TemplateParamChange {
    stepKey: string;
    paramKey: string;
    oldValue: string;
    newValue: string;
}

export interface AutopilotTemplatePreview {
    templateId: string;
    stepsAdded: string[];
    stepsRemoved: string[];
    parameterChanges: TemplateParamChange[];
}

export type GrowthKind = 'Level' | 'LevelLink' | 'Equip' | 'Reinforce' | 'Quest' | 'Tower' | 'RankUp' | 'Gacha' | 'Team' | 'Friend' | 'Reward' | 'Info';

export interface GrowthEvent {
    id: number;
    time: string;
    kind: GrowthKind;
    text: string;
}

export interface ProgressSnapshot {
    time: string;
    questId: number;
    questName: string;
    linkLevel: number;
    playerRank: number;
    gold: number;
    diamonds: number;
    power: number;
    towers: Record<string, number>;
}

export interface TierRow {
    characterId: number;
    guid: string;
    rarityFlags: number;
    name: string;
    tier: string | null;
    overridden: boolean;
    role: string | null;
    notes: string | null;
    rarity: string;
    element: string;
    level: number;
    linked: boolean;
    inTeam: boolean;
    recommended: boolean;
}

export interface BannerAdvice {
    gachaCaseId: number;
    name: string;
    pickupCharacterId: number;
    pickupTier: string | null;
    diamondButtonId: number | null;
    diamondCost: number;
    ticketButtonId: number | null;
    verdict: string;
    worth: boolean;
    ticketName: string | null;
    ticketsOwned: number;
    ticketCost: number;
    freeDiamonds: number;
}

export interface OverviewStats {
    questId: number;
    questName: string;
    linkLevel: number;
    tower: number;
    rank: number;
    power: number;
    gold: number;
    diamonds: number;
}

export interface AutopilotOverview {
    enabled: boolean;
    nextRun: string | null;
    now: OverviewStats;
    dayAgo: OverviewStats | null;
    team: { characterId: number; guid: string; rarityFlags: number; name: string; tier: string | null; rarity: string; level: number; gear: number; avgReinforce: number }[];
    blockedReason?: string | null;
}

/** CharacterIcon 只用到 characterId / guid / level / rarityFlags */
export const toCharacterInfo = (c: { characterId: number; guid: string; rarityFlags: number; level: number }) =>
    ({ characterId: c.characterId, guid: c.guid, level: c.level, rarityFlags: c.rarityFlags, subLevel: 0, exp: 0, playerId: 0, isLocked: false }) as unknown as UserCharacterInfo;

export interface TamamoCharacter { characterId: number; name: string; rarityFlags: number; tier: string | null; owned: boolean }
export interface TamamoTeam { characters: TamamoCharacter[]; clears: number; minPower: number }
export interface TamamoStageTeams { stage: string; dataStage: string | null; stuck: number; teams: TamamoTeam[]; lowest: TamamoTeam | null; link: string;
    usageStage: string | null; usage: { character: TamamoCharacter; count: number }[] | null }

export interface TeamPlanItem {
    itemType: number;
    itemId: number;
    name: string;
    required: number;
    owned: number;
    enough: boolean;
}

export interface TeamPlanMember {
    guid: string;
    characterId: number;
    name: string;
    tier: string | null;
    rarityFlags: number;
    level: number;
    currentPower: number;
    plannedPower: number;
    equipmentChanges: number;
    addedSpheres: number;
}

export interface TeamPlanEquipmentChange {
    characterGuid: string;
    characterId: number;
    characterName: string;
    slotType: number;
    currentEquipmentGuid: string | null;
    currentEquipmentId: number;
    currentEquipmentName: string | null;
    newEquipmentGuid: string | null;
    newEquipmentId: number;
    newEquipmentName: string;
    isInherit: boolean;
    gain: number;
}

export interface TeamPlanSphereChange {
    equipmentGuid: string;
    characterId: number;
    characterName: string;
    equipmentId: number;
    equipmentName: string;
    sphereId1: number;
    sphereId2: number;
    sphereId3: number;
    sphereId4: number;
    addedSpheres: string[];
}

export interface TeamPlanUpgrade {
    kind: 'Reinforce' | 'UnlockSphereSlot' | 'MissingMaterials' | string;
    characterName: string;
    targetName: string;
    description: string;
    items: TeamPlanItem[];
    affordable: boolean;
}

export interface TeamPlan {
    team: TeamPlanMember[];
    equipmentChanges: TeamPlanEquipmentChange[];
    sphereChanges: TeamPlanSphereChange[];
    upgrades: TeamPlanUpgrade[];
    currentPower: number;
    plannedPower: number;
    powerDelta: number;
    notes: string[];
}

export interface ApplyTeamPlanResult {
    success: boolean;
    applied: string[];
    errors: string[];
}

export const TIERS = ['SS', 'S', 'A', 'B', 'C'] as const;

/**
 * Autopilot: 自动成长/推图/抽卡 + 成长记录 + 强度表
 */
export const autopilotApi = {
    getSteps: async () => (await apiClient.get<AutopilotStep[]>('/api/autopilot/steps')).data,
    getConfig: async (userId: number) => (await apiClient.get<AutopilotConfig>(`/api/autopilot/${userId}/config`)).data,
    saveConfig: async (userId: number, config: AutopilotConfig) =>
        (await apiClient.post<AutopilotConfig>(`/api/autopilot/${userId}/config`, config)).data,
    getTemplates: async () => (await apiClient.get<AutopilotTemplate[]>('/api/autopilot/templates')).data,
    previewTemplate: async (userId: number, templateId: string) =>
        (await apiClient.get<AutopilotTemplatePreview>(`/api/autopilot/${userId}/templates/${encodeURIComponent(templateId)}/preview`)).data,
    applyTemplate: async (userId: number, templateId: string) =>
        (await apiClient.post<AutopilotConfig>(`/api/autopilot/${userId}/templates/${encodeURIComponent(templateId)}`)).data,
    run: async (userId: number, step?: string, force = false) => {
        await apiClient.post(`/api/autopilot/${userId}/run`, null, {
            params: {
                ...(step ? { step } : {}),
                ...(force ? { force: true } : {}),
            },
        });
    },
    stop: async (userId: number) =>
        (await apiClient.post<{ stopped: boolean }>(`/api/autopilot/${userId}/stop`)).data,
    getOverview: async (userId: number) => (await apiClient.get<AutopilotOverview>(`/api/autopilot/${userId}/overview`)).data,
    getEvents: async (userId: number, limit = 200) =>
        (await apiClient.get<GrowthEvent[]>(`/api/autopilot/${userId}/events`, { params: { limit } })).data,
    getSnapshots: async (userId: number, days = 30) =>
        (await apiClient.get<ProgressSnapshot[]>(`/api/autopilot/${userId}/snapshots`, { params: { days } })).data,
    getTamamoKey: async (userId: number) => (await apiClient.get<{ hasKey: boolean; ownKey: boolean }>(`/api/autopilot/${userId}/tamamo-key`)).data,
    // 空字符串 = 删掉自己的 key
    setTamamoKey: async (userId: number, key: string) => {
        await apiClient.put(`/api/autopilot/${userId}/tamamo-key`, JSON.stringify(key), { headers: { 'Content-Type': 'application/json' } });
    },
    // 204 = 没配 Tamamo key
    getTamamo: async (userId: number, refresh = false) =>
        (await apiClient.get<TamamoStageTeams | ''>(`/api/autopilot/${userId}/tamamo`, { params: refresh ? { refresh } : undefined })).data || null,
    getTiers: async (userId: number) => (await apiClient.get<TierRow[]>(`/api/autopilot/${userId}/tiers`)).data,
    setTier: async (characterId: number, tier: string | null) => {
        await apiClient.put(`/api/autopilot/tiers/${characterId}`, JSON.stringify(tier ?? ''), {
            headers: { 'Content-Type': 'application/json' }
        });
    },
    getBanners: async (userId: number) => (await apiClient.get<BannerAdvice[]>(`/api/autopilot/${userId}/banners`)).data,
    draw: async (userId: number, buttonId: number, name: string) => {
        await apiClient.post(`/api/autopilot/${userId}/banners/draw`, { buttonId, name });
    },
    getTeamPlan: async (userId: number, deckUseContentType?: number) =>
        (await apiClient.get<TeamPlan>(`/api/autopilot/${userId}/team-plan`, {
            params: deckUseContentType !== undefined ? { deckUseContentType } : undefined,
        })).data,
    applyTeamPlan: async (
        userId: number,
        request: { deckUseContentType: number; applyTeam: boolean; applyEquipment: boolean; applySpheres: boolean }
    ) => (await apiClient.post<ApplyTeamPlanResult>(`/api/autopilot/${userId}/team-plan/apply`, request)).data,
};
