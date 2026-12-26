using MementoMori.Ortega.Share.Data.Equipment;
using System.Collections.Generic;
using System.ComponentModel;

namespace MementoMori.Ortega.Share.Data.Character;

public interface ICharacterParameterInfo
{
    [Description("全キャラのベースパラメータ変化")]
    List<BaseParameterChangeInfo> AllCharacterBaseParameterChangeInfos { get; }

    [Description("全キャラのバトルパラメータ変化")]
    List<BattleParameterChangeInfo> AllCharacterBattleParameterChangeInfos { get; }

    [Description("キャラごとのベースパラメータ変化")]
    Dictionary<long, List<BaseParameterChangeInfo>> EachCharacterBaseParameterChangeInfoDict { get; }

    [Description("キャラごとのバトルパラメータ変化")]
    Dictionary<long, List<BattleParameterChangeInfo>> EachCharacterBattleParameterChangeInfoDict { get; }
}
