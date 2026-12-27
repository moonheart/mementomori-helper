/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { ApiResponseBase } from "./apiResponseBase";
import { IUserSyncApiResponse } from "./iUserSyncApiResponse";
import { IGuildSyncApiResponse } from "./iGuildSyncApiResponse";
import { GuildSyncData } from "./guildSyncData";
import { UserSyncData } from "./userSyncData";

export class GuildJoinGuildResponse extends ApiResponseBase implements IUserSyncApiResponse, IGuildSyncApiResponse {
    guildSyncData: GuildSyncData;
    userSyncData: UserSyncData;
}
