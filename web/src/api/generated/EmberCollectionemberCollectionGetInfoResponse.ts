/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { ApiResponseBase } from "./apiResponseBase";
import { IUserSyncApiResponse } from "./iUserSyncApiResponse";
import { EmberCollectionPackInfo } from "./emberCollectionPackInfo";
import { UserSyncData } from "./userSyncData";

export class EmberCollectionEmberCollectionGetInfoResponse extends ApiResponseBase implements IUserSyncApiResponse {
    packInfoList: EmberCollectionPackInfo[];
    displayFeatureRedirectSettingsIdList: number[];
    userSyncData: UserSyncData;
}
