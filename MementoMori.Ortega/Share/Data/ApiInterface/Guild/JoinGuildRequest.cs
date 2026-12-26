using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Guild;

[MessagePackObject(true)]
[OrtegaApi("guild/joinGuild", true, false)]
public class JoinGuildRequest : ApiRequestBase
{
    public long GuildId { get; set; }
}
