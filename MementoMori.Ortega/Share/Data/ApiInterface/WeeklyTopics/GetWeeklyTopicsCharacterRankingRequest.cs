using MementoMori.Ortega.Share.Enums;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.WeeklyTopics;

[MessagePackObject(true)]
[OrtegaApi("weeklyTopics/getWeeklyTopicsCharacterRanking", true, false)]
public class GetWeeklyTopicsCharacterRankingRequest : ApiRequestBase
{
    public ElementType ElementType { get; set; }
}
