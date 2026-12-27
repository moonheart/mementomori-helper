using MementoMori.Ortega.Share.Enums;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.Gvg;

[MessagePackObject(false)]
public class CastleBattleHistoryInfo
{
    [Key(0)]
    public string BattleToken { get; set; }

    [Key(1)]
    public int LocalHoursAndMinutes { get; set; }

    [Key(2)]
    public PartyInfoAndName AttackerParty { get; set; }

    [Key(3)]
    public PartyInfoAndName ReceiverParty { get; set; }

    [Key(4)]
    public long WinContinueCount { get; set; }

    [Key(5)]
    public long LoserWinContinueCount { get; set; }

    [Key(6)]
    public BattleFieldCharacterGroupType WinGroupType { get; set; }

    [Key(7)]
    public bool IsCounter { get; set; }

    [Key(8)]
    public long WinBattleCount { get; set; }

    [MessagePackObject(false)]
    public class PartyInfoAndName
    {
        [Key(0)]
        public PartyInfo PartyInfo { get; set; }

        [Key(1)]
        public string OwnerPlayerName { get; set; }

        [Key(2)]
        public string OwnerPlayerGuildName { get; set; }

        [Key(3)]
        public long CharacterId { get; set; }
    }
}
