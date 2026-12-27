using MementoMori.Ortega.Share.Data.GlobalGvg;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.GlobalGvg;

[MessagePackObject(true)]
public class GetGlobalGvgGroupAllResponse : ApiResponseBase
{
    public List<GlobalGvgGroupInfo> GlobalGvgGroupInfoList { get; set; }
}
