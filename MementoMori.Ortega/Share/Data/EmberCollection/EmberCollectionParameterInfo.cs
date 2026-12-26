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
}
