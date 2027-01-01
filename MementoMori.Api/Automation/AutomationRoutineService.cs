using MementoMori.Api.Autopilot;
using MementoMori.Api.Handlers;
using MementoMori.Api.Models;
using MementoMori.Api.Services;

namespace MementoMori.Api.Automation;

/// <summary>
/// 统一自动化策略存储、旧配置一次性迁移、动作目录和配置清洗服务。
/// </summary>
[RegisterSingleton]
[AutoConstructor]
public partial class AutomationRoutineService
{
    private readonly PlayerSettingService _settings;

    private static readonly HashSet<string> RiskyKeys = new() { "AutoPullGacha", "AutoBuildTeam", "SmartRankUp" };
    private static readonly HashSet<string> TimedKeys = new()
    {
        "ArenaPvp", "LegendLeague", "LocalRaid", "ShopAutoBuy",
        "GuildRaidOpen", "GachaRelicChange", "GachaRelicDraw"
    };
    private static readonly HashSet<string> ManualKeys = new()
    {
        "BountyQuestRemake", "LegendInheritance", "MatchlessInheritance", "UseFriendCode"
    };

    private static readonly HashSet<string> OverrideSupportedKeys = new()
    {
        "LocalRaid", "ArenaPvp", "LegendLeague"
    };

    private static readonly Dictionary<string, string> ActionSettingsTabs = new()
    {
        ["ArenaPvp"] = "battle",
        ["LegendLeague"] = "battle",
        ["DungeonBattle"] = "battle",
        ["ShopAutoBuy"] = "resources",
        ["FreeGacha"] = "resources",
        ["GachaRelicChange"] = "resources",
        ["GachaRelicDraw"] = "resources",
        ["AutoUseItems"] = "resources",
        ["FriendManage"] = "social",
        ["LocalRaid"] = "social",
        ["BountyQuestDispatch"] = "social",
        ["BountyQuestReward"] = "social",
        ["GuildTower"] = "account",
    };

    public static List<RoutineActionCatalogItem> GetActionCatalog()
    {
        var items = new List<RoutineActionCatalogItem>();
        var added = new HashSet<string>();

        void Add(string key, string category)
        {
            if (!added.Add(key) || GameActionRegistry.GetMetadata(key) == null) return;
            var hasOptions = AutopilotPlan.StepKeys.Contains(key);
            var repeatable = AutopilotPlan.RepeatableKeySet.Contains(key);
            var risky = RiskyKeys.Contains(key);
            var supportsOverride = OverrideSupportedKeys.Contains(key);
            ActionSettingsTabs.TryGetValue(key, out var settingsTab);
            items.Add(new RoutineActionCatalogItem(key, category, hasOptions, repeatable, risky, supportsOverride, settingsTab));
        }

        foreach (var k in AutopilotPlan.CanonicalKeys) Add(k, "growth");
        foreach (var k in GameActionRegistry.DefaultDailyActionKeys) Add(k, "daily");
        foreach (var k in GameActionRegistry.DefaultHourlyActionKeys) Add(k, "daily");
        foreach (var k in TimedKeys) Add(k, "timed");
        foreach (var k in ManualKeys) Add(k, "manual");

        return items;
    }

    public static void NormalizeRoutine(AutomationRoutine routine)
    {
        if (string.IsNullOrWhiteSpace(routine.Id))
            routine.Id = $"custom-{Guid.NewGuid().ToString("N")[..8]}";
        routine.Category = routine.Category is "routine" or "growth" or "timed" or "custom"
            ? routine.Category
            : "custom";
        routine.Cron = string.IsNullOrWhiteSpace(routine.Cron) ? "0 30 * ? * *" : routine.Cron.Trim();

        // 允许同一动作在列表中多次出现（所见即所得，按列表顺序严格执行）
        routine.Steps = (routine.Steps ?? new List<string>())
            .Where(k => GameActionRegistry.GetMetadata(k) != null)
            .ToList();

        // 兼容迁移: 若旧策略里配置了 RepeatAfterClimb，将其直接展开到 Steps 末尾并清空 RepeatAfterClimb
        if (routine.RepeatAfterClimb is { Count: > 0 })
        {
            var hasClimb = routine.Steps.Any(k => k is "AutoClimbQuest" or "AutoClimbTower");
            if (hasClimb)
            {
                var stepSet = routine.Steps.ToHashSet();
                foreach (var repeatKey in routine.RepeatAfterClimb.Distinct())
                {
                    if (AutopilotPlan.RepeatableKeySet.Contains(repeatKey) && stepSet.Contains(repeatKey))
                    {
                        routine.Steps.Add(repeatKey);
                    }
                }
            }
            routine.RepeatAfterClimb = new List<string>();
        }
        else
        {
            routine.RepeatAfterClimb = new List<string>();
        }

        // 复用 AutopilotPlan.Normalize 清洗本策略独立的 StepOptions
        var proxy = new AutopilotConfig
        {
            Version = AutopilotPlan.CurrentVersion,
            StepOptions = routine.StepOptions ?? new AutopilotStepOptions()
        };
        AutopilotPlan.Normalize(proxy);
        routine.StepOptions = proxy.StepOptions;
    }

