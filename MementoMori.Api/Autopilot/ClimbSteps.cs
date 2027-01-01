using MementoMori.Api.Handlers;
using MementoMori.Api.Infrastructure;
using MementoMori.Api.Services;
using MementoMori.Ortega.Share.Data.ApiInterface.Battle;
using MementoMori.Ortega.Share.Data.ApiInterface.Quest;
using MementoMori.Ortega.Share.Data.ApiInterface.TowerBattle;

namespace MementoMori.Api.Autopilot;

/// <summary>
/// 主线推图, 连输到达上限就停
/// </summary>
[RegisterTransient]
[AutoConstructor]
public partial class AutoClimbQuestHandler : IGameActionHandler
{
    private readonly GrowthTracker _tracker;
    private readonly TamamoService _tamamo;
    private readonly AutopilotCapabilityService _capabilities;
    private readonly ClimbService _climb;
    private readonly JobLogger _log;
    public string ActionName => "Climb main quest";

    public async Task ExecuteAsync(AccountContext context)
    {
        var nm = context.NetworkManager;
        var userId = context.AccountInfo.UserId;
        string Q(long id) => QuestTable.GetById(id)?.Memo ?? id.ToString();
        var config = AutopilotExecutionContext.Config ?? await _capabilities.GetNormalizedConfigAsync(userId);
        var opt = config.StepOptions.AutoClimbQuest;
        var upload = opt.UploadClears;
        var uploadKey = upload ? await _tamamo.GetKeyAsync(userId) : null;
        var result = await _climb.ClimbQuestAsync(context, new ClimbQuestOptions
        {
            TargetQuestId = opt.TargetQuestId > 0 ? opt.TargetQuestId : null,
            MaxFights = opt.MaxFights,
            MaxLosses = opt.MaxLosses,
            BreakOnError = true,
            SendMapInfoOnStart = true,
            FightDelay = TimeSpan.FromMilliseconds(opt.FightDelayMs),
            OnEvent = async ev =>
            {
                switch (ev.Kind)
                {
                    case ClimbEventKind.Win:
                        await _log.LogAsync(userId, $"Quest {Q(ev.TargetId)}: WIN");
                        break;
                    case ClimbEventKind.Loss:
                        await _log.LogAsync(userId, $"Quest {Q(ev.TargetId)}: LOSE");
                        break;
                    case ClimbEventKind.Error:
                        await _log.LogAsync(userId, $"Quest {Q(ev.TargetId)}: {ev.Error}", "Warning");
                        break;
                }
            },
            OnWinAsync = async (questId, resp) =>
            {
                if (!upload) return;
                try
                {
                    await _tamamo.UploadQuestClearAsync(uploadKey, nm.UserSyncData, context.AccountInfo.CurrentWorldId ?? 0, questId, resp.BattleResult.SimulationResult);
                }
                catch (Exception e)
                {
                    await _log.LogAsync(userId, $"Tamamo upload {Q(questId)}: {e.Message}", "Warning");
                }
            }
        }, AutopilotExecutionContext.CancellationToken);

        if (result.EndQuestId > result.StartQuestId)
            await _tracker.TrackAsync(userId, GrowthKind.Quest,
                $"Main quest {Q(result.StartQuestId)} → {Q(result.EndQuestId)} ({result.Wins} wins, {result.Total - result.Wins} losses)");
        else if (result.ConsecutiveLosses >= opt.MaxLosses)
            await _tracker.TrackAsync(userId, GrowthKind.Info,
                $"Stuck at quest {Q(result.EndQuestId + 1)} — lost {result.ConsecutiveLosses}x, will retry after next growth");
    }
}

/// <summary>
/// 爬所有能爬的塔 (无穷塔 + 属性塔), 每座塔连输3次就停
/// </summary>
[RegisterTransient]
[AutoConstructor]
public partial class AutoClimbTowerHandler : IGameActionHandler
{
    private readonly GrowthTracker _tracker;
    private readonly AutopilotCapabilityService _capabilities;
    private readonly ClimbService _climb;
    private readonly JobLogger _log;
    public string ActionName => "Climb towers";

    public async Task ExecuteAsync(AccountContext context)
    {
        var nm = context.NetworkManager;
        var userId = context.AccountInfo.UserId;
        var config = AutopilotExecutionContext.Config ?? await _capabilities.GetNormalizedConfigAsync(userId);
        var opt = config.StepOptions.AutoClimbTower;
        var selectedTypes = opt.TowerTypes
            .Select(s => Enum.TryParse<TowerType>(s, true, out var t) ? (TowerType?) t : null)
            .Where(t => t.HasValue).Select(t => t!.Value).Distinct().ToList();
        var types = (nm.UserSyncData.UserTowerBattleDtoInfos ?? new()).Select(t => t.TowerType)
            .Where(selectedTypes.Contains)
            .OrderBy(selectedTypes.IndexOf)
            .ToList();
        var elementLocked = false;
        foreach (var type in types)
        {
            if (AutopilotExecutionContext.CancellationToken.IsCancellationRequested) break;
            if (type != TowerType.Infinite && elementLocked) continue;
            var name = TextResourceTable.Get(type);
            var result = await _climb.ClimbTowerAsync(context, type, new ClimbTowerOptions
            {
                TargetFloor = opt.TargetFloor > 0 ? opt.TargetFloor : null,
                MaxFights = opt.MaxFights,
                MaxLosses = opt.MaxLosses,
                BreakOnError = true,
                CheckTowerAvailable = false,
                StopOnNotEnoughAttempts = false,
                ElementTowerDailyLimit = opt.ElementDailyLimit,
                FightDelay = TimeSpan.FromMilliseconds(opt.FightDelayMs),
                OnEvent = async ev =>
                {
                    switch (ev.Kind)
                    {
                        case ClimbEventKind.Win:
                            await _log.LogAsync(userId, $"{name} {ev.TargetId}: WIN");
                            break;
                        case ClimbEventKind.Loss:
                            await _log.LogAsync(userId, $"{name} {ev.TargetId}: LOSE");
                            break;
                        case ClimbEventKind.Error:
                            await _log.LogAsync(userId, $"{name} {ev.TargetId}: {ev.Error}", "Warning");
                            break;
                        case ClimbEventKind.NotOpen:
                            elementLocked = true;
                            break;
                    }
                }
            }, AutopilotExecutionContext.CancellationToken);

            if (result.EndFloor > result.StartFloor)
                await _tracker.TrackAsync(userId, GrowthKind.Tower, $"{name} floor {result.StartFloor} → {result.EndFloor}");
        }
    }
}
