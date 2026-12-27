using MementoMori.Ortega.Share.Data.Gvg;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.GlobalGvg;

[MessagePackObject(true)]
public class GetGlobalGvgSceneTransitionDataResponse : ApiResponseBase, IUserSyncApiResponse
{
    public Dictionary<long, string> GuildNameDict { get; set; }

    public bool IsNewUi { get; set; }

    public List<GvgMvpPlayerInfo> MvpPlayerInfoList { get; set; }

    public Dictionary<long, string> NpcGuildNameDict { get; set; }

    public Dictionary<long, string> PlayerNameDict { get; set; }

    public UserSyncData UserSyncData { get; set; }
}
