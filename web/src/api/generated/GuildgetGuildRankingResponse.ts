/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { ApiResponseBase } from "./apiResponseBase";
import { GuildRank } from "./guildRank";

export class GuildGetGuildRankingResponse extends ApiResponseBase {
    guildRankList: GuildRank[];
    guildApplyingCount: number;
}
