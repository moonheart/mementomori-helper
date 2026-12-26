using System.ComponentModel;

namespace MementoMori.Ortega.Share.Enums
{
	[Description("ランクアップ·タイプ")]
	public enum RankUpType
	{
		[Description("None")]
		None,
		[Description("同一属性")]
		ElementType,
		[Description("同じキャラクターID")]
		SameName,
		[Description("基本4属性(藍/紅/翠/黄)のキャラクター")]
		DefaultElement,
		[Description("アイテム")]
		Item,
	}
}
