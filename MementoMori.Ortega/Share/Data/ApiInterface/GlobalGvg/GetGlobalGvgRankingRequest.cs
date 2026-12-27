using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.GlobalGvg;

[MessagePackObject(true)]
[OrtegaApi("globalGvg/getGlobalGvgRanking", true, false)]
public class GetGlobalGvgRankingRequest : ApiRequestBase
{
}
