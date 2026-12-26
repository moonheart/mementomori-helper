using System.ComponentModel;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.EventPortal;

[MessagePackObject(true)]
public class OutsideEventPortalBannerInfo
{
    [Description("イベントグループID")]
    public long EventGroupId { get; set; }

    [Description("イベントポータルバナー情報")]
    public EventPortalBannerInfo EventPortalBannerInfo { get; set; }

    [Description("タイトル画像ID")]
    public long TitleImageId { get; set; }

    [Description("タイトル名(TextResourceのStringKey)")]
    public string TitleTextKey { get; set; }
}
