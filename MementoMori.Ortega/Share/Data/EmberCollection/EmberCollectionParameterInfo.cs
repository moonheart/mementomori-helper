using MementoMori.Ortega.Share.Data.Equipment;
using MementoMori.Ortega.Share.Master.Table;
using MessagePack;
using System.Collections.Generic;
using System.ComponentModel;

namespace MementoMori.Ortega.Share.Data.EmberCollection;

[MessagePackObject(true)]
public class EmberCollectionParameterInfo
{
    [Description("全キャラのベースパラメータ変化")]
    public List<BaseParameterChangeInfo> BaseParameterChangeInfos { get; set; }

    [Description("全キャラのバトルパラメータ変化")]
    public List<BattleParameterChangeInfo> BattleParameterChangeInfos { get; set; }

    public void Init()
    {
        BaseParameterChangeInfos = new List<BaseParameterChangeInfo>();
        BattleParameterChangeInfos = new List<BattleParameterChangeInfo>();
    }

    public void Clear()
    {
        BaseParameterChangeInfos?.Clear();
        BattleParameterChangeInfos?.Clear();
    }

    public void Setup(List<long> receivedRewardIdList)
    {
        if (receivedRewardIdList == null || receivedRewardIdList.Count == 0) return;
        foreach (var rewardId in receivedRewardIdList)
        {
            var mb = Masters.EmberCollectionTable.GetById(rewardId);
            if (mb?.ParameterRewardInfo == null) continue;
            if (mb.ParameterRewardInfo.BaseParameterChangeInfos != null)
            {
                BaseParameterChangeInfos.AddRange(mb.ParameterRewardInfo.BaseParameterChangeInfos);
            }
            if (mb.ParameterRewardInfo.BattleParameterChangeInfos != null)
            {
                BattleParameterChangeInfos.AddRange(mb.ParameterRewardInfo.BattleParameterChangeInfos);
            }
        }
    }
}
