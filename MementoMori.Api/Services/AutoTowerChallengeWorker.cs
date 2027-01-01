using MementoMori.Api.Models;

namespace MementoMori.Api.Services;

/// <summary>
/// 后台手动任务: 自动爬塔. 实际请求循环统一在 ClimbService.
/// </summary>
public class AutoTowerChallengeWorker
{
    private readonly ILogger<AutoTowerChallengeWorker> _logger;
    private readonly ClimbService _climb;
    private const int MaxErrorCount = 5;
    private const int ElementalTowerDailyLimit = 10;

    public AutoTowerChallengeWorker(ILogger<AutoTowerChallengeWorker> logger, ClimbService climb)
    {
        _logger = logger;
        _climb = climb;
    }

    public async Task ExecuteAsync(
        AccountContext context,
        TowerType towerType,
        long? targetFloor,
        AutoTowerProgress progress,
        Action<string> log,
        CancellationToken token,
        Func<CancellationToken, Task<IDisposable>>? acquireFightLock = null)
    {
        var userId = context.AccountInfo.UserId;
        progress.TowerType = towerType;

        var towerTypeName = towerType switch
        {
            TowerType.Infinite => Text.T("TowerNameInfinite"),
            TowerType.Blue => Text.T("TowerNameBlue"),
            TowerType.Red => Text.T("TowerNameRed"),
            TowerType.Green => Text.T("TowerNameGreen"),
            TowerType.Yellow => Text.T("TowerNameYellow"),
            _ => Text.T("TowerNameUnknown")
        };

        log(Text.T("TowerAutoStarting", towerTypeName));

        try
        {
            var result = await _climb.ClimbTowerAsync(context, towerType, new ClimbTowerOptions
            {
                TargetFloor = targetFloor,
                MaxErrors = MaxErrorCount,
                ElementTowerDailyLimit = ElementalTowerDailyLimit,
                BreakOnError = false,
                CheckTowerAvailable = true,
                StopOnNotEnoughAttempts = true,
                SyncUserDataAtStart = true,
                ErrorDelay = TimeSpan.FromMilliseconds(3000),
                AcquireFightLockAsync = acquireFightLock,
                OnEvent = ev =>
                {
                    void SyncProgress()
                    {
                        progress.TotalCount = ev.Total;
                        progress.WinCount = ev.Wins;
                        progress.ErrorCount = ev.Errors;
                        if (ev.TargetId > 0 && ev.Kind is ClimbEventKind.Win or ClimbEventKind.Loss)
                            progress.CurrentFloor = ev.TargetId;
                        var today = context.NetworkManager.UserSyncData.UserTowerBattleDtoInfos?
                            .FirstOrDefault(t => t.TowerType == towerType)?.TodayClearNewFloorCount;
                        if (today.HasValue) progress.TodayClearCount = today.Value;
                    }

                    switch (ev.Kind)
                    {
                        case ClimbEventKind.SyncedUserData:
                            log(Text.T("JobUserDataSynced"));
                            break;
                        case ClimbEventKind.SyncFailed:
                            log(Text.T("JobUserDataSyncFailed", ev.Error));
                            break;
                        case ClimbEventKind.NotOpen:
                            log(Text.T("TowerNotOpenToday", towerTypeName));
                            break;
                        case ClimbEventKind.Win:
                            SyncProgress();
                            log(Text.T("TowerFloorVictory", ev.TargetId, ev.Total, ev.Wins, ev.Errors));
                            break;
                        case ClimbEventKind.Loss:
                            SyncProgress();
                            log(Text.T("TowerFloorDefeat", ev.TargetId, ev.Total, ev.Wins, ev.Errors));
                            break;
                        case ClimbEventKind.Error:
                            SyncProgress();
                            log(Text.T("JobChallengeError", ev.Error));
                            break;
                        case ClimbEventKind.MaxErrors:
                            log(Text.T("JobTooManyErrorsStopping", MaxErrorCount));
                            break;
                        case ClimbEventKind.NotEnoughAttempts:
                            log(Text.T("TowerNotEnoughAttempts"));
                            break;
                        case ClimbEventKind.DailyLimit:
                            log(Text.T("TowerDailyLimitReached", towerTypeName, ev.TargetId));
                            break;
                        case ClimbEventKind.NoData:
                            log(Text.T("TowerNoData"));
                            break;
                        case ClimbEventKind.DataNotFound:
                            log(Text.T("TowerDataNotFound", towerTypeName));
                            break;
                        case ClimbEventKind.TargetReached:
                            if (targetFloor.HasValue) log(Text.T("TowerReachedTargetFloor", targetFloor.Value));
                            break;
                        case ClimbEventKind.Cancelled:
                            log(Text.T("JobTaskCancelled"));
                            break;
                    }
                    return Task.CompletedTask;
                }
            }, token);

            if (result.SyncFailed || result.NotOpen) return;
            log(Text.T("TowerAutoSummary", towerTypeName, result.Total, result.Wins));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error in AutoTowerChallengeWorker for user {UserId}", userId);
            log(Text.T("TowerAutoFailed", ex.Message));
            throw;
        }
    }
}
