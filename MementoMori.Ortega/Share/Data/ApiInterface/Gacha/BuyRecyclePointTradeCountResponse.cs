using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Gacha;

[MessagePackObject(true)]
public class BuyRecyclePointTradeCountResponse : ApiResponseBase, IUserSyncApiResponse
{
    public long RemainingTradeCount { get; set; }

    public UserSyncData UserSyncData { get; set; }
}
