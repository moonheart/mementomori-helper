/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { ApiRequestBase } from "./apiRequestBase";
import { TowerType } from "./towerType";

export class TowerBattleGetLotteryRewardInfoRequest extends ApiRequestBase {
    towerType: TowerType;
    floorUpper: number;
    floorLower: number;
}
