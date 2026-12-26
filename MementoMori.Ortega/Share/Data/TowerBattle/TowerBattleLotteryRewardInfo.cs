using MementoMori.Ortega.Share.Data.Item;
using MessagePack;

namespace MementoMori.Ortega.Share.Data.TowerBattle;

[MessagePackObject(true)]
public class TowerBattleLotteryRewardInfo
{
    public long Floor { get; set; }

    public List<UserItem> LotteryRewardItemList { get; set; }
}
