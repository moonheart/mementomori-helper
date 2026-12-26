using MessagePack;
using System.Collections.Generic;

namespace MementoMori.Ortega.Share.Data.ApiInterface.PictureBook;

[MessagePackObject(true)]
public class GetCharacterPictureBookInfoResponse : ApiResponseBase
{
    public List<long> CollaboGachaAvailableCharacterIdList { get; set; }
}
