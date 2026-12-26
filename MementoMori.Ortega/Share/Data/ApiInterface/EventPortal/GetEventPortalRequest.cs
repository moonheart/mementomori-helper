using MementoMori.Ortega.Share.Enums;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.EventPortal;

[MessagePackObject(true)]
[OrtegaApi("eventPortal/getEventPortal", true, false)]
public class GetEventPortalRequest : ApiRequestBase
{
    public TransferSpotType TransferSpotType { get; set; }
}
