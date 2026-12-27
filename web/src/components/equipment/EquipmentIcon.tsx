import { EquipmentRarityFlags } from '@/api/generated/equipmentRarityFlags';
import { AssetManager, EquipmentIconManager } from '@/lib/asset-manager';
import OrtegaAtlasManager from '@/lib/atlas-manager';
import styles from '@/components/character/CharacterIcon.module.css';

function getEquipmentFrameInfo(rarity: EquipmentRarityFlags): {
    frameUrl: string;
    isWatercolor: boolean;
    filter: string;
} {
    if (rarity === EquipmentRarityFlags.LR) {
        return {
            frameUrl: OrtegaAtlasManager.getSprite('frame_common_lr_slice'),
            isWatercolor: false,
            filter: 'none',
        };
    }
    if (rarity <= EquipmentRarityFlags.S) {
        const filter =
            rarity === EquipmentRarityFlags.S
                ? 'url(#svgTintUR)'
                : rarity === EquipmentRarityFlags.A
                  ? 'url(#svgTintSSR)'
                  : rarity === EquipmentRarityFlags.B
                    ? 'url(#svgTintSR)'
                    : rarity === EquipmentRarityFlags.C
                      ? 'url(#svgTintR)'
                      : 'url(#svgTintN)';
        return {
            frameUrl: OrtegaAtlasManager.getSprite('frame_common_watercolor'),
            isWatercolor: true,
            filter,
        };
    }
    const filter =
        rarity === EquipmentRarityFlags.UR
            ? 'url(#svgTintUR)'
            : rarity === EquipmentRarityFlags.SSR
              ? 'url(#svgTintSSR)'
              : rarity === EquipmentRarityFlags.SR
                ? 'url(#svgTintSR)'
                : 'url(#svgTintR)';
    return {
        frameUrl: OrtegaAtlasManager.getSprite('frame_common_slice'),
        isWatercolor: false,
        filter,
    };
}

export interface EquipmentIconProps {
    iconId: number;
    rarityFlags: EquipmentRarityFlags;
    size?: number;
    level?: number;
    alt?: string;
}

/**
 * Matches the game's PartsCommonItemIcon / IconUtil 3-layer recipe:
 * 1. Icon plate background (plate_character.png via OrtegaAtlasManager.getIconPlate)
 * 2. Equipment PNG inset inside a 128x128 virtual canvas
 * 3. 9-slice border frame (frame_common_lr_slice / frame_common_slice + SVG rarity tint)
 */
export function EquipmentIcon({
    iconId,
    rarityFlags,
    size = 80,
    level,
    alt = '',
}: EquipmentIconProps) {
    const scale = size / 128;
    const plateUrl = AssetManager.character.getFrameBackgroundUrl();
    const { frameUrl, isWatercolor, filter } = getEquipmentFrameInfo(rarityFlags);
    const iconUrl = EquipmentIconManager.getUrl(iconId);

    return (
        <div className={styles.wrapper} style={{ width: size, height: size }}>
            <div className={styles.icon} style={{ transform: `scale(${scale})` }}>
                {/* ImageBackground: 100% fill */}
                <div
                    className={styles.background}
                    style={{ backgroundImage: `url(${plateUrl})` }}
                />
                {/* PartsCommonItemImage: sizeDelta=(-16,-16) on 100x100 -> inset 10.24px on 128x128 */}
                <div
                    className="absolute flex items-center justify-center"
                    style={{ inset: 10.24, zIndex: 9 }}
                >
                    <img
                        src={iconUrl}
                        alt={alt}
                        loading="lazy"
                        className="h-full w-full object-contain"
                    />
                </div>
                {/* ImageFrame: sizeDelta=(-4,-4) on 100x100 -> inset 2.56px on 128x128, ppuMult=1.6 */}
                {isWatercolor ? (
                    <img
                        src={frameUrl}
                        alt=""
                        aria-hidden="true"
                        className="pointer-events-none absolute max-w-none max-h-none"
                        style={{
                            inset: 2.56,
                            width: 122.88,
                            height: 122.88,
                            objectFit: 'fill',
                            zIndex: 10,
                            filter,
                        }}
                    />
                ) : (
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute"
                        style={{
                            inset: 2.56,
                            zIndex: 10,
                            borderStyle: 'solid',
                            borderColor: 'transparent',
                            borderWidth: '16.25px 15.625px 15.625px 15.625px',
                            borderImageSource: `url(${frameUrl})`,
                            borderImageSlice: '26 25 25 25',
                            borderImageWidth: '16.25px 15.625px 15.625px 15.625px',
                            borderImageOutset: '0px',
                            borderImageRepeat: 'stretch',
                            filter,
                        }}
                    />
                )}
                {level !== undefined && (
                    <span
                        className={styles.level}
                        style={{ color: 'white', left: 6, right: 'auto' }}
                    >
                        Lv{level}
                    </span>
                )}
            </div>
        </div>
    );
}
