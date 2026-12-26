using System.ComponentModel;

namespace MementoMori.Ortega.Share.Enums;

[Description("Webストア説明ダイアログ表示タイプ")]
public enum WebStoreDescriptionDialogDisplayType
{
    [Description("なし")]
    None,

    [Description("Webストアリンク付きダイアログ")]
    Link,

    [Description("Webストアリンク無しダイアログ")]
    NoLink
}
