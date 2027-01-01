namespace MementoMori.Api.Autopilot;

/// <summary>
/// 成长编排计划: 步骤顺序解析、旧配置兼容和配置清洗.
/// </summary>
public static class AutopilotPlan
{
    public const int CurrentVersion = 2;
    public static readonly List<string> CanonicalKeys = AutopilotJob.Steps.Select(AutopilotJob.Key).ToList();
    public static readonly HashSet<string> StepKeys = CanonicalKeys.ToHashSet();
    private static readonly HashSet<string> AllowedDecks = new() {"Boss", "Auto", "Infinite"};
    private static readonly HashSet<string> AllowedTowers = new() {"Infinite", "Blue", "Red", "Green", "Yellow"};
    private static readonly HashSet<string> AllowedInheritanceKinds = new() {"Legend", "Matchless"};

    /// <summary>允许在推图/爬塔后重复执行的步骤</summary>
    public static readonly List<Type> RepeatableTypes = new()
    {
        typeof(AutoLevelUpHandler), typeof(AutoEquipBestHandler), typeof(AutoReinforceTeamHandler)
    };

    public static readonly List<string> RepeatableKeys = RepeatableTypes.Select(AutopilotJob.Key).ToList();
    public static readonly HashSet<string> RepeatableKeySet = RepeatableKeys.ToHashSet();

    /// <summary>清洗未知步骤、重复项、参数并迁移旧全局字段; CustomOrder=false 时把顺序规整为默认顺序.</summary>
    public static void Normalize(AutopilotConfig config, AutopilotConfig? existing = null)
    {
        // 1) 老配置迁移: 全局字段 -> 对应步骤参数
        // 若数据库里已有 >= CurrentVersion 的配置且本次传入了 StepOptions，则以 StepOptions 为准，防止缺 Version 字段时被旧全局字段覆盖
        var hasIncomingStepOptions = config.StepOptions != null;
        config.StepOptions ??= new AutopilotStepOptions();
        var shouldMigrateLegacy = config.Version < CurrentVersion
                                  && !(existing != null && existing.Version >= CurrentVersion && hasIncomingStepOptions);
        if (shouldMigrateLegacy)
        {
            var gacha = config.StepOptions.AutoPullGacha ??= new AutoPullGachaStepOptions();
            gacha.SpendFreeDiamonds = config.GachaSpendDiamonds;
            gacha.DiamondReserve = config.GachaDiamondReserve;
            gacha.MinPickupTier = config.GachaMinPickupTier;
            gacha.SurplusAbove = config.GachaSurplusAbove;
            config.StepOptions.SmartRankUp ??= new SmartRankUpStepOptions();
            config.StepOptions.SmartRankUp.AllowElementFodder = config.RankUpWithFodder;
            config.StepOptions.AutoLevelUp ??= new AutoLevelUpStepOptions();
            config.StepOptions.AutoLevelUp.UseRewardTickets = config.UseRewardTickets;
            config.StepOptions.AutoClimbQuest ??= new AutoClimbQuestStepOptions();
            config.StepOptions.AutoClimbQuest.UploadClears = config.UploadClears;
        }
        config.Version = CurrentVersion;

        // 2) 保证各对象和列表不为 null
        var s = config.StepOptions;
        s.AutoUseItems ??= new AutoUseItemsStepOptions();
        s.AutoPullGacha ??= new AutoPullGachaStepOptions();
        s.SmartRankUp ??= new SmartRankUpStepOptions();
        s.AutoBuildTeam ??= new AutoBuildTeamStepOptions();
        s.AutoFillLevelLink ??= new AutoFillLevelLinkStepOptions();
        s.AutoLevelUp ??= new AutoLevelUpStepOptions();
        s.AutoEquipBest ??= new AutoEquipBestStepOptions();
        s.AutoReinforceTeam ??= new AutoReinforceTeamStepOptions();
        s.AutoInheritance ??= new AutoInheritanceStepOptions();
        s.AutoSphere ??= new AutoSphereStepOptions();
        s.AutoClimbQuest ??= new AutoClimbQuestStepOptions();
        s.AutoClimbTower ??= new AutoClimbTowerStepOptions();

        s.AutoUseItems.MaxIterations = Math.Clamp(s.AutoUseItems.MaxIterations, 1, 200);

        s.AutoPullGacha.DiamondReserve = Math.Max(0, s.AutoPullGacha.DiamondReserve);
        s.AutoPullGacha.MinPickupTier = Math.Clamp(s.AutoPullGacha.MinPickupTier, 0, 5);
        s.AutoPullGacha.SurplusAbove = Math.Max(0, s.AutoPullGacha.SurplusAbove);
        s.AutoPullGacha.MaxDraws = Math.Clamp(s.AutoPullGacha.MaxDraws, 1, 200);

        s.SmartRankUp.MaxRankUps = Math.Clamp(s.SmartRankUp.MaxRankUps, 1, 500);

        s.AutoBuildTeam.Decks ??= new List<string>();
        s.AutoBuildTeam.Decks = s.AutoBuildTeam.Decks.Where(AllowedDecks.Contains).Distinct().ToList();

        s.AutoFillLevelLink.MaxEvictions = Math.Clamp(s.AutoFillLevelLink.MaxEvictions, 0, 50);

        s.AutoLevelUp.MaxTickets = Math.Clamp(s.AutoLevelUp.MaxTickets, 0, 1000);
        s.AutoLevelUp.GoldReserve = Math.Max(0, s.AutoLevelUp.GoldReserve);

        s.AutoEquipBest.MinPowerGainPercent = Math.Clamp(s.AutoEquipBest.MinPowerGainPercent, 0, 100);

        s.AutoReinforceTeam.MaxActions = Math.Clamp(s.AutoReinforceTeam.MaxActions, 0, 5000);
        s.AutoReinforceTeam.GoldReserve = Math.Max(0, s.AutoReinforceTeam.GoldReserve);

        s.AutoInheritance.Kinds ??= new List<string>();
        s.AutoInheritance.Kinds = s.AutoInheritance.Kinds.Where(AllowedInheritanceKinds.Contains).Distinct().ToList();

        s.AutoSphere.ComposeGoldReserve = Math.Max(0, s.AutoSphere.ComposeGoldReserve);
        s.AutoSphere.MaxComposeLevel = Math.Clamp(s.AutoSphere.MaxComposeLevel, 1, 15);

        s.AutoClimbQuest.MaxFights = Math.Clamp(s.AutoClimbQuest.MaxFights, 1, 500);
        s.AutoClimbQuest.MaxLosses = Math.Clamp(s.AutoClimbQuest.MaxLosses, 1, 100);
        s.AutoClimbQuest.FightDelayMs = Math.Clamp(s.AutoClimbQuest.FightDelayMs, 0, 60000);
        s.AutoClimbQuest.TargetQuestId = Math.Max(0, s.AutoClimbQuest.TargetQuestId);

        s.AutoClimbTower.TowerTypes ??= new List<string>();
        s.AutoClimbTower.TowerTypes = s.AutoClimbTower.TowerTypes.Where(AllowedTowers.Contains).Distinct().ToList();
        s.AutoClimbTower.MaxFights = Math.Clamp(s.AutoClimbTower.MaxFights, 1, 500);
        s.AutoClimbTower.MaxLosses = Math.Clamp(s.AutoClimbTower.MaxLosses, 1, 100);
        s.AutoClimbTower.FightDelayMs = Math.Clamp(s.AutoClimbTower.FightDelayMs, 0, 60000);
        s.AutoClimbTower.ElementDailyLimit = Math.Clamp(s.AutoClimbTower.ElementDailyLimit, 1, 10);
        s.AutoClimbTower.TargetFloor = Math.Max(0, s.AutoClimbTower.TargetFloor);

        // 3) 回写旧全局字段, 让旧代码/旧模板继续一致
        config.GachaSpendDiamonds = s.AutoPullGacha.SpendFreeDiamonds;
        config.GachaDiamondReserve = s.AutoPullGacha.DiamondReserve;
        config.GachaMinPickupTier = s.AutoPullGacha.MinPickupTier;
        config.GachaSurplusAbove = s.AutoPullGacha.SurplusAbove;
        config.RankUpWithFodder = s.SmartRankUp.AllowElementFodder;
        config.UseRewardTickets = s.AutoLevelUp.UseRewardTickets;
        config.UploadClears = s.AutoClimbQuest.UploadClears;

        // 4) 步骤集合/顺序/重复组
        var raw = config.Steps ?? new List<string>();
        config.Steps = config.CustomOrder
            ? raw.Where(StepKeys.Contains).Distinct().ToList()
            : CanonicalKeys.Where(raw.Contains).ToList();

        if (config.RepeatAfterClimb != null)
        {
            config.RepeatAfterClimb = config.RepeatAfterClimb.Where(RepeatableKeySet.Contains).Distinct().ToList();
        }
    }

