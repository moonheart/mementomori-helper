using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.PictureBook;

[MessagePackObject(true)]
[OrtegaApi("pictureBook/transitionPanelPictureBook", true, false)]
public class TransitionPanelPictureBookRequest : ApiRequestBase
{
}
