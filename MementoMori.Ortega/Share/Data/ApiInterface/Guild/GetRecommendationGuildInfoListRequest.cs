using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Guild;

[MessagePackObject(true)]
[OrtegaApi("guildInfo/getRecommendationGuildInfoList", true, false)]
public class GetRecommendationGuildInfoListRequest : ApiRequestBase
{
}
