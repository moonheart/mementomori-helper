using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Equipment;

[MessagePackObject(true)]
[OrtegaApi("equipment/exchangeStarMaterial", true, false)]
public class ExchangeStarMaterialRequest : ApiRequestBase
{
    public int ConsumeCount { get; set; }
}
