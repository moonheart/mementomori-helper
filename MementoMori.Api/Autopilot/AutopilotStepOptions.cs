namespace MementoMori.Api.Autopilot;

/// <summary>每个成长步骤自己的参数; 老配置会从 AutopilotConfig 的全局字段迁移过来.</summary>
public class AutopilotStepOptions
{
    public AutoUseItemsStepOptions AutoUseItems { get; set; } = new();
    public AutoPullGachaStepOptions AutoPullGacha { get; set; } = new();
    public SmartRankUpStepOptions SmartRankUp { get; set; } = new();
    public AutoBuildTeamStepOptions AutoBuildTeam { get; set; } = new();
    public AutoFillLevelLinkStepOptions AutoFillLevelLink { get; set; } = new();
    public AutoLevelUpStepOptions AutoLevelUp { get; set; } = new();
    public AutoEquipBestStepOptions AutoEquipBest { get; set; } = new();
    public AutoReinforceTeamStepOptions AutoReinforceTeam { get; set; } = new();
    public AutoInheritanceStepOptions AutoInheritance { get; set; } = new();
    public AutoSphereStepOptions AutoSphere { get; set; } = new();
    public AutoClimbQuestStepOptions AutoClimbQuest { get; set; } = new();
    public AutoClimbTowerStepOptions AutoClimbTower { get; set; } = new();
}

/// <summary>开箱步骤参数: 物品白名单与 Settings->Resources (ItemsConfig.AutoUseItemTypes) 共用单一数据源.</summary>
public class AutoUseItemsStepOptions
{
    public int MaxIterations { get; set; } = 20;
}

public class AutoPullGachaStepOptions
{
    public bool UseTickets { get; set; } = true;
    public bool SpendFreeDiamonds { get; set; }
    public long DiamondReserve { get; set; } = 3000;
    public int MinPickupTier { get; set; } = 4;
    public long SurplusAbove { get; set; }
    public int MaxDraws { get; set; } = 20;
}

public class SmartRankUpStepOptions
{
    public bool AllowElementFodder { get; set; } = true;
    public int MaxRankUps { get; set; } = 40;
}

public class AutoBuildTeamStepOptions
{
    public List<string> Decks { get; set; } = new() {"Boss", "Auto", "Infinite"};
}

public class AutoFillLevelLinkStepOptions
{
    public bool AllowEvict { get; set; } = true;
    /// <summary>0 = 不限制</summary>
    public int MaxEvictions { get; set; }
}

public class AutoLevelUpStepOptions
{
    public bool UseRewardTickets { get; set; }
    public int MaxTickets { get; set; } = 50;
    public long GoldReserve { get; set; }
}

public class AutoEquipBestStepOptions
{
    /// <summary>新装备至少要比当前装备强多少 % 才换; 0 = 只要战力更高就换</summary>
    public int MinPowerGainPercent { get; set; }
}

public class AutoReinforceTeamStepOptions
{
    /// <summary>0 = 不限制</summary>
    public int MaxActions { get; set; }
    public long GoldReserve { get; set; }
}

public class AutoInheritanceStepOptions
{
    public List<string> Kinds { get; set; } = new() {"Legend", "Matchless"};
}

public class AutoSphereStepOptions
{
    public bool Combine { get; set; } = true;
    public bool UnlockSlots { get; set; } = true;
    public bool Socket { get; set; } = true;
    public long ComposeGoldReserve { get; set; } = 1_000_000;
    public int MaxComposeLevel { get; set; } = 5;
}

public class AutoClimbQuestStepOptions
{
    public int MaxFights { get; set; } = 60;
    public int MaxLosses { get; set; } = 3;
    public int FightDelayMs { get; set; } = 1500;
    /// <summary>0 = 不限制</summary>
    public long TargetQuestId { get; set; }
    public bool UploadClears { get; set; } = true;
}

public class AutoClimbTowerStepOptions
{
    public List<string> TowerTypes { get; set; } = new() {"Infinite", "Blue", "Red", "Green", "Yellow"};
    public int MaxFights { get; set; } = 60;
    public int MaxLosses { get; set; } = 3;
    public int FightDelayMs { get; set; } = 1500;
    public int ElementDailyLimit { get; set; } = 10;
    /// <summary>0 = 不限制; 对选中的每座塔生效</summary>
    public long TargetFloor { get; set; }
}
