using MementoMori.Ortega.Share.Enums;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.Gvg;

[MessagePackObject(true)]
public class RecordInfo
{
    public int ContinueCount { get; set; }

    public string GuildName { get; set; }

    public bool IsNpc { get; set; }

    public LegendLeagueClassType LegendLeagueClassType { get; set; }

    public long PlayerCharacterId { get; set; }

    public long IconEffectId { get; set; }

    public long PlayerId { get; set; }

    public string PlayerName { get; set; }
}
