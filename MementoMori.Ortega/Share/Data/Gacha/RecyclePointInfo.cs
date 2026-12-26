using MessagePack;

namespace MementoMori.Ortega.Share.Data.Gacha;

[MessagePackObject(true)]
public class RecyclePointInfo
{
    public long GachaCaseId { get; set; }

    public long RemainingTradeCount { get; set; }
}
