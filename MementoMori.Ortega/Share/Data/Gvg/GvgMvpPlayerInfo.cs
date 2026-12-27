using MementoMori.Ortega.Share.Data.Player;
using MementoMori.Ortega.Share.Enums;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.Gvg;

[MessagePackObject(true)]
public class GvgMvpPlayerInfo
{
    public int Rank { get; set; }

    public PlayerInfo PlayerInfo { get; set; }

    public BattleFieldCharacterGroupType BattleFieldCharacterGroupType { get; set; }

    public long TotalKnockOutCount { get; set; }
}
