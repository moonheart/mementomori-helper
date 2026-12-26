using System.ComponentModel;
using MementoMori.Ortega.Share.Enums;
using MementoMori.Ortega.Share.Utils;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.EventPortal;

[MessagePackObject(true)]
public class EventPortalVideoInfo : IHasStartEndTimeZone
{
    [Description("時間タイプ")]
    public StartEndTimeZoneType StartEndTimeZoneType { get; set; }

    [Description("再生回数更新頻度")]
    public int PlaybackUpdateFrequencySeconds { get; set; }

    [Description("動画開始日時")]
    public string StartTime { get; set; }

    [Description("動画終了日時")]
    public string EndTime { get; set; }

    [Description("タイトルテキストキー")]
    public string TitleTextKey { get; set; }
}
