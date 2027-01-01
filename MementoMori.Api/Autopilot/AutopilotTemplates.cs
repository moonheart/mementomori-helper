using Newtonsoft.Json;

namespace MementoMori.Api.Autopilot;

public sealed record AutopilotTemplateInfo(
    string Id,
    string Risk,
    string NameKey,
    string DescriptionKey,
    List<string> Steps,
    string DefaultCron,
    bool GachaSpendDiamonds,
    long GachaDiamondReserve,
    int GachaMinPickupTier,
    long GachaSurplusAbove,
    bool RankUpWithFodder,
    bool UseRewardTickets,
    bool UploadClears,
    List<string>? RepeatAfterClimb);

public sealed record TemplateParamChange(
    string StepKey,
    string ParamKey,
    string OldValue,
    string NewValue);

public sealed record AutopilotTemplatePreview(
    string TemplateId,
    List<string> StepsAdded,
    List<string> StepsRemoved,
    List<TemplateParamChange> ParameterChanges);

/// <summary>
/// 内置成长模板: 以 Overlay 方式应用到账号现有配置，保留用户的自定义安全红线 (金币保留/目标关/塔类型/开箱白名单等)，
/// 仅更新步骤集合、执行顺序、重复组和模板声明的风险策略参数。
/// </summary>
public static class AutopilotTemplates
{
    public const int CurrentVersion = 2;
    private const string DefaultCron = "0 30 * ? * *";

    // 默认模板包含开箱(自动用道具，受 ItemsConfig 白名单约束), 不包含装备继承(留给需要的人单独打开)
    private static readonly List<string> AllSteps = AutopilotPlan.CanonicalKeys.Where(k => k != "AutoInheritance").ToList();
    private static readonly List<string> RepeatAll = AutopilotPlan.RepeatableKeys.ToList();

    private static List<string> Without(params string[] keys) => AllSteps.Where(k => !keys.Contains(k)).ToList();

    public static readonly IReadOnlyList<AutopilotTemplateInfo> All = new List<AutopilotTemplateInfo>
    {
        new(
            Id: "steady",
            Risk: "safe",
            NameKey: "AP_TEMPLATE_STEADY_NAME",
            DescriptionKey: "AP_TEMPLATE_STEADY_DESC",
            Steps: AllSteps.ToList(),
            DefaultCron: DefaultCron,
            GachaSpendDiamonds: false,
            GachaDiamondReserve: 3000,
            GachaMinPickupTier: 4,
            GachaSurplusAbove: 0,
            RankUpWithFodder: false,
            UseRewardTickets: false,
            UploadClears: true,
            RepeatAfterClimb: RepeatAll.ToList()
        ),
        new(
            Id: "save_diamonds",
            Risk: "safe",
            NameKey: "AP_TEMPLATE_SAVE_DIAMONDS_NAME",
            DescriptionKey: "AP_TEMPLATE_SAVE_DIAMONDS_DESC",
            Steps: Without("AutoPullGacha"),
            DefaultCron: DefaultCron,
            GachaSpendDiamonds: false,
            GachaDiamondReserve: 3000,
            GachaMinPickupTier: 4,
            GachaSurplusAbove: 0,
            RankUpWithFodder: false,
            UseRewardTickets: false,
            UploadClears: true,
            RepeatAfterClimb: RepeatAll.ToList()
        ),
        new(
            Id: "growth_only",
            Risk: "safe",
            NameKey: "AP_TEMPLATE_GROWTH_ONLY_NAME",
            DescriptionKey: "AP_TEMPLATE_GROWTH_ONLY_DESC",
            Steps: Without("AutoClimbQuest", "AutoClimbTower"),
            DefaultCron: DefaultCron,
            GachaSpendDiamonds: false,
            GachaDiamondReserve: 3000,
            GachaMinPickupTier: 4,
            GachaSurplusAbove: 0,
            RankUpWithFodder: false,
            UseRewardTickets: false,
            UploadClears: true,
            RepeatAfterClimb: new List<string>()
        ),
        new(
            Id: "manual_team",
            Risk: "balanced",
            NameKey: "AP_TEMPLATE_MANUAL_TEAM_NAME",
            DescriptionKey: "AP_TEMPLATE_MANUAL_TEAM_DESC",
            Steps: Without("AutoBuildTeam"),
            DefaultCron: DefaultCron,
            GachaSpendDiamonds: false,
            GachaDiamondReserve: 3000,
            GachaMinPickupTier: 4,
            GachaSurplusAbove: 0,
            RankUpWithFodder: false,
            UseRewardTickets: false,
            UploadClears: true,
            RepeatAfterClimb: RepeatAll.ToList()
        ),
        new(
            Id: "sprint",
            Risk: "risky",
            NameKey: "AP_TEMPLATE_SPRINT_NAME",
            DescriptionKey: "AP_TEMPLATE_SPRINT_DESC",
            Steps: AllSteps.ToList(),
            DefaultCron: DefaultCron,
            GachaSpendDiamonds: true,
            GachaDiamondReserve: 0,
            GachaMinPickupTier: 4,
            GachaSurplusAbove: 0,
            RankUpWithFodder: true,
            UseRewardTickets: true,
            UploadClears: true,
            RepeatAfterClimb: RepeatAll.ToList()
        )
    };

