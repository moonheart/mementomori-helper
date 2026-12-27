using MementoMori.Ortega.Share.Data.Gvg;
using MementoMori.Ortega.Share.Data.Item;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.GlobalGvg;

[MessagePackObject(true)]
public class GetGlobalGvgCastleInfoDialogDataResponse : ApiResponseBase
{
    public RecordInfo BeforeAttackerParty { get; set; }

    public RecordInfo BeforeReceiverParty { get; set; }

    public List<CastleBattleHistoryInfo> CastleBattleHistoryInfos { get; set; }

    public List<UserItem> CastleLotteryRewardItemList { get; set; }
}
