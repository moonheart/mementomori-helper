import { CharacterRarityFlags } from '@/api/generated/characterRarityFlags';
import { AssetManager, CharacterIconManager } from '@/lib/asset-manager';
import { BASE_URL_LOCAL } from '@/lib/asset-constants';

export interface CharacterWideFrameProps {
    characterId: number;
    elementType: number;
    rarityFlags: CharacterRarityFlags;
    width?: number;
    owned?: boolean;
    rankLabel?: string;
    alt?: string;
}

/**
 * 1:1 recreation of PartsCommonCharacterWideFrameIcon.prefab (256x152):
 * - Image-Base: plate_character_white_slice, ppuMult=1.5 -> borderWidth 16.7px
 * - ImageCharacter: stretch 0..1
 * - ImageFrame: pos=(-2.3, 2.1), sizeDelta=(8.6, 4.1), m_Border T=98 R=17 B=21 L=93
 * - ImageElement: left=1.5, top=3.1, 37x37
 * - Stars: left=2, bottom=3, each 22x21, step 22px
 */
export function CharacterWideFrame({
    characterId,
    elementType,
    rarityFlags,
    width = 180,
    owned = true,
    rankLabel,
    alt = '',
}: CharacterWideFrameProps) {
    const height = Math.round((width * 152) / 256);
    const scale = width / 256;
    const frameSrc =
        rarityFlags >= CharacterRarityFlags.LR
            ? `${BASE_URL_LOCAL}/Atlas/frame_wide_lr_slice.png`
            : `${BASE_URL_LOCAL}/Atlas/frame_wide_slice.png`;

    const starCount = AssetManager.character.getRarityStarCount(rarityFlags);
    const star2Count = AssetManager.character.getRarityStar2Count(rarityFlags);
    const star1Url = AssetManager.character.getRarityStarIconUrl(1);
    const star2Url = AssetManager.character.getRarityStarIconUrl(2);

    return (
        <div className="relative shrink-0" style={{ width, height }}>
            <div
                className="relative"
                style={{
                    width: 256,
                    height: 152,
                    transform: `scale(${scale})`,
                    transformOrigin: 'top left',
                }}
            >
                {/* 1. Image-Base */}
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                        borderStyle: 'solid',
                        borderColor: 'transparent',
                        borderWidth: '16.7px',
                        borderImageSource: `url(${BASE_URL_LOCAL}/Atlas/plate_character_white_slice.png)`,
                        borderImageSlice: '25 fill',
                        borderImageWidth: '16.7px',
                        borderImageRepeat: 'stretch',
                    }}
                />
                {/* 2. ImageCharacter */}
                <div className="absolute inset-0 overflow-hidden rounded-[6px]">
                    <img
                        src={CharacterIconManager.getWideUrl(characterId)}
                        alt={alt}
                        loading="lazy"
                        className={`h-full w-full object-cover ${owned ? '' : 'grayscale opacity-75'}`}
                    />
                </div>
                {/* 3. ImageFrame */}
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute"
                    style={{
                        left: -6.6,
                        right: -2.0,
                        top: -4.15,
                        bottom: 0.05,
                        borderStyle: 'solid',
                        borderColor: 'transparent',
                        borderWidth: '98px 17px 21px 93px',
                        borderImageSource: `url(${frameSrc})`,
                        borderImageSlice: '98 17 21 93',
                        borderImageWidth: '98px 17px 21px 93px',
                        borderImageRepeat: 'stretch',
                    }}
                />
                {/* ImageElement */}
                {elementType >= 1 && elementType <= 6 && (
                    <img
                        src={`${BASE_URL_LOCAL}/Atlas/icon_element_${elementType}.png`}
                        alt=""
                        aria-hidden="true"
                        className="pointer-events-none absolute object-contain drop-shadow"
                        style={{ left: 1.5, top: 3.1, width: 37, height: 37 }}
                    />
                )}
                {/* Optional 1st watermark */}
                {rankLabel && (
                    <span
                        className="pointer-events-none absolute bottom-[4px] left-[8px] font-serif text-[40px] font-bold leading-none text-white"
                        style={{ textShadow: '0 2px 6px rgba(0,0,0,0.85)' }}
                    >
                        {rankLabel}
                    </span>
                )}
                {/* LR+ Stars */}
                {rarityFlags > CharacterRarityFlags.LR && starCount > 0 && (
                    <div
                        className="pointer-events-none absolute flex items-center"
                        style={{ right: 6, bottom: 5 }}
                    >
                        {Array.from({ length: star2Count }).map((_, idx) => (
                            <img
                                key={`s2-${idx}`}
                                src={star2Url}
                                alt=""
                                style={{ width: 22, height: 21, marginLeft: idx > 0 ? -3 : 0 }}
                            />
                        ))}
                        {Array.from({ length: starCount - star2Count }).map((_, idx) => (
                            <img
                                key={`s1-${idx}`}
                                src={star1Url}
                                alt=""
                                style={{
                                    width: 22,
                                    height: 21,
                                    marginLeft: star2Count > 0 || idx > 0 ? -3 : 0,
                                }}
                            />
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
