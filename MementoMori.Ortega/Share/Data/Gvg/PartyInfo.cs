using MessagePack;

namespace MementoMori.Ortega.Share.Data.Gvg;

[MessagePackObject(false)]
public class PartyInfo
{
    [Key(0)]
    public long BattlePower { get; set; }

    [Key(1)]
    public List<UserGvgCharacterInfo> UserGvgCharacterInfoList { get; set; }

    [Key(2)]
    public long OwnerPlayerId { get; set; }

    [Key(3)]
    public long OwnerPlayerRank { get; set; }

    [Key(4)]
    public List<long> AliveCharacterIdList { get; set; }

    [Key(5)]
    public bool IsNpc { get; set; }

    [Key(6)]
    public long GuildId { get; set; }

    [Key(7)]
    public string PartyGuid { get; set; }

    [Key(8)]
    public bool HasCastleFallen { get; set; }
}
