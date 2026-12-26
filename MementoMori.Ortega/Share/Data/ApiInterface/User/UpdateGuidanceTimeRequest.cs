using MementoMori.Ortega.Share.Enums;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.User;

[MessagePackObject(true)]
[OrtegaApi("user/updateGuidanceTime", true, false)]
public class UpdateGuidanceTimeRequest : ApiRequestBase
{
    public GuidanceType GuidanceType { get; set; }

    public long GuidanceLocalTime { get; set; }
}
