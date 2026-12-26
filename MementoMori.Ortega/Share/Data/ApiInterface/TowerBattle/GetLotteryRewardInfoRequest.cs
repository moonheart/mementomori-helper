using MementoMori.Ortega.Share.Enums;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.ApiInterface.TowerBattle;

[MessagePackObject(true)]
[OrtegaApi("towerBattle/getLotteryRewardInfo", true, false)]
public class GetLotteryRewardInfoRequest : ApiRequestBase
{
    public TowerType TowerType { get; set; }

    public long FloorUpper { get; set; }

    public long FloorLower { get; set; }
}
