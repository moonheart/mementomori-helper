using System.ComponentModel;

namespace MementoMori.Ortega.Share.Enums
{
	[Description("アイテム変換タイプ")]
	public enum ChangeItemType
	{
		[Description("販売")]
		Sell,
		[Description("ゴールド交換")]
		GoldExchange,
		[Description("リサイクルPt交換回数増加チケット変換")]
		RecyclePointTradeCountIncreaseTicket,
	}
}
