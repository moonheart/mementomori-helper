using MementoMori.Ortega.Share.Data.Item;
using MessagePack;
using System.Collections.Generic;
using System.ComponentModel;

[MessagePackObject(true)]
public class ItemSideResult
{
    [Description("変換されたアイテムリスト")]
    public IReadOnlyList<UserItem> ChangedItemList { get; set; }

    [Description("追加で獲得するアイテム")]
    public UserItem AdditionalItem { get; set; }
}
