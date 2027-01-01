import { DeckUseContentType } from '@/api/generated/deckUseContentType';
import { ElementType } from '@/api/generated/elementType';

export type DeckGroupId = 'main' | 'tower' | 'arena' | 'other';

export interface DeckGroup {
    id: DeckGroupId;
    labelKey: string;
}

export interface DeckTypeOption {
    type: DeckUseContentType;
    group: DeckGroupId;
    /** 游戏原生文本 Key，多个片段会用 " · " 拼接 */
    labelKeys: string[];
    usesFriendBattleLockEquipment?: boolean;
    /** 属性塔只允许指定属性角色 */
    requiredElement?: ElementType;
}

export const DECK_GROUPS: DeckGroup[] = [
    { id: 'main', labelKey: 'TF_GROUP_MAIN' },
    { id: 'tower', labelKey: 'TF_GROUP_TOWER' },
    { id: 'arena', labelKey: 'TF_GROUP_ARENA' },
    { id: 'other', labelKey: 'TF_GROUP_OTHER' },
];

export const DECK_TYPE_OPTIONS: DeckTypeOption[] = [
    { type: DeckUseContentType.Boss, group: 'main', labelKeys: ['[CommonHeaderAutoBattleLabel]'] },
    { type: DeckUseContentType.Auto, group: 'main', labelKeys: ['[DialogPlayerInformationAutoBattleFormationLabel]'] },

    { type: DeckUseContentType.Infinite, group: 'tower', labelKeys: ['[TowerTypeInfinite]'] },
    { type: DeckUseContentType.BlueTower, group: 'tower', labelKeys: ['[TowerTypeBlue]'], requiredElement: ElementType.Blue },
    { type: DeckUseContentType.RedTower, group: 'tower', labelKeys: ['[TowerTypeRed]'], requiredElement: ElementType.Red },
    { type: DeckUseContentType.GreenTower, group: 'tower', labelKeys: ['[TowerTypeGreen]'], requiredElement: ElementType.Green },
    { type: DeckUseContentType.YellowTower, group: 'tower', labelKeys: ['[TowerTypeYellow]'], requiredElement: ElementType.Yellow },

    {
        type: DeckUseContentType.BattleLeagueOffense,
        group: 'arena',
        labelKeys: ['[CommonHeaderLocalPvpLabel]', '[DialogPlayerInformationOffenseFormationLabel]'],
    },
    {
        type: DeckUseContentType.BattleLeagueDefense,
        group: 'arena',
        labelKeys: ['[CommonHeaderLocalPvpLabel]', '[DialogPlayerInformationDefenseFormationLabel]'],
    },
    {
        type: DeckUseContentType.LegendLeagueOffense,
        group: 'arena',
        labelKeys: ['[CommonHeaderGlobalPvpLabel]', '[DialogPlayerInformationOffenseFormationLabel]'],
    },
    {
        type: DeckUseContentType.LegendLeagueDefense,
        group: 'arena',
        labelKeys: ['[CommonHeaderGlobalPvpLabel]', '[DialogPlayerInformationDefenseFormationLabel]'],
    },

    { type: DeckUseContentType.LocalRaid, group: 'other', labelKeys: ['[CommonHeaderLocalRaidLabel]'] },
    { type: DeckUseContentType.DungeonBattle, group: 'other', labelKeys: ['[CommonHeaderDungeonBattleLabel]'] },
    { type: DeckUseContentType.GuildHunt, group: 'other', labelKeys: ['[CommonHeaderGuildRaidLabel]'] },
    {
        type: DeckUseContentType.FriendBattleOffense,
        group: 'other',
        labelKeys: ['[PlayerInformationFriendBattleLabel]', '[DialogPlayerInformationOffenseFormationLabel]'],
        usesFriendBattleLockEquipment: true,
    },
    {
        type: DeckUseContentType.FriendBattleDefense,
        group: 'other',
        labelKeys: ['[PlayerInformationFriendBattleLabel]', '[DialogPlayerInformationDefenseFormationLabel]'],
        usesFriendBattleLockEquipment: true,
    },
    { type: DeckUseContentType.RentalRaid, group: 'other', labelKeys: ['[RentalRaidTitle]'] },
];

export const DECK_TYPE_OPTION_MAP = new Map(DECK_TYPE_OPTIONS.map((option) => [option.type, option]));

export const getDeckLabel = (option: DeckTypeOption, t: (key: string) => string): string =>
    option.labelKeys.map((key) => t(key)).join(' · ');

export const getRequiredElementForDeck = (type: DeckUseContentType): ElementType | null =>
    DECK_TYPE_OPTION_MAP.get(type)?.requiredElement ?? null;
