using System.ComponentModel;

namespace MementoMori.Ortega.Share.Enums;

[Description("オープニング動画のイベントタイプ")]
public enum MovieEventType
{
    [Description("なし")]
    None,

    [Description("開始")]
    Start,

    [Description("終了")]
    End,

    [Description("スキップ")]
    Skip
}
