using MementoMori.Ortega.Share.Data.Guild;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Guild;

[MessagePackObject(true)]
public class GetGuildRankingResponse : ApiResponseBase
{
    public List<GuildRank> GuildRankList { get; set; }

    public long GuildApplyingCount { get; set; }
}
