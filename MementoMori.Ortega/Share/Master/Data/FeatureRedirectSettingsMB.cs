using MementoMori.Ortega.Share.Data.MyPage;
using MementoMori.Ortega.Share.Enums;
using MementoMori.Ortega.Share.Master.Attributes;
using MessagePack;
using System.ComponentModel;

namespace MementoMori.Ortega.Share.Master.Data
{
	[MessagePackObject(true)]
	[Description("機能リダイレクト設定MB")]
	public class FeatureRedirectSettingsMB : MasterBookBase
	{
		[PropertyOrder(1)]
		[Description("テキスト")]
		public string TextKey { get; }

		[PropertyOrder(2)]
		[Description("機能リダイレクト設定の表示タイプ")]
		public FeatureRedirectDisplayType DisplayType { get; }

		[Nest(false, 0)]
		[PropertyOrder(3)]
		[Description("遷移タイプ")]
		public TransferDetailInfo TransferDetailInfo { get; }

		[PropertyOrder(4)]
		[Description("表示優先度")]
		public int SortOrder { get; }

		[SerializationConstructor]
		public FeatureRedirectSettingsMB(long id, bool? isIgnore, string memo, string textKey, FeatureRedirectDisplayType displayType, TransferDetailInfo transferDetailInfo, int sortOrder)
			:base(id, isIgnore, memo)
		{
			TextKey = textKey;
			DisplayType = displayType;
			TransferDetailInfo = transferDetailInfo;
			SortOrder = sortOrder;
		}

		public FeatureRedirectSettingsMB() :base(0, false, "")
		{
		}
	}
}
