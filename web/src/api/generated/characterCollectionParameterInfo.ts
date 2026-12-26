/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { ICharacterParameterInfo } from "./iCharacterParameterInfo";
import { BaseParameterChangeInfo } from "./baseParameterChangeInfo";
import { BattleParameterChangeInfo } from "./battleParameterChangeInfo";

export class CharacterCollectionParameterInfo implements ICharacterParameterInfo {
    allCharacterBaseParameterChangeInfos: BaseParameterChangeInfo[];
    allCharacterBattleParameterChangeInfos: BattleParameterChangeInfo[];
    eachCharacterBaseParameterChangeInfoDict: { [key: number]: BaseParameterChangeInfo[]; };
    eachCharacterBattleParameterChangeInfoDict: { [key: number]: BattleParameterChangeInfo[]; };
}
