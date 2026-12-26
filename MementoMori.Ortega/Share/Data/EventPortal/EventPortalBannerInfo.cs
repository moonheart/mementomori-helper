using System.ComponentModel;
using MementoMori.Ortega.Share.Data.MyPage;
using MementoMori.Ortega.Share.Enums;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.EventPortal;

[MessagePackObject(true)]
public class EventPortalBannerInfo
{
    [Description("バッジタイプ")]
    public BadgeType BadgeType { get; set; }

    [Description("バナー画像ID")]
    public long BannerImageId { get; set; }

    [Description("表示終了日時")]
    public long DisplayEndTimeStamp { get; set; }

    [Description("終了日時")]
    public long EndTimeStamp { get; set; }

    [Description("EventBannerMBのID")]
    public long EventBannerId { get; set; }

    [Description("アイコン名")]
    public string IconStringKey { get; set; }

    [Description("バッジを点灯させるか")]
    public bool IsDisplayBadge { get; set; }

    [Description("開放されているか")]
    public bool IsOpen { get; set; }

    [Description("ソート順")]
    public int SortOrder { get; set; }

    [Description("開始日時")]
    public long StartTimeStamp { get; set; }

    [Description("遷移タイプ")]
    public TransferDetailInfo TransferDetailInfo { get; set; }

    [Description("残り日数表示")]
    public bool IsRemainingDaysDisplayed { get; set; }

    [Description("イベント挑戦終了日時")]
    public long EventChallengeEndTimeStamp { get; set; }
}
