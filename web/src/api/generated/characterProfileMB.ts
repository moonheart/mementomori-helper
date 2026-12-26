/**
 * This is a TypeGen auto-generated file.
 * Any changes made to this file can be lost when this file is regenerated.
 */

import { MasterBookBase } from "./masterBookBase";
import { CharacterBloodType } from "./characterBloodType";
import { TranslatedText } from "./translatedText";

export class CharacterProfileMB extends MasterBookBase {
    birthday: number;
    bloodType: CharacterBloodType;
    characterVoiceJPKey: string;
    characterVoiceUSKey: string;
    descriptionKey: string;
    equipmentCompositeId: number;
    gachaResultMessage2Key: string;
    height: number;
    lamentJPKey: string;
    lamentUSKey: string;
    lyricsJPKey: string;
    lyricsUSKey: string;
    movieJpUrl: TranslatedText;
    movieUsUrl: TranslatedText;
    vocalJPKey: string;
    vocalUSKey: string;
    searchKeywordsJP: string[];
    weight: number;
    heights: number[];
    weights: number[];
    birthdays: number[];
    bloodTypes: number[];
    characterVoiceJPKeys: string[];
    characterVoiceUSKeys: string[];
    isMultipleCharacterDisplay: boolean;
    switchButtonNameKeys: string[];
}
