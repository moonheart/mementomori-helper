using MementoMori.Api.Autopilot;
using MementoMori.Api.Handlers;
using Newtonsoft.Json;

namespace MementoMori.Api.Automation;

/// <summary>
/// 统一内置策略模板库: 覆盖日常收菜、定时收菜、多档位自动成长、晚间推图专场及 7 个限时玩法。
/// </summary>
public static class RoutineTemplates
{
    private static readonly JsonSerializerSettings CloneSettings = new()
    {
        ObjectCreationHandling = ObjectCreationHandling.Replace
    };

    private static readonly List<string> PureDailySteps = GameActionRegistry.DefaultDailyActionKeys
        .Where(k => k != "AutoUseItems" && k != "CharacterRankUp" && k != "EquipmentReinforcement")
        .Distinct()
        .ToList();

    private static readonly List<string> PureHourlySteps = GameActionRegistry.DefaultHourlyActionKeys
        .Where(k => k != "AutoUseItems")
        .Distinct()
        .ToList();

    private static readonly List<string> AllGrowthSteps = AutopilotPlan.CanonicalKeys
        .Where(k => k != "AutoInheritance")
        .ToList();

    private static readonly List<string> RepeatAll = AutopilotPlan.RepeatableKeys.ToList();

    private static List<string> GrowthWithPostClimb(params string[] exclude) =>
        AllGrowthSteps.Where(k => !exclude.Contains(k)).Concat(RepeatAll).ToList();

    private static List<string> GrowthWithout(params string[] exclude) =>
        AllGrowthSteps.Where(k => !exclude.Contains(k)).ToList();

    private static AutopilotStepOptions SteadyOptions() => new()
    {
        AutoPullGacha = new AutoPullGachaStepOptions { UseTickets = true, SpendFreeDiamonds = false, DiamondReserve = 3000, MinPickupTier = 4, SurplusAbove = 0, MaxDraws = 20 },
        SmartRankUp = new SmartRankUpStepOptions { AllowElementFodder = false, MaxRankUps = 40 },
        AutoLevelUp = new AutoLevelUpStepOptions { UseRewardTickets = false, MaxTickets = 50, GoldReserve = 0 },
        AutoClimbQuest = new AutoClimbQuestStepOptions { UploadClears = true }
    };

    private static AutopilotStepOptions SprintOptions() => new()
    {
        AutoPullGacha = new AutoPullGachaStepOptions { UseTickets = true, SpendFreeDiamonds = true, DiamondReserve = 0, MinPickupTier = 4, SurplusAbove = 0, MaxDraws = 20 },
        SmartRankUp = new SmartRankUpStepOptions { AllowElementFodder = true, MaxRankUps = 40 },
        AutoLevelUp = new AutoLevelUpStepOptions { UseRewardTickets = true, MaxTickets = 50, GoldReserve = 0 },
        AutoClimbQuest = new AutoClimbQuestStepOptions { UploadClears = true }
    };

