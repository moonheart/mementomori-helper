using MementoMori.Ortega.Share.Data.Gvg;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.LocalGvg;

[MessagePackObject(true)]
public class GetLocalGvgSceneTransitionDataResponse : ApiResponseBase, IUserSyncApiResponse
{
    public Dictionary<long, string> GuildNameDict { get; set; }

    public long GuildStockYesterday { get; set; }

    public bool IsNewUi { get; set; }

    public List<GvgMvpPlayerInfo> MvpPlayerInfoList { get; set; }

    public Dictionary<long, string> NpcGuildNameDict { get; set; }

    public Dictionary<long, string> PlayerNameDict { get; set; }

    public UserSyncData UserSyncData { get; set; }
}
