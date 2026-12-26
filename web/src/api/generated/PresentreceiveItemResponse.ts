/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { ApiResponseBase } from "./apiResponseBase";
import { IUserSyncApiResponse } from "./iUserSyncApiResponse";
import { PresentItem } from "./presentItem";
import { UserPresentDtoInfo } from "./userPresentDtoInfo";
import { WebStoreSdkInfo } from "./webStoreSdkInfo";
import { PresentResultItem } from "./presentResultItem";
import { UserSyncData } from "./userSyncData";

export class PresentReceiveItemResponse extends ApiResponseBase implements IUserSyncApiResponse {
    resultItems: PresentItem[];
    upsertPresentDtoInfoList: UserPresentDtoInfo[];
    webStoreSdkInfoList: WebStoreSdkInfo[];
    presentResultItems: PresentResultItem[];
    userSyncData: UserSyncData;
}