    public static List<string> ResolveEnabledKeys(AutopilotConfig config)
    {
        var raw = config.Steps ?? new List<string>();
        var enabled = raw.Where(StepKeys.Contains).Distinct().ToHashSet();
        if (!config.CustomOrder)
            return CanonicalKeys.Where(enabled.Contains).ToList();
        return raw.Where(enabled.Contains).Distinct().ToList();
    }

    public static List<Type> ResolveEnabledTypes(AutopilotConfig config)
    {
        var keys = ResolveEnabledKeys(config);
        return keys.Select(key => AutopilotJob.Steps.First(t => AutopilotJob.Key(t) == key)).ToList();
    }

    /// <summary>推图/爬塔后重复执行的步骤 (只重复已启用步骤).</summary>
    public static List<Type> ResolveRepeatTypes(AutopilotConfig config, List<Type> enabledTypes)
    {
        var enabledKeys = enabledTypes.Select(AutopilotJob.Key).ToHashSet();
        var repeatKeys = config.RepeatAfterClimb is null
            ? RepeatableKeys.Where(enabledKeys.Contains).ToList()
            : config.RepeatAfterClimb.Where(k => RepeatableKeySet.Contains(k) && enabledKeys.Contains(k)).Distinct().ToList();
        return repeatKeys.Select(key => AutopilotJob.Steps.First(t => AutopilotJob.Key(t) == key)).ToList();
    }
}
