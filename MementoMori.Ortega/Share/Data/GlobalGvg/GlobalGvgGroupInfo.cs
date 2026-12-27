using MementoMori.Ortega.Share.Enums;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.GlobalGvg;

[MessagePackObject(true)]
public class GlobalGvgGroupInfo
{
    public GlobalGvgGroupType GlobalGvgGroupType { get; set; }

    public List<GlobalGvgGuildInfo> GlobalGvgGuildInfoList { get; set; }

    public int MatchingNumber { get; set; }
}
