using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.PictureBook;

[MessagePackObject(true)]
public class TransitionPanelPictureBookResponse : ApiResponseBase, IUserSyncApiResponse
{
    public UserSyncData UserSyncData { get; set; }
}
