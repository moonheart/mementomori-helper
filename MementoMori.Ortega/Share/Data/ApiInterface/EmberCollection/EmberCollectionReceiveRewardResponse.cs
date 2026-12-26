using MementoMori.Ortega.Share.Data.Shop;
using MessagePack;
using System.Collections.Generic;

namespace MementoMori.Ortega.Share.Data.ApiInterface.EmberCollection;

[MessagePackObject(true)]
public class EmberCollectionReceiveRewardResponse : ApiResponseBase, IUserSyncApiResponse
{
    public List<RarityItem> RewardItemList { get; set; }

    public UserSyncData UserSyncData { get; set; }
}
