using MementoMori.Ortega.Share.Data.DtoInfo;
using MementoMori.Ortega.Share.Data.EmberCollection;
using MementoMori.Ortega.Share.Data.Equipment;
using MessagePack;
using System.Collections.Generic;
using System.ComponentModel;

namespace MementoMori.Ortega.Share.Data.Character;

[MessagePackObject(true)]
public class CharacterParameterInfo : ICharacterParameterInfo
{
    [Description("全キャラのベースパラメータ変化")]
    public List<BaseParameterChangeInfo> AllCharacterBaseParameterChangeInfos { get; set; }

    [Description("全キャラのバトルパラメータ変化")]
    public List<BattleParameterChangeInfo> AllCharacterBattleParameterChangeInfos { get; set; }

    [Description("キャラごとのベースパラメータ変化")]
    public Dictionary<long, List<BaseParameterChangeInfo>> EachCharacterBaseParameterChangeInfoDict { get; set; }

    [Description("キャラごとのバトルパラメータ変化")]
    public Dictionary<long, List<BattleParameterChangeInfo>> EachCharacterBattleParameterChangeInfoDict { get; set; }
}
