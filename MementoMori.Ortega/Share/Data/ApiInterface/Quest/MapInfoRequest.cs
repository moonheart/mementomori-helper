using MessagePack;
using MementoMori.Ortega.Share.Enums;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Quest
{
    [MessagePackObject(true)]
    [OrtegaApi("quest/mapInfo", true, false)]
    public class MapInfoRequest : ApiRequestBase
    {
        public bool IsUpdateOtherPlayerInfo { get; set; }

        public MovieEventType MovieEventType { get; set; }
    }
}