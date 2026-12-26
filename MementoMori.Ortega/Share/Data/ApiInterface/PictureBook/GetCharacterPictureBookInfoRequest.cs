using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.PictureBook;

[MessagePackObject(true)]
[OrtegaApi("pictureBook/getCharacterPictureBookInfo", true, false)]
public class GetCharacterPictureBookInfoRequest : ApiRequestBase
{
}
