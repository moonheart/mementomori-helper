using MementoMori.Api.Autopilot;
using MementoMori.Api.Handlers;
using MementoMori.Api.Models;

namespace MementoMori.Api.Services;

public sealed record OwnershipRule(string AutopilotStepKey, bool Partial);

public sealed record EffectiveActionItemDto(
    string ActionKey,
    bool Enabled,
    string State,
    string? DelegatedToStep);

public sealed record EffectiveSwitchItemDto(
    string SwitchKey,
    bool Enabled,
    string State,
    string? DelegatedToStep);

public sealed record EffectiveAutomationPlanDto(
    string? BlockReason,
    AccountExecutionInfo? RunningTask,
    bool AutopilotEnabled,
    List<EffectiveSwitchItemDto> SimpleSwitches,
    List<EffectiveActionItemDto> DailyActions,
    List<EffectiveActionItemDto> HourlyActions,
    List<string> ManualActions);

/// <summary>
/// 声明式自动化归属与执行计划服务:
/// 唯一维护“哪些日常动作与成长计划重叠”、计算前端展示的 EffectiveAutomationPlan，
/// 并为 DailyJob / HourlyJob 解析实际需要执行的 Handler 列表，避免 Handler 内部各自硬编码跳过规则。
/// </summary>
[RegisterSingleton]
[AutoConstructor]
public partial class AutomationPlanService
{
    private readonly PlayerSettingService _settings;
    private readonly AutopilotCapabilityService _capabilities;
    private readonly JobManagerService _jobs;
    private readonly AccountCoordinator _coordinator;

    /// <summary>
    /// 真正与 Autopilot 重叠的日常动作归属表。
    /// BossQuickBattle / BossHighSpeedBattle / InfiniteTower 属于每日免费扫荡/高速战斗，与推新主线/爬新塔互补，永不跳过。
    /// </summary>
    public static readonly IReadOnlyDictionary<string, OwnershipRule> ActionOwnership = new Dictionary<string, OwnershipRule>
    {
        ["AutoUseItems"] = new("AutoUseItems", Partial: false),
        ["CharacterRankUp"] = new("SmartRankUp", Partial: false),
        ["EquipmentReinforcement"] = new("AutoReinforceTeam", Partial: false),
        ["FreeGacha"] = new("AutoPullGacha", Partial: true),
    };

    /// <summary>基础开关对应的归属规则（用于设置页展示接管提示/置灰）.</summary>
    public static readonly IReadOnlyDictionary<string, OwnershipRule> SimpleSwitchOwnership = new Dictionary<string, OwnershipRule>
    {
        ["autoUseItems"] = new("AutoUseItems", Partial: false),
        ["autoRankUpCharacter"] = new("SmartRankUp", Partial: false),
        ["autoFreeGacha"] = new("AutoPullGacha", Partial: true),
    };

    public static readonly IReadOnlyList<string> ManualActionKeys = new[]
    {
        "BountyQuestRemake", "LegendInheritance", "MatchlessInheritance", "UseFriendCode"
    };

    public static bool IsFullyDelegated(string actionKey, AutopilotConfig autopilot)
    {
        if (!autopilot.Enabled || autopilot.Steps == null) return false;
        return ActionOwnership.TryGetValue(actionKey, out var rule)
               && !rule.Partial
               && autopilot.Steps.Contains(rule.AutopilotStepKey);
    }

    public static (string State, string? DelegatedToStep) EvaluateOwnership(
        bool enabled,
        OwnershipRule? rule,
        AutopilotConfig autopilot)
    {
        if (rule != null && autopilot.Enabled && autopilot.Steps != null && autopilot.Steps.Contains(rule.AutopilotStepKey))
        {
            if (!rule.Partial) return ("delegated", rule.AutopilotStepKey);
            return (enabled ? "partial" : "disabled", rule.AutopilotStepKey);
        }

        return (enabled ? "active" : "disabled", null);
    }

    public async Task<EffectiveAutomationPlanDto> BuildEffectivePlanAsync(long userId)
    {
        var autoJob = await _settings.GetAutoJobSettingsAsync(userId);
        var autopilot = await _capabilities.GetNormalizedConfigAsync(userId);
        var blockReason = await _jobs.GetAutomationBlockReasonAsync(userId);
        var running = _coordinator.GetCurrentOperation(userId);

        var disabledDaily = (autoJob.DisabledDailyActions ?? new()).ToHashSet();
        var disabledHourly = (autoJob.DisabledHourlyActions ?? new()).ToHashSet();

        var switchValues = new Dictionary<string, bool>
        {
            ["disableAll"] = autoJob.DisableAll,
            ["autoDungeonBattle"] = autoJob.AutoDungeonBattle,
            ["autoUseItems"] = autoJob.AutoUseItems,
            ["autoFreeGacha"] = autoJob.AutoFreeGacha,
            ["autoRankUpCharacter"] = autoJob.AutoRankUpCharacter,
        };

        var simpleSwitches = switchValues.Select(kv =>
        {
            SimpleSwitchOwnership.TryGetValue(kv.Key, out var rule);
            var (state, delegatedTo) = EvaluateOwnership(kv.Value, rule, autopilot);
            return new EffectiveSwitchItemDto(kv.Key, kv.Value, state, delegatedTo);
        }).ToList();

        List<EffectiveActionItemDto> BuildList(IEnumerable<string> keys, HashSet<string> disabledSet) =>
            keys.Distinct().Select(key =>
            {
                var enabled = !disabledSet.Contains(key);
                ActionOwnership.TryGetValue(key, out var rule);
                var (state, delegatedTo) = EvaluateOwnership(enabled, rule, autopilot);
                return new EffectiveActionItemDto(key, enabled, state, delegatedTo);
            }).ToList();

        return new EffectiveAutomationPlanDto(
            BlockReason: blockReason,
            RunningTask: running,
            AutopilotEnabled: autopilot.Enabled,
            SimpleSwitches: simpleSwitches,
            DailyActions: BuildList(GameActionRegistry.DefaultDailyActionKeys, disabledDaily),
            HourlyActions: BuildList(GameActionRegistry.DefaultHourlyActionKeys, disabledHourly),
            ManualActions: ManualActionKeys.ToList());
    }

    public async Task<(List<string> ActionKeys, List<string> DelegatedKeys)> ResolveRoutineActionKeysAsync(
        long userId,
        IEnumerable<string> defaultKeys,
        IEnumerable<string>? disabledKeys)
    {
        var autopilot = await _capabilities.GetNormalizedConfigAsync(userId);
        var disabled = (disabledKeys ?? Enumerable.Empty<string>()).ToHashSet();
        var resolved = new List<string>();
        var delegated = new List<string>();

        foreach (var key in defaultKeys)
        {
            if (disabled.Contains(key)) continue;
            if (IsFullyDelegated(key, autopilot))
            {
                if (!delegated.Contains(key)) delegated.Add(key);
                continue;
            }
            resolved.Add(key);
        }

        return (resolved, delegated);
    }
}
