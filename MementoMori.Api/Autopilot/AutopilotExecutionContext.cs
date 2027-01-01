using MementoMori.Api.Automation;

namespace MementoMori.Api.Autopilot;

/// <summary>
/// 当前正在被 AutopilotJob / RoutineJob 执行的上下文, 让 Handler 能拿到本次运行的步骤参数、
/// 策略级可选覆写配置以及取消令牌。
/// </summary>
public static class AutopilotExecutionContext
{
    private static readonly AsyncLocal<AutopilotConfig?> CurrentConfig = new();
    private static readonly AsyncLocal<CancellationToken> CurrentToken = new();
    private static readonly AsyncLocal<RoutineActionOverrides?> CurrentOverrides = new();

    public static bool IsActive => CurrentConfig.Value != null;
    public static AutopilotConfig? Config => CurrentConfig.Value;
    public static CancellationToken CancellationToken => CurrentToken.Value;
    public static RoutineActionOverrides? Overrides => CurrentOverrides.Value;

    public static IDisposable Begin(
        AutopilotConfig config,
        CancellationToken cancellationToken = default,
        RoutineActionOverrides? overrides = null)
    {
        var previousConfig = CurrentConfig.Value;
        var previousToken = CurrentToken.Value;
        var previousOverrides = CurrentOverrides.Value;
        CurrentConfig.Value = config;
        CurrentToken.Value = cancellationToken;
        CurrentOverrides.Value = overrides;
        return new Scope(previousConfig, previousToken, previousOverrides);
    }

    private sealed class Scope(
        AutopilotConfig? previousConfig,
        CancellationToken previousToken,
        RoutineActionOverrides? previousOverrides) : IDisposable
    {
        public void Dispose()
        {
            CurrentConfig.Value = previousConfig;
            CurrentToken.Value = previousToken;
            CurrentOverrides.Value = previousOverrides;
        }
    }
}
