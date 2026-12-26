using MementoMori.Ortega.Share.Data.EmberCollection;
using MementoMori.Ortega.Share.Data.Shop;
using MementoMori.Ortega.Share.Enums;
using MementoMori.Ortega.Share.Master.Attributes;
using MessagePack;
using System.Collections.Generic;
using System.ComponentModel;

namespace MementoMori.Ortega.Share.Master.Data
{
	[MessagePackObject(true)]
	[Description("種火収集")]
	public class EmberCollectionMB : MasterBookBase
	{
		[PropertyOrder(1)]
		[Description("必要種火収集Pt")]
		public long Value { get; }

		[PropertyOrder(2)]
		[Description("無料報酬タイプ")]
		public EmberCollectionRewardType RewardType { get; }

		[Nest(false, 0)]
		[PropertyOrder(3)]
		[Description("無料報酬アイテム")]
		public IReadOnlyList<RarityItem> RewardItemList { get; }

		[Nest(false, 0)]
		[PropertyOrder(4)]
		[Description("無料報酬パラメータ")]
		public EmberCollectionParameterRewardInfo ParameterRewardInfo { get; }

		[PropertyOrder(5)]
		[Description("有償パックのShopProductDefaultMBのID")]
		public long ShopProductDefaultId { get; }

		[PropertyOrder(6)]
		[Description("この要求値達成後に表示する要求値の上限")]
		public long DisplayValue { get; }

		[SerializationConstructor]
		public EmberCollectionMB(long id, bool? isIgnore, string memo, long value, EmberCollectionRewardType rewardType, IReadOnlyList<RarityItem> rewardItemList, EmberCollectionParameterRewardInfo parameterRewardInfo, long shopProductDefaultId, long displayValue)
			:base(id, isIgnore, memo)
		{
			Value = value;
			RewardType = rewardType;
			RewardItemList = rewardItemList;
			ParameterRewardInfo = parameterRewardInfo;
			ShopProductDefaultId = shopProductDefaultId;
			DisplayValue = displayValue;
		}

		public EmberCollectionMB() :base(0, false, "")
		{
		}
	}
}
