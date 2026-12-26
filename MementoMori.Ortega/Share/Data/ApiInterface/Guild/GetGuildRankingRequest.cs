using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Guild;

[MessagePackObject(true)]
[OrtegaApi("guild/getGuildRanking", true, false)]
public class GetGuildRankingRequest : ApiRequestBase
{
}
