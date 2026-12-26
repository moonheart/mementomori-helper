using MementoMori.Ortega.Share.Data.EmberCollection;
using MessagePack;
using System.Collections.Generic;
using System.ComponentModel;

namespace MementoMori.Ortega.Share.Data.Shop;

[MessagePackObject(true)]
public class ShopProductEmberCollection
{
    [Description("販売期間中の種火収集パック一覧")]
    public List<EmberCollectionPackInfo> PackInfoList { get; set; }
}
