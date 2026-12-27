import { EquipmentRarityFlags } from '@/api/generated/equipmentRarityFlags';
import { AssetManager, EquipmentIconManager } from '@/lib/asset-manager';
import OrtegaAtlasManager from '@/lib/atlas-manager';
import styles from '@/components/character/CharacterIcon.module.css';

function getEquipmentFrameUrl(rarity: EquipmentRarityFlags): string {
    return rarity === EquipmentRarityFlags.LR
        ? OrtegaAtlasManager.getSprite('frame_common_lr_slice')
        : OrtegaAtlasManager.getSprite('frame_common_slice');
}

function getEquipmentTintFilter(rarity: EquipmentRarityFlags): string {
    switch (rarity) {
        case EquipmentRarityFlags.UR:
            return 'url(#svgTintUR)';
        case EquipmentRarityFlags.SSR:
            return 'url(#svgTintSSR)';
        case EquipmentRarityFlags.SR:
            return 'url(#svgTintSR)';
        case EquipmentRarityFlags.R:
            return 'url(#svgTintR)';
        case EquipmentRarityFlags.D:
        case EquipmentRarityFlags.C:
        case EquipmentRarityFlags.B:
        case EquipmentRarityFlags.A:
        case EquipmentRarityFlags.S:
            return 'url(#svgTintN)';
        default:
            return 'none';
    }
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
    const frameUrl = getEquipmentFrameUrl(rarityFlags);
    const filter = getEquipmentTintFilter(rarityFlags);
    const iconUrl = EquipmentIconManager.getUrl(iconId);

    return (
        <div className={styles.wrapper} style={{ width: size, height: size }}>
            <div className={styles.icon} style={{ transform: `scale(${scale})` }}>
                <div
                    className={styles.background}
                    style={{ backgroundImage: `url(${plateUrl})` }}
                />
                <div className={styles.avatar}>
                    <img
                        src={iconUrl}
                        alt={alt}
                        loading="lazy"
                        className="h-full w-full object-contain p-1"
                    />
                </div>
                <div
                    className={styles.border}
                    style={{
                        borderImageSource: `url(${frameUrl})`,
                        borderImageSlice: '26 25 25 25',
                        filter,
                    }}
                />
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
