/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { ApiResponseBase } from "./apiResponseBase";
import { RecommendationGuildInfo } from "./recommendationGuildInfo";

export class GuildGetRecommendationGuildInfoListResponse extends ApiResponseBase {
    guildApplyingCount: number;
    recommendationGuildInfos: RecommendationGuildInfo[];
}
