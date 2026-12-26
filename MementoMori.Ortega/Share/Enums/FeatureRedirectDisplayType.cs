using System.ComponentModel;

namespace MementoMori.Ortega.Share.Enums;

[Description("機能リダイレクト設定の表示タイプ")]
public enum FeatureRedirectDisplayType
{
    [Description("なし")]
    None,

    [Description("リサイクルガチャ > Pt交換ダイアログ > 心片獲得誘導ダイアログ")]
    RecycleGachaCharacterFragment,

    [Description("種火収集 > 種火獲得誘導ダイアログ")]
    EmberCollection
}
