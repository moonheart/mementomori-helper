using MementoMori.Ortega.Share.Data.Item;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Equipment;

[MessagePackObject(true)]
public class ExchangeStarMaterialResponse : ApiErrorResponse, IUserSyncApiResponse
{
    public UserItem ResultItem { get; set; }

    public UserSyncData UserSyncData { get; set; }
}
