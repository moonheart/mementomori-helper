using MementoMori.Ortega.Share.Data.Guild;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Guild;

[MessagePackObject(true)]
public class GetRecommendationGuildInfoListResponse : ApiResponseBase
{
    public long GuildApplyingCount { get; set; }

    public List<RecommendationGuildInfo> RecommendationGuildInfos { get; set; }
}