    public static AutopilotTemplateInfo? Get(string id) =>
        All.FirstOrDefault(t => string.Equals(t.Id, id, StringComparison.OrdinalIgnoreCase));

    public static AutopilotConfig Apply(AutopilotTemplateInfo template) => ApplyOverlay(template, null);

    /// <summary>
    /// 在现有配置基础上叠加模板策略: 保留用户自定义的步骤级安全参数 (如金币保留/目标关卡/塔类型/配队目标) 与自定义 Cron，
    /// 仅覆盖模板明确声明的步骤集合、顺序、重复组和风险策略。
    /// </summary>
    private static readonly JsonSerializerSettings CloneSettings = new()
    {
        ObjectCreationHandling = ObjectCreationHandling.Replace
    };

    private static AutopilotConfig CloneConfig(AutopilotConfig source) =>
        JsonConvert.DeserializeObject<AutopilotConfig>(JsonConvert.SerializeObject(source), CloneSettings) ?? new AutopilotConfig();

    public static AutopilotConfig ApplyOverlay(AutopilotTemplateInfo template, AutopilotConfig? existing)
    {
        AutopilotConfig config;
        if (existing != null)
        {
            config = CloneConfig(existing);
            AutopilotPlan.Normalize(config);
        }
        else
        {
            config = new AutopilotConfig();
            AutopilotPlan.Normalize(config);
        }

        config.Version = AutopilotPlan.CurrentVersion;
        config.Enabled = true;
        if (string.IsNullOrWhiteSpace(config.Cron))
        {
            config.Cron = template.DefaultCron;
        }
        config.Steps = template.Steps.ToList();
        config.CustomOrder = true;
        config.TemplateId = template.Id;
        config.TemplateVersion = CurrentVersion;
        config.RepeatAfterClimb = template.RepeatAfterClimb?.ToList() ?? new List<string>();

        // 仅覆盖模板显式管理的风险策略参数，其他步骤安全参数保持不变
        var s = config.StepOptions;
        s.AutoPullGacha.SpendFreeDiamonds = template.GachaSpendDiamonds;
        s.AutoPullGacha.DiamondReserve = template.GachaDiamondReserve;
        s.AutoPullGacha.MinPickupTier = template.GachaMinPickupTier;
        s.AutoPullGacha.SurplusAbove = template.GachaSurplusAbove;
        s.SmartRankUp.AllowElementFodder = template.RankUpWithFodder;
        s.AutoLevelUp.UseRewardTickets = template.UseRewardTickets;
        s.AutoClimbQuest.UploadClears = template.UploadClears;

        AutopilotPlan.Normalize(config);
        return config;
    }

    public static AutopilotTemplatePreview PreviewOverlay(AutopilotTemplateInfo template, AutopilotConfig existing)
    {
        var before = CloneConfig(existing);
        AutopilotPlan.Normalize(before);
        var after = ApplyOverlay(template, before);

        var beforeSteps = before.Steps.ToHashSet();
        var afterSteps = after.Steps.ToHashSet();
        var added = after.Steps.Where(k => !beforeSteps.Contains(k)).ToList();
        var removed = before.Steps.Where(k => !afterSteps.Contains(k)).ToList();

        var changes = new List<TemplateParamChange>();
        void Compare<T>(string stepKey, string paramKey, T oldVal, T newVal)
        {
            if (!EqualityComparer<T>.Default.Equals(oldVal, newVal))
            {
                changes.Add(new TemplateParamChange(stepKey, paramKey, oldVal?.ToString() ?? "", newVal?.ToString() ?? ""));
            }
        }

        Compare("AutoPullGacha", "spendFreeDiamonds", before.StepOptions.AutoPullGacha.SpendFreeDiamonds, after.StepOptions.AutoPullGacha.SpendFreeDiamonds);
        Compare("AutoPullGacha", "diamondReserve", before.StepOptions.AutoPullGacha.DiamondReserve, after.StepOptions.AutoPullGacha.DiamondReserve);
        Compare("AutoPullGacha", "minPickupTier", before.StepOptions.AutoPullGacha.MinPickupTier, after.StepOptions.AutoPullGacha.MinPickupTier);
        Compare("AutoPullGacha", "surplusAbove", before.StepOptions.AutoPullGacha.SurplusAbove, after.StepOptions.AutoPullGacha.SurplusAbove);
        Compare("SmartRankUp", "allowElementFodder", before.StepOptions.SmartRankUp.AllowElementFodder, after.StepOptions.SmartRankUp.AllowElementFodder);
        Compare("AutoLevelUp", "useRewardTickets", before.StepOptions.AutoLevelUp.UseRewardTickets, after.StepOptions.AutoLevelUp.UseRewardTickets);
        Compare("AutoClimbQuest", "uploadClears", before.StepOptions.AutoClimbQuest.UploadClears, after.StepOptions.AutoClimbQuest.UploadClears);

        return new AutopilotTemplatePreview(template.Id, added, removed, changes);
    }
}
