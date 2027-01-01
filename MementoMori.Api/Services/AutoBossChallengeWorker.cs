using MementoMori.Api.Models;

namespace MementoMori.Api.Services;

/// <summary>
/// 后台手动任务: 自动刷主线. 实际请求循环统一在 ClimbService.
/// </summary>
public class AutoBossChallengeWorker
{
    private readonly ILogger<AutoBossChallengeWorker> _logger;
    private readonly ClimbService _climb;
    private const int MaxErrorCount = 5;

    public AutoBossChallengeWorker(ILogger<AutoBossChallengeWorker> logger, ClimbService climb)
    {
        _logger = logger;
        _climb = climb;
    }

    public async Task ExecuteAsync(
        AccountContext context,
        long? targetQuestId,
        AutoBossProgress progress,
        Action<string> log,
        CancellationToken token,
        Func<CancellationToken, Task<IDisposable>>? acquireFightLock = null)
    {
        var userId = context.AccountInfo.UserId;
        log(Text.T("BossMainQuestStarting"));

        try
        {
            var result = await _climb.ClimbQuestAsync(context, new ClimbQuestOptions
            {
                TargetQuestId = targetQuestId,
                MaxErrors = MaxErrorCount,
                BreakOnError = false,
                SyncUserDataAtStart = true,
                NextQuestBeforeFirstFight = true,
                SendMapInfoOnStart = true,
                ErrorDelay = TimeSpan.FromMilliseconds(3000),
                AcquireFightLockAsync = acquireFightLock,
                OnEvent = ev =>
                {
                    switch (ev.Kind)
                    {
                        case ClimbEventKind.SyncedUserData:
                            log(Text.T("JobUserDataSynced"));
                            break;
                        case ClimbEventKind.SyncFailed:
                            log(Text.T("JobUserDataSyncFailed", ev.Error));
                            break;
                        case ClimbEventKind.Win:
                            progress.CurrentQuestId = ev.TargetId;
                            progress.TotalCount = ev.Total;
                            progress.WinCount = ev.Wins;
                            progress.ErrorCount = ev.Errors;
                            log(Text.T("BossQuestVictory", QuestName(ev.TargetId), ev.Total, ev.Wins, ev.Errors));
                            break;
                        case ClimbEventKind.Loss:
                            progress.CurrentQuestId = ev.TargetId;
                            progress.TotalCount = ev.Total;
                            progress.WinCount = ev.Wins;
                            progress.ErrorCount = ev.Errors;
                            log(Text.T("BossQuestDefeat", QuestName(ev.TargetId), ev.Total, ev.Wins, ev.Errors));
                            break;
                        case ClimbEventKind.Error:
                            progress.TotalCount = ev.Total;
                            progress.WinCount = ev.Wins;
                            progress.ErrorCount = ev.Errors;
                            log(Text.T("JobChallengeError", ev.Error));
                            break;
                        case ClimbEventKind.MaxErrors:
                            log(Text.T("JobTooManyErrorsStopping", MaxErrorCount));
                            break;
                        case ClimbEventKind.TargetReached:
                            log(Text.T("BossReachedTargetQuest", targetQuestId));
                            break;
                        case ClimbEventKind.MaxStage:
                            log(Text.T("BossReachedMaxStage"));
                            break;
                        case ClimbEventKind.Cancelled:
                            log(Text.T("JobTaskCancelled"));
                            break;
                    }
                    return Task.CompletedTask;
                }
            }, token);

            if (result.SyncFailed) return;
            log(Text.T("BossMainQuestSummary", result.Total, result.Wins));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error in AutoBossChallengeWorker for user {UserId}", userId);
            log(Text.T("BossMainQuestFailed", ex.Message));
            throw;
        }
    }

    private static string QuestName(long questId) =>
        QuestTable.GetById(questId)?.Memo ?? questId.ToString();
}
