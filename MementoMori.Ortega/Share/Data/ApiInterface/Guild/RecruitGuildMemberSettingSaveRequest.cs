using MementoMori.Ortega.Share.Enums;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Guild;

[MessagePackObject(true)]
[OrtegaApi("guild/recruitGuildMemberSettingSave", true, false)]
public class RecruitGuildMemberSettingSaveRequest : ApiRequestBase
{
    public long GuildLvLowerLimit { get; set; }

    public long GuildPowerLowerLimit { get; set; }

    public PlayerRecruitType PlayerRecruitType { get; set; }

    public PlayerCommunicationPolicyType CommunicationPolicyType { get; set; }

    public PlayerEventPolicyType EventPolicyType { get; set; }

    public PlayerGuildBattlePolicyType GuildBattlePolicyType { get; set; }
}
