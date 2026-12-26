using MementoMori.Ortega.Share.Data.Guild;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Guild;

[MessagePackObject(true)]
public class SearchGuildIdResponse : ApiResponseBase
{
    public long GuildApplyingCount { get; set; }

    public SearchGuildResultInfo SearchResult { get; set; }
}
