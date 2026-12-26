using MementoMori.Ortega.Share.Data.Battle.Result;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.WeeklyTopics;

[MessagePackObject(true)]
public class GetWeeklyTopicsHighlightBattleResultDetailResponse : ApiResponseBase
{
    public BattleSimulationResult SimulationResult { get; set; }
}
