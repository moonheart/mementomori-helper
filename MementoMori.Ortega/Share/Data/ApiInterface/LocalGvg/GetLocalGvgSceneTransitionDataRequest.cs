using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.LocalGvg;

[MessagePackObject(true)]
[OrtegaApi("localGvg/getLocalGvgSceneTransitionData", true, false)]
public class GetLocalGvgSceneTransitionDataRequest : ApiRequestBase
{
}
