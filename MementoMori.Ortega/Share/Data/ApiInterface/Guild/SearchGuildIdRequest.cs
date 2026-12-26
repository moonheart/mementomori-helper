using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Guild;

[MessagePackObject(true)]
[OrtegaApi("guild/searchGuildId", true, false)]
public class SearchGuildIdRequest : ApiRequestBase
{
    public long GuildId { get; set; }
}
