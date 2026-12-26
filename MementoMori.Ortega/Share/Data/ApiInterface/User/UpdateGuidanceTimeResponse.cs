using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.User;

[MessagePackObject(true)]
public class UpdateGuidanceTimeResponse : ApiResponseBase, IUserSyncApiResponse
{
    public UserSyncData UserSyncData { get; set; }
}
