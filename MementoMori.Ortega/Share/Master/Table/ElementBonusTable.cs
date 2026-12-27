using MementoMori.Ortega.Share.Enums;
using MementoMori.Ortega.Share.Master.Data;

namespace MementoMori.Ortega.Share.Master.Table
{
	public class ElementBonusTable : TableBase<ElementBonusMB>
	{
		public ElementBonusMB GetByConditionTypeAndPhase(ElementBonusConditionType conditionType, ElementBonusPhaseType phase)
		{
			return GetArray().FirstOrDefault(x => x.ConditionType == conditionType && x.Phase == phase);
		}

		public ElementBonusTable()
		{
		}
	}
}
