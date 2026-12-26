using MementoMori.Ortega.Share.Enums;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.WeeklyTopics;

[MessagePackObject(true)]
[OrtegaApi("weeklyTopics/getWeeklyTopicsHighlightBattleResultDetail", true, false)]
public class GetWeeklyTopicsHighlightBattleResultDetailRequest : ApiRequestBase
{
    public long AttackerPlayerId { get; set; }

    public BattleType BattleType { get; set; }

    public string BattleToken { get; set; }
}
