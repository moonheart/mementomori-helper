/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { ApiResponseBase } from "./apiResponseBase";
import { EventPortalBannerInfo } from "./eventPortalBannerInfo";
import { OutsideEventPortalBannerInfo } from "./outsideEventPortalBannerInfo";
import { EventPortalVideoInfo } from "./eventPortalVideoInfo";

export class EventPortalGetEventPortalResponse extends ApiResponseBase {
    characterId: number;
    eventPortalId: number;
    gachaEventPortalBannerInfo: EventPortalBannerInfo;
    insideEventPortalBannerInfo: EventPortalBannerInfo[];
    noticeEndTimeStamp: number;
    noticeGroupId: number;
    outsideEventPortalBannerInfo: OutsideEventPortalBannerInfo[];
    titleKey: string;
    eventPortalVideoInfo: EventPortalVideoInfo;
    playVideoTotalCount: number;
    isDisplayBadgePlayVideo: boolean;
}
