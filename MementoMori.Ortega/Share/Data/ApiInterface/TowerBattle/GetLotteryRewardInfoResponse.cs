using MementoMori.Ortega.Share.Data.TowerBattle;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.TowerBattle;

[MessagePackObject(true)]
public class GetLotteryRewardInfoResponse : ApiResponseBase
{
    public List<TowerBattleLotteryRewardInfo> LotteryRewardInfoList { get; set; }
}
