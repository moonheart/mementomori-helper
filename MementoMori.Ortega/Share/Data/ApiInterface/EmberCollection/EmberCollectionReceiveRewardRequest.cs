using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.EmberCollection;

[MessagePackObject(true)]
[OrtegaApi("emberCollection/receiveReward", true, false)]
public class EmberCollectionReceiveRewardRequest : ApiRequestBase
{
    public long EmberCollectionId { get; set; }
}
