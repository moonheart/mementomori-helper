using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.GlobalGvg;

[MessagePackObject(true)]
[OrtegaApi("globalGvg/getGlobalGvgGroupAll", true, false)]
public class GetGlobalGvgGroupAllRequest : ApiRequestBase
{
}
