/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { MasterBookBase } from "./masterBookBase";
import { EmberCollectionRewardType } from "./emberCollectionRewardType";
import { RarityItem } from "./rarityItem";
import { EmberCollectionParameterRewardInfo } from "./emberCollectionParameterRewardInfo";

export class EmberCollectionMB extends MasterBookBase {
    value: number;
    rewardType: EmberCollectionRewardType;
    rewardItemList: RarityItem[];
    parameterRewardInfo: EmberCollectionParameterRewardInfo;
    shopProductDefaultId: number;
    displayValue: number;
}
