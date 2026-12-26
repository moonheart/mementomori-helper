using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Gacha;

[MessagePackObject(true)]
[OrtegaApi("gacha/buyRecyclePointTradeCount", true, false)]
public class BuyRecyclePointTradeCountRequest : ApiRequestBase
{
    public long GachaCaseId { get; set; }

    public long BuyCount { get; set; }
}
