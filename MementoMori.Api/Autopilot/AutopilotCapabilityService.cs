using MementoMori.Api.Automation;
using MementoMori.Api.Handlers;
using MementoMori.Api.Services;

namespace MementoMori.Api.Autopilot;

/// <summary>
/// 成长计划配置读取与能力归属服务:
/// 优先从统一策略引擎 (AutomationRoutineService) 读取成长策略，同时向后兼容旧 autopilot 配置。
/// </summary>
[RegisterSingleton]
[AutoConstructor]
public partial class AutopilotCapabilityService
{
    private readonly PlayerSettingService _settings;
    private readonly AutomationRoutineService _routines;

    public async Task<AutopilotConfig> GetNormalizedConfigAsync(long userId)
    {
        var fromRoutine = await _routines.GetPrimaryGrowthAsAutopilotConfigAsync(userId);
        if (fromRoutine != null) return fromRoutine;

        var existing = await _settings.GetSettingWithFallbackAsync<AutopilotConfig>(userId, AutopilotJob.SettingKey);
        if (existing == null)
        {
            var fresh = new AutopilotConfig();
            AutopilotPlan.Normalize(fresh);
            return fresh;
        }

        var beforeVersion = existing.Version;
        AutopilotPlan.Normalize(existing);
        if (beforeVersion < AutopilotPlan.CurrentVersion)
        {
            await _settings.SaveSettingAsync(userId, AutopilotJob.SettingKey, existing);
        }

        return existing;
    }

    public Task<AutopilotConfig> GetConfigAsync(long userId) => GetNormalizedConfigAsync(userId);

    public Task<bool> OwnsAsync(long userId, string stepKey) =>
        _routines.AnyEnabledRoutineContainsStepAsync(userId, stepKey);

    public Task<bool> OwnsAsync<T>(long userId) where T : IGameActionHandler =>
        OwnsAsync(userId, GameActionRegistry.GetActionKey(typeof(T)));
}
