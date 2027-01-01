import type { AutopilotStepOptions } from '@/api/autopilot-service';

export const DEFAULT_STEP_OPTIONS: AutopilotStepOptions = {
    autoUseItems: {
        maxIterations: 20,
    },
    autoPullGacha: {
        useTickets: true,
        spendFreeDiamonds: false,
        diamondReserve: 3000,
        minPickupTier: 4,
        surplusAbove: 0,
        maxDraws: 20,
    },
    smartRankUp: { allowElementFodder: true, maxRankUps: 40 },
    autoBuildTeam: { decks: ['Boss', 'Auto', 'Infinite'] },
    autoFillLevelLink: { allowEvict: true, maxEvictions: 0 },
    autoLevelUp: { useRewardTickets: false, maxTickets: 50, goldReserve: 0 },
    autoEquipBest: { minPowerGainPercent: 0 },
    autoReinforceTeam: { maxActions: 0, goldReserve: 0 },
    autoInheritance: { kinds: ['Legend', 'Matchless'] },
    autoSphere: { combine: true, unlockSlots: true, socket: true, composeGoldReserve: 1_000_000, maxComposeLevel: 5 },
    autoClimbQuest: { maxFights: 60, maxLosses: 3, fightDelayMs: 1500, targetQuestId: 0, uploadClears: true },
    autoClimbTower: { towerTypes: ['Infinite', 'Blue', 'Red', 'Green', 'Yellow'], maxFights: 60, maxLosses: 3, fightDelayMs: 1500, elementDailyLimit: 10, targetFloor: 0 },
};

export const STEP_OPTION_KEYS: Record<string, keyof AutopilotStepOptions> = {
    AutoUseItems: 'autoUseItems',
    AutoPullGacha: 'autoPullGacha',
    SmartRankUp: 'smartRankUp',
    AutoBuildTeam: 'autoBuildTeam',
    AutoFillLevelLink: 'autoFillLevelLink',
    AutoLevelUp: 'autoLevelUp',
    AutoEquipBest: 'autoEquipBest',
    AutoReinforceTeam: 'autoReinforceTeam',
    AutoInheritance: 'autoInheritance',
    AutoSphere: 'autoSphere',
    AutoClimbQuest: 'autoClimbQuest',
    AutoClimbTower: 'autoClimbTower',
};

export function optionKeyForStep(stepKey: string): keyof AutopilotStepOptions | null {
    return STEP_OPTION_KEYS[stepKey] ?? null;
}

export function cloneStepOptions(options: AutopilotStepOptions): AutopilotStepOptions {
    return JSON.parse(JSON.stringify(options)) as AutopilotStepOptions;
}

export const ALL_ITEM_TYPES = [
    'DiamondBag', 'MysteryRune', 'WitchLetterR', 'WitchLetterSr', 'WitchShard',
    'Pot', 'Amphora', 'SealedChest', 'WitchLetterGift', 'ChestOfChance',
];
export const BUILD_DECKS = ['Boss', 'Auto', 'Infinite'];
export const TOWER_TYPES = ['Infinite', 'Blue', 'Red', 'Green', 'Yellow'];
export const INHERITANCE_KINDS = ['Legend', 'Matchless'];
