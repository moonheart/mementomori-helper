using MementoMori.Ortega.Share.Data.Shop;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.EmberCollection;

[MessagePackObject(true)]
public class EmberCollectionPackInfo
{
    public long EmberCollectionId { get; set; }

    public int ElapsedDayCount { get; set; }

    public long LocalEndTimestamp { get; set; }

    public ShopProductDefault ShopProductDefault { get; set; }
}
