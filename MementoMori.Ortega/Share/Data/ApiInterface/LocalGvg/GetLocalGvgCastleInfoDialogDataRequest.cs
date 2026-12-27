using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.LocalGvg;

[MessagePackObject(true)]
[OrtegaApi("localGvg/getLocalGvgCastleInfoDialogData", true, false)]
public class GetLocalGvgCastleInfoDialogDataRequest : ApiRequestBase
{
    public long CastleId { get; set; }
}
