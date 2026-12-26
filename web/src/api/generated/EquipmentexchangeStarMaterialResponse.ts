/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { ApiErrorResponse } from "./apiErrorResponse";
import { IErrorResponse } from "./iErrorResponse";
import { IUserSyncApiResponse } from "./iUserSyncApiResponse";
import { UserItem } from "./userItem";
import { UserSyncData } from "./userSyncData";

export class EquipmentExchangeStarMaterialResponse extends ApiErrorResponse implements IErrorResponse, IUserSyncApiResponse {
    resultItem: UserItem;
    userSyncData: UserSyncData;
}
