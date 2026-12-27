/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { ApiRequestBase } from "./apiRequestBase";
import { BattleType } from "./battleType";

export class WeeklyTopicsGetWeeklyTopicsHighlightBattleResultDetailRequest extends ApiRequestBase {
    attackerPlayerId: number;
    battleType: BattleType;
    battleToken: string;
}
