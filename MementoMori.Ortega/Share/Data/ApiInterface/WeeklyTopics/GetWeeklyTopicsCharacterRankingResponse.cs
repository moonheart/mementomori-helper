using MementoMori.Ortega.Share.Data.WeeklyTopics;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.WeeklyTopics;

[MessagePackObject(true)]
public class GetWeeklyTopicsCharacterRankingResponse : ApiResponseBase
{
    public List<WeeklyTopicsCharacterRankingData> TopRankingDataList { get; set; }

    public WeeklyTopicsCharacterRankingData MyRankingData { get; set; }
}
