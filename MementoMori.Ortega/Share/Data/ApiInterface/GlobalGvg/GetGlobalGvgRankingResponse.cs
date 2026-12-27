using MementoMori.Ortega.Share.Data.Guild;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.GlobalGvg;

[MessagePackObject(true)]
public class GetGlobalGvgRankingResponse : ApiResponseBase
{
    public List<GuildRank> TodayGuildRankList { get; set; }

    public List<GuildRank> MatchingGuildRankList { get; set; }
}
