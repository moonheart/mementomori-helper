/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { IHasStartEndTimeZone } from "./iHasStartEndTimeZone";
import { StartEndTimeZoneType } from "./startEndTimeZoneType";

export class EventPortalVideoInfo implements IHasStartEndTimeZone {
    startEndTimeZoneType: StartEndTimeZoneType;
    playbackUpdateFrequencySeconds: number;
    startTime: string;
    endTime: string;
    titleTextKey: string;
}
