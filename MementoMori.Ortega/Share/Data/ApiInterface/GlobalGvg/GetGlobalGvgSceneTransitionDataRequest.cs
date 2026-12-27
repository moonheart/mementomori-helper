using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.GlobalGvg;

[MessagePackObject(true)]
[OrtegaApi("globalGvg/getGlobalGvgSceneTransitionData", true, false)]
public class GetGlobalGvgSceneTransitionDataRequest : ApiRequestBase
{
    public long GlobalGvgGroupId { get; set; }

    public int MatchingNumber { get; set; }
}
