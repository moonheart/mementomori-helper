using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.EmberCollection;

[MessagePackObject(true)]
[OrtegaApi("emberCollection/getInfo", true, false)]
public class EmberCollectionGetInfoRequest : ApiRequestBase
{
}
