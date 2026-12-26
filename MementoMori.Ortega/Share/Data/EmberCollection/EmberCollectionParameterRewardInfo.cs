using MementoMori.Ortega.Share.Data.Equipment;
using MementoMori.Ortega.Share.Master.Attributes;
using MessagePack;
using System.Collections.Generic;
using System.ComponentModel;

namespace MementoMori.Ortega.Share.Data.EmberCollection;

[MessagePackObject(true)]
[Description("種火収集パラメータ報酬")]
public class EmberCollectionParameterRewardInfo
{
    [Nest(true, 1)]
    [PropertyOrder(1)]
    [Description("ベースパラメータ効果")]
    public IReadOnlyList<BaseParameterChangeInfo> BaseParameterChangeInfos { get; set; }

    [Nest(true, 1)]
    [PropertyOrder(2)]
    [Description("バトルパラメータ効果")]
    public IReadOnlyList<BattleParameterChangeInfo> BattleParameterChangeInfos { get; set; }
}
