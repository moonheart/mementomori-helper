using MementoMori.Api.Autopilot;
using MementoMori.Api.Handlers;
using MementoMori.Api.Infrastructure;
using MementoMori.Api.Jobs;
using MementoMori.Api.Services;
using Quartz;

namespace MementoMori.Api.Automation;

/// <summary>
/// 统一策略执行 Job: 所有每日收菜、定时收菜、自动成长、限时玩法及自定义策略均通过此 Job 调度执行。
/// 每条策略携带自己独立的 StepOptions 上下文，实现“白天保守 / 晚上冲刺”等灵活组合。
/// </summary>
[DisallowConcurrentExecution]
public class RoutineJob : AccountJobBase
{
    private readonly AutomationRoutineService _routines;
    private readonly ActionExecutor _executor;
    private readonly GrowthTracker _tracker;
    private readonly JobLogger _jobLogger;

    public RoutineJob(
        AccountManager accountManager,
        ILogger<RoutineJob> logger,
        IServiceProvider serviceProvider,
        AutomationRoutineService routines,
        ActionExecutor executor,
        GrowthTracker tracker,
        JobLogger jobLogger)
        : base(accountManager, logger, serviceProvider)
    {
        _routines = routines;
        _executor = executor;
        _tracker = tracker;
        _jobLogger = jobLogger;
    }

    protected override async Task ExecuteAsync(IJobExecutionContext context, AccountContext accountContext)
    {
        var userId = accountContext.AccountInfo.UserId;
        context.MergedJobDataMap.TryGetString("routineId", out var routineId);
        context.MergedJobDataMap.TryGetString("step", out var onlyStep);

        var set = await _routines.GetOrMigrateAsync(userId);
        var routine = set.Routines.FirstOrDefault(r => string.Equals(r.Id, routineId, StringComparison.OrdinalIgnoreCase));
        if (routine == null)
        {
            Logger.LogWarning("Routine {RoutineId} not found for user {UserId}", routineId, userId);
            return;
        }

        var stepKeys = !string.IsNullOrEmpty(onlyStep)
            ? new List<string> { onlyStep }
            : routine.Steps.ToList();

        var handlers = new List<IGameActionHandler>();
        foreach (var key in stepKeys)
        {
            var meta = GameActionRegistry.GetMetadata(key);
            if (meta != null && ServiceProvider.GetService(meta.HandlerType) is IGameActionHandler handler)
            {
                handlers.Add(handler);
            }
        }

        if (handlers.Count == 0) return;

        var label = !string.IsNullOrWhiteSpace(routine.Name) ? routine.Name : routine.Id;
        await _jobLogger.LogAsync(userId, $"[Routine: {label}] Starting ({handlers.Count} actions)");

        var syntheticConfig = AutomationRoutineService.ToSyntheticAutopilotConfig(routine);
        using (AutopilotExecutionContext.Begin(syntheticConfig, context.CancellationToken, routine.ActionOverrides))
        {
            await _executor.ExecuteActionsAsync(accountContext, handlers, context.CancellationToken);
        }

        if (routine.RecordSnapshot && string.IsNullOrEmpty(onlyStep))
        {
            await _tracker.SnapshotAsync(userId, accountContext.NetworkManager.UserSyncData);
        }

        await _jobLogger.LogAsync(userId, $"[Routine: {label}] Finished");
    }
}
