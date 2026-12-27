using MementoMori.Ortega.Share.Data.Player;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.GlobalGvg;

[MessagePackObject(true)]
public class GlobalGvgGuildInfo
{
    public long AddedPointLastTime { get; set; }

    public long BattlePower { get; set; }

    public long BattlePowerRank { get; set; }

    public int CastleCountLarge { get; set; }

    public int CastleCountMedium { get; set; }

    public int CastleCountSmall { get; set; }

    public long GuildId { get; set; }

    public long GuildLv { get; set; }

    public string GuildName { get; set; }

    public PlayerInfo LeaderPlayerInfo { get; set; }

    public int MemberCount { get; set; }

    public long Point { get; set; }

    public int Rank { get; set; }

    public long WorldId { get; set; }
}
