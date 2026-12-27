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

    public void Init()
    {
        AllCharacterBaseParameterChangeInfos = new List<BaseParameterChangeInfo>();
        AllCharacterBattleParameterChangeInfos = new List<BattleParameterChangeInfo>();
        EachCharacterBaseParameterChangeInfoDict = new Dictionary<long, List<BaseParameterChangeInfo>>();
        EachCharacterBattleParameterChangeInfoDict = new Dictionary<long, List<BattleParameterChangeInfo>>();
    }

    public void Clear()
    {
        AllCharacterBaseParameterChangeInfos?.Clear();
        AllCharacterBattleParameterChangeInfos?.Clear();
        EachCharacterBaseParameterChangeInfoDict?.Clear();
        EachCharacterBattleParameterChangeInfoDict?.Clear();
    }

    public void Setup(List<UserCharacterCollectionDtoInfo> userCharacterCollectionDtoInfos, List<long> receivedEmberCollectionRewardIdList)
    {
        if (userCharacterCollectionDtoInfos != null)
        {
            var collectionInfo = new CharacterCollectionParameterInfo();
            collectionInfo.Init();
            collectionInfo.Setup(userCharacterCollectionDtoInfos);
            AllCharacterBaseParameterChangeInfos.AddRange(collectionInfo.AllCharacterBaseParameterChangeInfos);
            AllCharacterBattleParameterChangeInfos.AddRange(collectionInfo.AllCharacterBattleParameterChangeInfos);
            foreach (var kv in collectionInfo.EachCharacterBaseParameterChangeInfoDict)
            {
                EachCharacterBaseParameterChangeInfoDict[kv.Key] = kv.Value;
            }
            foreach (var kv in collectionInfo.EachCharacterBattleParameterChangeInfoDict)
            {
                EachCharacterBattleParameterChangeInfoDict[kv.Key] = kv.Value;
            }
        }

        if (receivedEmberCollectionRewardIdList != null && receivedEmberCollectionRewardIdList.Count > 0)
        {
            var emberInfo = new EmberCollectionParameterInfo();
            emberInfo.Init();
            emberInfo.Setup(receivedEmberCollectionRewardIdList);
            AllCharacterBaseParameterChangeInfos.AddRange(emberInfo.BaseParameterChangeInfos);
            AllCharacterBattleParameterChangeInfos.AddRange(emberInfo.BattleParameterChangeInfos);
        }
    }
}
