import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Package } from 'lucide-react';
import { useTranslation } from '@/hooks/useTranslation';
import { AssetManager } from '@/lib/asset-manager';
import OrtegaAtlasManager from '@/lib/atlas-manager';
import styles from '@/components/character/CharacterIcon.module.css';

export interface ItemCardProps {
    name: string;
    rarity: string;
    count: number;
    iconUrl?: string;
    level?: number;
    showCountOnIcon?: boolean;
    canUse?: boolean;
    onUse?: () => void;
}

function getFrameForRarity(rarityStr: string): { frameUrl: string; isWatercolor: boolean; filter: string } {
    const upper = rarityStr.toUpperCase();
    if (upper === 'LR') {
        return {
            frameUrl: OrtegaAtlasManager.getSprite('frame_common_lr_slice'),
            isWatercolor: false,
            filter: 'none',
        };
    }
    if (upper === 'S' || upper === 'A' || upper === 'B' || upper === 'C' || upper === 'D' || !upper) {
        const filter =
            upper === 'S'
                ? 'url(#svgTintUR)'
                : upper === 'A'
                  ? 'url(#svgTintSSR)'
                  : upper === 'B'
                    ? 'url(#svgTintSR)'
                    : upper === 'C'
                      ? 'url(#svgTintR)'
                      : 'url(#svgTintN)';
        return {
            frameUrl: OrtegaAtlasManager.getSprite('frame_common_watercolor'),
            isWatercolor: true,
            filter,
        };
    }
    const frameUrl = OrtegaAtlasManager.getSprite('frame_common_slice');
    if (upper === 'UR') return { frameUrl, isWatercolor: false, filter: 'url(#svgTintUR)' };
    if (upper === 'SSR') return { frameUrl, isWatercolor: false, filter: 'url(#svgTintSSR)' };
    if (upper === 'SR') return { frameUrl, isWatercolor: false, filter: 'url(#svgTintSR)' };
    if (upper === 'R') return { frameUrl, isWatercolor: false, filter: 'url(#svgTintR)' };
    return { frameUrl, isWatercolor: false, filter: 'url(#svgTintN)' };
}

export function ItemCard({ name, rarity, count, iconUrl, level, showCountOnIcon, canUse, onUse }: ItemCardProps) {
    const { t } = useTranslation();
    const getRarityColor = (rarityStr: string) => {
        const upper = rarityStr.toUpperCase();
        if (upper.includes('LR')) return 'bg-yellow-100 text-yellow-800 border-yellow-300';
        if (upper.includes('UR')) return 'bg-purple-100 text-purple-800 border-purple-300';
        if (upper.includes('SSR')) return 'bg-red-100 text-red-800 border-red-300';
        if (upper.includes('SR')) return 'bg-orange-100 text-orange-800 border-orange-300';
        if (upper.includes('R')) return 'bg-blue-100 text-blue-800 border-blue-300';
        return 'bg-gray-100 text-gray-800 border-gray-300';
    };

    return (
        <Card className="hover:shadow-md transition-shadow">
            <CardContent className="p-4">
                <div className="flex flex-col items-center gap-2">
                    {/* 图标（参照 PartsCommonItemIcon 三层结构 + AtlasManager.GetFrameCommon） */}
                    {(() => {
                        const { frameUrl, isWatercolor, filter } = getFrameForRarity(rarity);
                        const size = 68;
                        const scale = size / 128;
                        return (
                            <div className={styles.wrapper} style={{ width: size, height: size }}>
                                <div className={styles.icon} style={{ transform: `scale(${scale})` }}>
                                    <div
                                        className={styles.background}
                                        style={{ backgroundImage: `url(${AssetManager.character.getFrameBackgroundUrl()})` }}
                                    />
                                    {/* PartsCommonItemImage: sizeDelta=(-16,-16) on 100x100 -> inset 10.24px on 128x128 */}
                                    <div
                                        className="absolute flex items-center justify-center"
                                        style={{ inset: 10.24, zIndex: 9 }}
                                    >
                                        {iconUrl ? (
                                            <img
                                                src={iconUrl}
                                                alt={name}
                                                className="h-full w-full object-contain"
                                                loading="lazy"
                                                decoding="async"
                                                onError={(e) => {
                                                    (e.target as HTMLImageElement).style.display = 'none';
                                                }}
                                            />
                                        ) : (
                                            <Package className="h-12 w-12 text-gray-600" />
                                        )}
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
                                    {/* Text_Left inside ImageFrame */}
                                    {level !== undefined && level > 0 && (
                                        <span
                                            className={styles.level}
                                            style={{ color: 'white', left: 11, right: 'auto', top: 9 }}
                                        >
                                            Lv{level}
                                        </span>
                                    )}
                                    {/* Text_BottomRight inside ImageFrame */}
                                    {showCountOnIcon && (
                                        <span
                                            className={styles.level}
                                            style={{ color: 'white', top: 'auto', bottom: 9, right: 11 }}
                                        >
                                            {count.toLocaleString()}
                                        </span>
                                    )}
                                </div>
                            </div>
                        );
                    })()}

                    {/* 名称 */}
                    <h3 className="font-medium text-sm text-center line-clamp-2 min-h-[2.5rem]">
                        {name}
                    </h3>

                    {/* 稀有度 */}
                    {rarity && (
                        <Badge
                            variant="outline"
                            className={`text-xs ${getRarityColor(rarity)}`}
                        >
                            {rarity}
                        </Badge>
                    )}

                    {/* 数量 */}
                    <div className="text-lg font-bold text-primary">
                        ×{count.toLocaleString()}
                    </div>

                    {/* 使用按钮 */}
                    {canUse && onUse && (
                        <Button
                            size="sm"
                            variant="outline"
                            className="w-full mt-1"
                            onClick={onUse}
                        >
                            {t('[ItemBoxButtonUse]') || 'Use'}
                        </Button>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}