    public static void NormalizeSet(AutomationRoutineSet set)
    {
        set.Version = AutomationRoutineSet.CurrentVersion;
        set.Routines ??= new List<AutomationRoutine>();
        var seenIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var r in set.Routines)
        {
            NormalizeRoutine(r);
            while (!seenIds.Add(r.Id))
            {
                r.Id = $"{r.Id}-{Guid.NewGuid().ToString("N")[..4]}";
            }
        }
    }

    /// <summary>
    /// 读取账号的统一策略集合；首次访问时自动从旧的 AutoJobModel + AutopilotConfig 无损迁移并落库。
    /// </summary>
    public async Task<AutomationRoutineSet> GetOrMigrateAsync(long userId)
    {
        var existing = await _settings.GetSettingWithFallbackAsync<AutomationRoutineSet>(userId, AutomationRoutineSet.SettingKey);
        if (existing != null && existing.Routines != null && existing.Routines.Count > 0)
        {
            NormalizeSet(existing);
            return existing;
        }

        var autoJob = await _settings.GetAutoJobSettingsAsync(userId);
        var legacyAutopilot = await _settings.GetSettingWithFallbackAsync<AutopilotConfig>(userId, AutopilotJob.SettingKey);
        if (legacyAutopilot != null) AutopilotPlan.Normalize(legacyAutopilot);

        var migrated = BuildFromLegacy(autoJob, legacyAutopilot);
        NormalizeSet(migrated);
        await _settings.SaveSettingAsync(userId, AutomationRoutineSet.SettingKey, migrated);
        return migrated;
    }

    public static AutomationRoutineSet BuildFromLegacy(GameConfig.AutoJobModel autoJob, AutopilotConfig? autopilot)
    {
        var routines = new List<AutomationRoutine>();
        var disabledDaily = (autoJob.DisabledDailyActions ?? new()).ToHashSet();
        var disabledHourly = (autoJob.DisabledHourlyActions ?? new()).ToHashSet();

        var growthSteps = autopilot != null
            ? AutopilotPlan.ResolveEnabledKeys(autopilot)
            : new List<string>();
        var growthEnabled = autopilot is { Enabled: true } && growthSteps.Count > 0;

        bool OwnedByGrowth(string actionKey) =>
            growthEnabled
            && AutomationPlanService.ActionOwnership.TryGetValue(actionKey, out var rule)
            && !rule.Partial
            && growthSteps.Contains(rule.AutopilotStepKey);

        // 1) 每日收菜策略
        var dailySteps = GameActionRegistry.DefaultDailyActionKeys
            .Where(k => !disabledDaily.Contains(k) && !OwnedByGrowth(k))
            .Where(k => k != "DungeonBattle" || autoJob.AutoDungeonBattle)
            .Where(k => k != "AutoUseItems" || autoJob.AutoUseItems)
            .Where(k => k != "FreeGacha" || autoJob.AutoFreeGacha)
            .Where(k => k != "CharacterRankUp" || autoJob.AutoRankUpCharacter)
            .Distinct()
            .ToList();
        routines.Add(new AutomationRoutine
        {
            Id = "daily",
            Name = "",
            NameKey = "RT_TPL_DAILY_NAME",
            Category = "routine",
            Enabled = true,
            Cron = string.IsNullOrWhiteSpace(autoJob.DailyJobCron) ? "0 50 4 ? * *" : autoJob.DailyJobCron,
            Steps = dailySteps,
            TemplateId = "daily_routine"
        });

        // 2) 定时收菜策略 (原每小时任务)
        var hourlySteps = GameActionRegistry.DefaultHourlyActionKeys
            .Where(k => !disabledHourly.Contains(k) && !OwnedByGrowth(k))
            .Where(k => k != "AutoUseItems" || autoJob.AutoUseItems)
            .Where(k => k != "FreeGacha" || autoJob.AutoFreeGacha)
            .Distinct()
            .ToList();
        routines.Add(new AutomationRoutine
        {
            Id = "hourly",
            Name = "",
            NameKey = "RT_TPL_HOURLY_NAME",
            Category = "routine",
            Enabled = true,
            Cron = string.IsNullOrWhiteSpace(autoJob.HourlyJobCron) ? "0 30 0,4,8,12,16,20 ? * *" : autoJob.HourlyJobCron,
            Steps = hourlySteps,
            TemplateId = "hourly_routine"
        });

        // 3) 自动成长策略 (若老配置 Enabled=true 但 Steps 为空，不自动替用户打开默认步骤)
        var growthRoutine = new AutomationRoutine
        {
            Id = "growth",
            Name = "",
            NameKey = "AP_TITLE",
            Category = "growth",
            Enabled = growthEnabled,
            Cron = string.IsNullOrWhiteSpace(autopilot?.Cron) ? "0 30 * ? * *" : autopilot!.Cron,
            Steps = growthSteps.Count > 0 ? growthSteps : RoutineTemplates.Get("growth_steady")!.Steps.ToList(),
            RepeatAfterClimb = autopilot?.RepeatAfterClimb?.ToList() ?? AutopilotPlan.RepeatableKeys.ToList(),
            RecordSnapshot = true,
            StepOptions = autopilot?.StepOptions ?? new AutopilotStepOptions(),
            TemplateId = autopilot?.TemplateId ?? "growth_steady"
        };
        routines.Add(growthRoutine);

        // 4) 7 个限时玩法策略
        void AddTimed(string id, string nameKey, bool enabled, string cron, string defaultCron, string actionKey, string templateId)
        {
            routines.Add(new AutomationRoutine
            {
                Id = id,
                Name = "",
                NameKey = nameKey,
                Category = "timed",
                Enabled = enabled,
                Cron = string.IsNullOrWhiteSpace(cron) ? defaultCron : cron,
                Steps = new() { actionKey },
                TemplateId = templateId
            });
        }

        AddTimed("pvp", "AUTO_CRON_PVP", autoJob.AutoPvp, autoJob.PvpJobCron, "0 0 20 ? * *", "ArenaPvp", "timed_pvp");
        AddTimed("legend_league", "AUTO_CRON_LEGEND_LEAGUE", autoJob.AutoLegendLeague, autoJob.LegendLeagueJobCron, "0 10 20 ? * *", "LegendLeague", "timed_legend_league");
        AddTimed("local_raid", "AUTO_CRON_LOCAL_RAID", autoJob.AutoLocalRaid, autoJob.AutoLocalRaidJobCron, "0 31 12,19 ? * *", "LocalRaid", "timed_local_raid");
        AddTimed("shop", "AUTO_CRON_BUY_SHOP_ITEM", autoJob.AutoBuyShopItem, autoJob.AutoBuyShopItemJobCron, "0 9 9,12,15,18 ? * *", "ShopAutoBuy", "timed_shop");
        AddTimed("guild_raid_open", "AUTO_CRON_OPEN_GUILD_RAID", autoJob.AutoOpenGuildRaid, autoJob.GuildRaidBossReleaseCron, "0 0 * ? * *", "GuildRaidOpen", "timed_guild_raid_open");
        AddTimed("gacha_relic_change", "AUTO_CRON_CHANGE_GACHA_RELIC", autoJob.AutoChangeGachaRelic, autoJob.AutoChangeGachaRelicJobCron, "0 40 4 ? * MON", "GachaRelicChange", "timed_gacha_relic_change");
        AddTimed("gacha_relic_draw", "AUTO_CRON_DRAW_GACHA_RELIC", autoJob.AutoDrawGachaRelic, autoJob.AutoDrawGachaRelicJobCron, "0 0 6 ? * SUN", "GachaRelicDraw", "timed_gacha_relic_draw");

        return new AutomationRoutineSet { Routines = routines };
    }

    public async Task<AutomationRoutineSet> SaveSetAsync(long userId, AutomationRoutineSet set)
    {
        NormalizeSet(set);
        await _settings.SaveSettingAsync(userId, AutomationRoutineSet.SettingKey, set);
        return set;
    }

    public async Task<bool> AnyEnabledRoutineContainsStepAsync(long userId, string stepKey)
    {
        var set = await GetOrMigrateAsync(userId);
        return set.Routines.Any(r => r.Enabled && r.Steps.Contains(stepKey));
    }

    public async Task<AutopilotConfig?> GetPrimaryGrowthAsAutopilotConfigAsync(long userId)
    {
        var set = await GetOrMigrateAsync(userId);
        var growth = set.Routines.FirstOrDefault(r => r.Category == "growth" && r.Enabled)
                     ?? set.Routines.FirstOrDefault(r => r.Category == "growth");
        if (growth == null) return null;
        return ToSyntheticAutopilotConfig(growth);
    }

    public static AutopilotConfig ToSyntheticAutopilotConfig(AutomationRoutine routine)
    {
        var cfg = new AutopilotConfig
        {
            Version = AutopilotPlan.CurrentVersion,
            Enabled = routine.Enabled,
            Cron = routine.Cron,
            Steps = routine.Steps.ToList(),
            CustomOrder = true,
            TemplateId = routine.TemplateId,
            RepeatAfterClimb = routine.RepeatAfterClimb.ToList(),
            StepOptions = routine.StepOptions ?? new AutopilotStepOptions()
        };
        AutopilotPlan.Normalize(cfg);
        return cfg;
    }
}
