/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { PartyInfoAndName } from "./partyInfoAndName";
import { BattleFieldCharacterGroupType } from "./battleFieldCharacterGroupType";

export class CastleBattleHistoryInfo {
    battleToken: string;
    localHoursAndMinutes: number;
    attackerParty: PartyInfoAndName;
    receiverParty: PartyInfoAndName;
    winContinueCount: number;
    loserWinContinueCount: number;
    winGroupType: BattleFieldCharacterGroupType;
    isCounter: boolean;
    winBattleCount: number;
}
