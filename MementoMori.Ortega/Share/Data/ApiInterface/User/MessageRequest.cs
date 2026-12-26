using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.User;

[MessagePackObject(true)]
[OrtegaApi("user/message", true, false)]
public class MessageRequest : ApiRequestBase
{
    public string FlagInfo { get; set; }

    public string ChannelId { get; set; }

    public string Message { get; set; }
}
