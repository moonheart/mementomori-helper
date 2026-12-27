/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { ApiResponseBase } from "./apiResponseBase";
import { IUserSyncApiResponse } from "./iUserSyncApiResponse";
import { GvgMvpPlayerInfo } from "./gvgMvpPlayerInfo";
import { UserSyncData } from "./userSyncData";

export class LocalGvgGetLocalGvgSceneTransitionDataResponse extends ApiResponseBase implements IUserSyncApiResponse {
    guildNameDict: { [key: number]: string; };
    guildStockYesterday: number;
    isNewUi: boolean;
    mvpPlayerInfoList: GvgMvpPlayerInfo[];
    npcGuildNameDict: { [key: number]: string; };
    playerNameDict: { [key: number]: string; };
    userSyncData: UserSyncData;
}