    public static readonly IReadOnlyList<RoutineTemplateInfo> All = new List<RoutineTemplateInfo>
    {
        // 1) 收菜类
        new(
            Id: "daily_routine",
            Category: "routine",
            Risk: "safe",
            NameKey: "RT_TPL_DAILY_NAME",
            DescriptionKey: "RT_TPL_DAILY_DESC",
            DefaultCron: "0 50 4 ? * *",
            Steps: PureDailySteps,
            RepeatAfterClimb: new(),
            RecordSnapshot: false
        ),
        new(
            Id: "hourly_routine",
            Category: "routine",
            Risk: "safe",
            NameKey: "RT_TPL_HOURLY_NAME",
            DescriptionKey: "RT_TPL_HOURLY_DESC",
            DefaultCron: "0 30 0,4,8,12,16,20 ? * *",
            Steps: PureHourlySteps,
            RepeatAfterClimb: new(),
            RecordSnapshot: false
        ),

        // 2) 成长类
        new(
            Id: "growth_steady",
            Category: "growth",
            Risk: "safe",
            NameKey: "AP_TEMPLATE_STEADY_NAME",
            DescriptionKey: "AP_TEMPLATE_STEADY_DESC",
            DefaultCron: "0 30 * ? * *",
            Steps: GrowthWithPostClimb(),
            RepeatAfterClimb: new(),
            RecordSnapshot: true,
            StepOptions: SteadyOptions()
        ),
        new(
            Id: "growth_save_diamonds",
            Category: "growth",
            Risk: "safe",
            NameKey: "AP_TEMPLATE_SAVE_DIAMONDS_NAME",
            DescriptionKey: "AP_TEMPLATE_SAVE_DIAMONDS_DESC",
            DefaultCron: "0 30 * ? * *",
            Steps: GrowthWithPostClimb("AutoPullGacha"),
            RepeatAfterClimb: new(),
            RecordSnapshot: true,
            StepOptions: SteadyOptions()
        ),
        new(
            Id: "growth_only",
            Category: "growth",
            Risk: "safe",
            NameKey: "AP_TEMPLATE_GROWTH_ONLY_NAME",
            DescriptionKey: "AP_TEMPLATE_GROWTH_ONLY_DESC",
            DefaultCron: "0 30 * ? * *",
            Steps: GrowthWithout("AutoClimbQuest", "AutoClimbTower"),
            RepeatAfterClimb: new(),
            RecordSnapshot: true,
            StepOptions: SteadyOptions()
        ),
        new(
            Id: "growth_manual_team",
            Category: "growth",
            Risk: "balanced",
            NameKey: "AP_TEMPLATE_MANUAL_TEAM_NAME",
            DescriptionKey: "AP_TEMPLATE_MANUAL_TEAM_DESC",
            DefaultCron: "0 30 * ? * *",
            Steps: GrowthWithPostClimb("AutoBuildTeam"),
            RepeatAfterClimb: new(),
            RecordSnapshot: true,
            StepOptions: SteadyOptions()
        ),
        new(
            Id: "growth_sprint",
            Category: "growth",
            Risk: "risky",
            NameKey: "AP_TEMPLATE_SPRINT_NAME",
            DescriptionKey: "AP_TEMPLATE_SPRINT_DESC",
            DefaultCron: "0 30 * ? * *",
            Steps: GrowthWithPostClimb(),
            RepeatAfterClimb: new(),
            RecordSnapshot: true,
            StepOptions: SprintOptions()
        ),
        new(
            Id: "evening_climb",
            Category: "growth",
            Risk: "safe",
            NameKey: "RT_TPL_EVENING_CLIMB_NAME",
            DescriptionKey: "RT_TPL_EVENING_CLIMB_DESC",
            DefaultCron: "0 0 21 ? * *",
            Steps: new() { "AutoClimbQuest", "AutoClimbTower", "AutoLevelUp", "AutoEquipBest", "AutoReinforceTeam" },
            RepeatAfterClimb: new(),
            RecordSnapshot: true,
            StepOptions: SteadyOptions()
        ),

        // 3) 限时玩法类
        new(
            Id: "timed_pvp",
            Category: "timed",
            Risk: "safe",
            NameKey: "AUTO_CRON_PVP",
            DescriptionKey: "RT_TPL_TIMED_DESC",
            DefaultCron: "0 0 20 ? * *",
            Steps: new() { "ArenaPvp" },
            RepeatAfterClimb: new(),
            RecordSnapshot: false
        ),
        new(
            Id: "timed_legend_league",
            Category: "timed",
            Risk: "safe",
            NameKey: "AUTO_CRON_LEGEND_LEAGUE",
            DescriptionKey: "RT_TPL_TIMED_DESC",
            DefaultCron: "0 10 20 ? * *",
            Steps: new() { "LegendLeague" },
            RepeatAfterClimb: new(),
            RecordSnapshot: false
        ),
        new(
            Id: "timed_local_raid",
            Category: "timed",
            Risk: "safe",
            NameKey: "AUTO_CRON_LOCAL_RAID",
            DescriptionKey: "RT_TPL_TIMED_DESC",
            DefaultCron: "0 31 12,19 ? * *",
            Steps: new() { "LocalRaid" },
            RepeatAfterClimb: new(),
            RecordSnapshot: false
        ),
        new(
            Id: "timed_shop",
            Category: "timed",
            Risk: "safe",
            NameKey: "AUTO_CRON_BUY_SHOP_ITEM",
            DescriptionKey: "RT_TPL_TIMED_DESC",
            DefaultCron: "0 9 9,12,15,18 ? * *",
            Steps: new() { "ShopAutoBuy" },
            RepeatAfterClimb: new(),
            RecordSnapshot: false
        ),
        new(
            Id: "timed_guild_raid_open",
            Category: "timed",
            Risk: "safe",
            NameKey: "AUTO_CRON_OPEN_GUILD_RAID",
            DescriptionKey: "RT_TPL_TIMED_DESC",
            DefaultCron: "0 0 * ? * *",
            Steps: new() { "GuildRaidOpen" },
            RepeatAfterClimb: new(),
            RecordSnapshot: false
        ),
        new(
            Id: "timed_gacha_relic_change",
            Category: "timed",
            Risk: "safe",
            NameKey: "AUTO_CRON_CHANGE_GACHA_RELIC",
            DescriptionKey: "RT_TPL_TIMED_DESC",
            DefaultCron: "0 40 4 ? * MON",
            Steps: new() { "GachaRelicChange" },
            RepeatAfterClimb: new(),
            RecordSnapshot: false
        ),
        new(
            Id: "timed_gacha_relic_draw",
            Category: "timed",
            Risk: "safe",
            NameKey: "AUTO_CRON_DRAW_GACHA_RELIC",
            DescriptionKey: "RT_TPL_TIMED_DESC",
            DefaultCron: "0 0 6 ? * SUN",
            Steps: new() { "GachaRelicDraw" },
            RepeatAfterClimb: new(),
            RecordSnapshot: false
        )
    };

    public static RoutineTemplateInfo? Get(string id) =>
        All.FirstOrDefault(t => string.Equals(t.Id, id, StringComparison.OrdinalIgnoreCase));

    public static AutomationRoutine Instantiate(RoutineTemplateInfo template, string? customId = null)
    {
        var opts = template.StepOptions != null
            ? JsonConvert.DeserializeObject<AutopilotStepOptions>(JsonConvert.SerializeObject(template.StepOptions), CloneSettings) ?? new AutopilotStepOptions()
            : new AutopilotStepOptions();

        var routine = new AutomationRoutine
        {
            Id = string.IsNullOrWhiteSpace(customId) ? $"{template.Id}-{Guid.NewGuid().ToString("N")[..6]}" : customId,
            Name = "",
            NameKey = template.NameKey,
            Category = template.Category,
            Enabled = true,
            Cron = template.DefaultCron,
            Steps = template.Steps.ToList(),
            RepeatAfterClimb = template.RepeatAfterClimb.ToList(),
            RecordSnapshot = template.RecordSnapshot,
            StepOptions = opts,
            TemplateId = template.Id
        };
        AutomationRoutineService.NormalizeRoutine(routine);
        return routine;
    }
}
