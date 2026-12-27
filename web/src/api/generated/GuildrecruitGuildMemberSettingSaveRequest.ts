/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { ApiRequestBase } from "./apiRequestBase";
import { PlayerRecruitType } from "./playerRecruitType";
import { PlayerCommunicationPolicyType } from "./playerCommunicationPolicyType";
import { PlayerEventPolicyType } from "./playerEventPolicyType";
import { PlayerGuildBattlePolicyType } from "./playerGuildBattlePolicyType";

export class GuildRecruitGuildMemberSettingSaveRequest extends ApiRequestBase {
    guildLvLowerLimit: number;
    guildPowerLowerLimit: number;
    playerRecruitType: PlayerRecruitType;
    communicationPolicyType: PlayerCommunicationPolicyType;
    eventPolicyType: PlayerEventPolicyType;
    guildBattlePolicyType: PlayerGuildBattlePolicyType;
}
