using MementoMori.Ortega.Share.Data.Gvg;
using MementoMori.Ortega.Share.Data.Item;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.LocalGvg;

[MessagePackObject(true)]
public class GetLocalGvgCastleInfoDialogDataResponse : ApiResponseBase
{
    public RecordInfo BeforeAttackerParty { get; set; }

    public RecordInfo BeforeReceiverParty { get; set; }

    public List<CastleBattleHistoryInfo> CastleBattleHistoryInfos { get; set; }

    public List<UserItem> CastleLotteryRewardItemList { get; set; }
}
