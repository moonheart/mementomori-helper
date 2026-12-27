using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.GlobalGvg;

[MessagePackObject(true)]
[OrtegaApi("globalGvg/getGlobalGvgCastleInfoDialogData", true, false)]
public class GetGlobalGvgCastleInfoDialogDataRequest : ApiRequestBase
{
    public long CastleId { get; set; }

    public int MatchingNumber { get; set; }
}
