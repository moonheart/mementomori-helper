using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Guild;

[MessagePackObject(true)]
public class JoinGuildResponse : ApiResponseBase, IUserSyncApiResponse, IGuildSyncApiResponse
{
    public GuildSyncData GuildSyncData { get; set; }

    public UserSyncData UserSyncData { get; set; }
}
