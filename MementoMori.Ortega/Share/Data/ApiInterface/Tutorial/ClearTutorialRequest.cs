using MementoMori.Ortega.Share.Enums;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Tutorial;

[MessagePackObject(true)]
[OrtegaApi("tutorial/clearTutorial", true, false)]
public class ClearTutorialRequest : ApiRequestBase
{
    public long ClearTutorialId { get; set; }

    public MovieEventType MovieEventType { get; set; }

    public int MoviePosition { get; set; }
}
