/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { ApiResponseBase } from "./apiResponseBase";
import { RecordInfo } from "./recordInfo";
import { CastleBattleHistoryInfo } from "./castleBattleHistoryInfo";
import { UserItem } from "./userItem";

export class GlobalGvgGetGlobalGvgCastleInfoDialogDataResponse extends ApiResponseBase {
    beforeAttackerParty: RecordInfo;
    beforeReceiverParty: RecordInfo;
    castleBattleHistoryInfos: CastleBattleHistoryInfo[];
    castleLotteryRewardItemList: UserItem[];
}
