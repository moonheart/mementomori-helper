using MementoMori.Api.Infrastructure;
using MementoMori.Api.Services;
using static MementoMori.Ortega.Share.Masters;

namespace MementoMori.Api.Handlers;

/// <summary>
/// 自动BOSS挑战处理器（委托共享 ClimbService 推进主线关卡，首败即停）
/// </summary>
[RegisterTransient]
[AutoConstructor]
public partial class AutoBossChallengeHandler : IGameActionHandler
{
    private readonly ILogger<AutoBossChallengeHandler> _logger;
    private readonly JobLogger _jobLogger;
    private readonly ClimbService _climb;
    private const int MaxErrCount = 5;

    public string ActionName => Text.T("ActionAutoBossChallenge");

    public async Task ExecuteAsync(AccountContext context)
    {
        var userId = context.AccountInfo.UserId;
        await _jobLogger.LogAsync(userId, Text.T("BossAutoStarting"));

        try
        {
            var result = await _climb.ClimbQuestAsync(context, new ClimbQuestOptions
            {
                MaxLosses = 1,
                MaxErrors = MaxErrCount,
                BreakOnError = false,
                SendMapInfoOnStart = true,
                NextQuestBeforeFirstFight = true,
                FightDelay = TimeSpan.FromSeconds(1),
                OnEvent = async ev =>
                {
                    switch (ev.Kind)
                    {
                        case ClimbEventKind.Win:
                            await _jobLogger.LogAsync(userId,
                                Text.T("BossAutoStageResult", QuestTable.GetById(ev.TargetId)?.Memo ?? ev.TargetId.ToString(), Text.T("CommonVictory"), ev.Total, ev.Wins, ev.Errors));
                            break;
                        case ClimbEventKind.Loss:
                            await _jobLogger.LogAsync(userId,
                                Text.T("BossAutoStageResult", QuestTable.GetById(ev.TargetId)?.Memo ?? ev.TargetId.ToString(), Text.T("CommonDefeat"), ev.Total, ev.Wins, ev.Errors));
                            await _jobLogger.LogAsync(userId, Text.T("BossAutoLostStopping"));
                            break;
                        case ClimbEventKind.MaxStage:
                            await _jobLogger.LogAsync(userId, Text.T("BossReachedMaxStage"));
                            break;
                        case ClimbEventKind.Error:
                            await _jobLogger.LogAsync(userId, Text.T("BossAutoError", ev.Error), "Error");
                            break;
                        case ClimbEventKind.MaxErrors:
                            await _jobLogger.LogAsync(userId, Text.T("BossAutoTooManyErrors", MaxErrCount));
                            break;
                    }
                }
            });

            await _jobLogger.LogAsync(userId, Text.T("BossAutoSummary", result.Total, result.Wins));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error in AutoBossChallengeHandler for user {UserId}", userId);
            await _jobLogger.LogAsync(userId, Text.T("BossAutoFailed", ex.Message), "Error");
            throw;
        }
    }
}
